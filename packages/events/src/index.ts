import { mkdir, readdir, readFile, rename, unlink, writeFile } from "fs/promises";
import path from "path";
import express from "express";
import amqp, { Channel, ConsumeMessage } from "amqplib";
import { createOffsetClock, createLogger, EventEnvelope, Logger, requireInternal, runSqlMigrations, waitForPostgres } from "@pariksha/shared";
import type { Pool } from "pg";

export const EXCHANGE = "pariksha.events";
export const DLX = "pariksha.dlq";

export const QUEUE_BINDINGS: Array<{ queue: string; key: string }> = [
  { queue: "q.examination.eligible", key: "application.eligible" },
  { queue: "q.allocation.jobs", key: "allocation.requested" },
  { queue: "q.admitcard.jobs", key: "seat.allocated" },
  { queue: "q.admitcard.urgent", key: "admitcard.urgent" },
  { queue: "q.evaluation.sheets", key: "sheet.accepted" },
  { queue: "q.scoring.jobs", key: "scoring.requested" },
  { queue: "q.results.snapshots", key: "result.snapshot.ready" },
  { queue: "q.notification.jobs", key: "result.published" },
];

const MAX_ATTEMPTS = 5;

export type Broker = {
  kind: "rabbit" | "memory" | "file";
  publish: (event: EventEnvelope) => Promise<void>;
  consume: (queue: string, handler: (event: EventEnvelope) => Promise<void>) => Promise<void>;
  close: () => Promise<void>;
};

type MemoryState = {
  handlers: Map<string, Array<(event: EventEnvelope) => Promise<void>>>;
  pending: Map<string, EventEnvelope[]>;
  dlq: Array<{ queue: string; event: EventEnvelope; error: string }>;
  chains: Map<string, Promise<void>>;
};

function memoryState(): MemoryState {
  const globalState = globalThis as typeof globalThis & { __parikshaBroker?: MemoryState };
  if (!globalState.__parikshaBroker) {
    globalState.__parikshaBroker = { handlers: new Map(), pending: new Map(), dlq: [], chains: new Map() };
  }
  return globalState.__parikshaBroker;
}

export function memoryDlq() {
  return memoryState().dlq;
}

function createMemoryBroker(): Broker {
  const state = memoryState();
  return {
    kind: "memory",
    async publish(event) {
      const queues = QUEUE_BINDINGS.filter((binding) => binding.key === event.type).map((binding) => binding.queue);
      for (const queue of queues) {
        const previous = state.chains.get(queue) ?? Promise.resolve();
        const next = previous.then(() => deliverMemory(queue, event, 1));
        state.chains.set(queue, next.catch(() => undefined));
        await next;
      }
    },
    async consume(queue, handler) {
      const list = state.handlers.get(queue) ?? [];
      list.push(handler);
      state.handlers.set(queue, list);
      const queued = state.pending.get(queue) ?? [];
      state.pending.set(queue, []);
      for (const event of queued) await deliverMemory(queue, event, 1);
    },
    async close() {
      return undefined;
    },
  };
}

async function deliverMemory(queue: string, event: EventEnvelope, attempt: number): Promise<void> {
  const state = memoryState();
  const handlers = state.handlers.get(queue) ?? [];
  if (handlers.length === 0) {
    const queued = state.pending.get(queue) ?? [];
    queued.push(event);
    state.pending.set(queue, queued);
    return;
  }
  try {
    for (const handler of handlers) await handler(event);
  } catch (error) {
    if (attempt >= MAX_ATTEMPTS) {
      memoryState().dlq.push({ queue, event, error: String(error) });
      return;
    }
    const delay = Math.min(2000, 50 * 2 ** (attempt - 1));
    await new Promise((resolve) => setTimeout(resolve, delay));
    await deliverMemory(queue, event, attempt + 1);
  }
}

async function assertTopology(channel: Channel) {
  await channel.assertExchange(EXCHANGE, "topic", { durable: true });
  await channel.assertExchange(DLX, "fanout", { durable: true });
  for (const binding of QUEUE_BINDINGS) {
    await channel.assertQueue(binding.queue, { durable: true });
    await channel.bindQueue(binding.queue, EXCHANGE, binding.key);
    await channel.assertQueue(`${binding.queue}.dlq`, { durable: true });
    await channel.bindQueue(`${binding.queue}.dlq`, DLX, binding.queue);
  }
}

function safeName(eventId: string): string {
  return eventId.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function createFileBroker(directory: string): Broker {
  const root = path.resolve(directory);
  const timers: NodeJS.Timeout[] = [];

  async function queueDir(queue: string) {
    const dir = path.join(root, queue);
    await mkdir(dir, { recursive: true });
    return dir;
  }

  return {
    kind: "file",
    async publish(event) {
      const queues = QUEUE_BINDINGS.filter((binding) => binding.key === event.type);
      for (const binding of queues) {
        const dir = await queueDir(binding.queue);
        const target = path.join(dir, `${safeName(event.id)}.json`);
        await writeFile(target, JSON.stringify({ attempts: 0, event }), "utf8");
      }
    },
    async consume(queue, handler) {
      const dir = await queueDir(queue);
      const existing = await readdir(dir);
      for (const file of existing) {
        if (file.includes(".processing-")) {
          const restored = file.replace(/\.processing-.*\.json$/, ".json");
          await rename(path.join(dir, file), path.join(dir, restored)).catch(() => undefined);
        }
      }
      let ticking = false;
      const timer = setInterval(() => {
        if (ticking) return;
        ticking = true;
        void (async () => {
          try {
            const files = (await readdir(dir)).filter((file) => file.endsWith(".json") && !file.includes(".processing-")).sort();
            for (const file of files.slice(0, 10)) {
              const source = path.join(dir, file);
              const processing = path.join(dir, file.replace(/\.json$/, `.processing-${process.pid}.json`));
              try {
                await rename(source, processing);
              } catch {
                continue;
              }
              const body = JSON.parse(await readFile(processing, "utf8")) as { attempts: number; event: EventEnvelope };
              try {
                await handler(body.event);
                await unlink(processing);
              } catch (error) {
                const attempts = body.attempts + 1;
                if (attempts >= MAX_ATTEMPTS) {
                  const dlq = await queueDir(`${queue}.dlq`);
                  await writeFile(path.join(dlq, file), JSON.stringify({ attempts, error: String(error), event: body.event }));
                  await unlink(processing).catch(() => undefined);
                } else {
                  await writeFile(source, JSON.stringify({ attempts, event: body.event }));
                  await unlink(processing).catch(() => undefined);
                }
              }
            }
          } finally {
            ticking = false;
          }
        })();
      }, 200);
      timers.push(timer);
    },
    async close() {
      for (const timer of timers) clearInterval(timer);
    },
  };
}

export async function connectBroker(rabbitUrl = process.env.RABBIT_URL || "memory"): Promise<Broker> {
  if (!rabbitUrl || rabbitUrl === "memory") return createMemoryBroker();
  if (rabbitUrl.startsWith("file:")) return createFileBroker(rabbitUrl.slice("file:".length));
  const connection = await amqp.connect(rabbitUrl);
  const channel = await connection.createConfirmChannel();
  await assertTopology(channel);
  const log = createLogger("broker");
  return {
    kind: "rabbit",
    async publish(event) {
      channel.publish(EXCHANGE, event.type, Buffer.from(JSON.stringify(event)), {
        persistent: true,
        contentType: "application/json",
        messageId: event.id,
        correlationId: event.correlationId,
      });
      await channel.waitForConfirms();
    },
    async consume(queue, handler) {
      await channel.prefetch(4);
      await channel.consume(queue, (message: ConsumeMessage | null) => {
        if (!message) return;
        void handleDelivery(channel, queue, message, handler, log);
      });
    },
    async close() {
      await channel.close();
      await connection.close();
    },
  };
}

async function handleDelivery(
  channel: Channel,
  queue: string,
  message: ConsumeMessage,
  handler: (event: EventEnvelope) => Promise<void>,
  log: Logger,
) {
  const event = JSON.parse(message.content.toString()) as EventEnvelope;
  const attempts = Number(message.properties.headers?.["x-attempts"] || 0);
  try {
    await handler(event);
    channel.ack(message);
  } catch (error) {
    log.error({ err: error, eventId: event.id, correlationId: event.correlationId, queue, attempts }, "consumer failed");
    if (attempts + 1 >= MAX_ATTEMPTS) {
      channel.publish(DLX, queue, message.content, {
        persistent: true,
        headers: { "x-attempts": attempts + 1, error: String(error) },
      });
      channel.ack(message);
      return;
    }
    const delay = Math.min(30000, 1000 * 2 ** attempts);
    setTimeout(() => {
      channel.publish(EXCHANGE, event.type, message.content, {
        persistent: true,
        messageId: event.id,
        correlationId: event.correlationId,
        headers: { "x-attempts": attempts + 1 },
      });
      channel.ack(message);
    }, delay);
  }
}

export async function bootService(name: string, migrationsDir: string) {
  const log = createLogger(name);
  if (!process.env.DATABASE_URL) throw new Error(`${name} requires DATABASE_URL`);
  const pool = await waitForPostgres(process.env.DATABASE_URL);
  await runSqlMigrations(pool, migrationsDir);
  const broker = await connectBroker();
  const offsets = createOffsetClock();
  const app = express();
  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: name, now: offsets.clock.now().toISOString() });
  });
  app.post("/internal/clock", express.json(), requireInternal, (req, res) => {
    if (process.env.ALLOW_TEST_CLOCK !== "true") {
      res.status(403).json({ error: "test clock disabled" });
      return;
    }
    const target = new Date(String(req.body.iso)).getTime();
    if (Number.isNaN(target)) {
      res.status(400).json({ error: "iso required" });
      return;
    }
    offsets.setOffsetMs(target - Date.now());
    res.json({ now: offsets.clock.now().toISOString() });
  });
  return { log, pool, broker, clock: offsets.clock, app };
}

export function listen(app: express.Express, log: Logger, name: string) {
  const port = Number(process.env.PORT || 3000);
  return app.listen(port, () => log.info({ port }, `${name} listening`));
}

export function startOutboxRelay(pool: Pool, broker: Broker, log: Logger) {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void (async () => {
      try {
        const pending = await pool.query<{ id: string; envelope: EventEnvelope }>(
          "select id, envelope from outbox where published_at is null order by created_at asc limit 50",
        );
        for (const row of pending.rows) {
          await broker.publish(row.envelope);
          await pool.query("update outbox set published_at = now() where id = $1 and published_at is null", [row.id]);
          log.info({ eventId: row.envelope.id, type: row.envelope.type, correlationId: row.envelope.correlationId }, "published outbox event");
        }
      } catch (error) {
        log.error({ err: error }, "outbox relay failed");
      } finally {
        running = false;
      }
    })();
  }, 400);
  return () => clearInterval(timer);
}

export async function insertOutbox(client: { query: Pool["query"] }, event: EventEnvelope) {
  await client.query(
    "insert into outbox (id, type, envelope, created_at) values ($1, $2, $3::jsonb, $4) on conflict (id) do nothing",
    [event.id, event.type, JSON.stringify(event), event.occurredAt],
  );
}

export async function takeInbox(client: { query: Function }, eventId: string): Promise<boolean> {
  const inserted = await client.query(
    "insert into inbox (event_id, processed_at) values ($1, now()) on conflict (event_id) do nothing returning event_id",
    [eventId],
  );
  return inserted.rowCount > 0;
}
