import path from "path";
import express from "express";
import { createObjectStore, envelope, requireUser, userOf, withTransaction } from "@pariksha/shared";
import { bootService, insertOutbox, listen, startOutboxRelay, takeInbox } from "@pariksha/events";

type Cache = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
};

async function main() {
  const { app, pool, broker, clock, log } = await bootService("results", path.join(__dirname, "../migrations"));
  const objects = await createObjectStore();
  const secret = process.env.JWT_SECRET || "demo-jwt-secret-change-me";
  const cache = await createCache();
  startOutboxRelay(pool, broker, log);

  await broker.consume("q.results.snapshots", async (event) => {
    const payload = event.payload as { revisionId: string; publishAt: string; objectKey: string; expectedCount: number; normalizationVersion: string };
    const file = JSON.parse((await objects.get("answer-sheets", payload.objectKey)).toString("utf8"));
    if (!Array.isArray(file.rows) || file.rows.length !== payload.expectedCount) {
      throw new Error("snapshot row count does not match the expected count");
    }
    await withTransaction(pool, async (client) => {
      if (!(await takeInbox(client, event.id))) return;
      await client.query(
        `insert into revisions (id, publish_at, expected_count, object_key, normalization_version)
         values ($1,$2,$3,$4,$5) on conflict (id) do nothing`,
        [payload.revisionId, payload.publishAt, payload.expectedCount, payload.objectKey, payload.normalizationVersion],
      );
      for (const row of file.rows) {
        await client.query(
          `insert into result_rows (revision_id, candidate_id, shift_id, raw_marks, normalized, wrong_count, rank, changed_questions)
           values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
           on conflict (revision_id, candidate_id) do nothing`,
          [payload.revisionId, row.candidateId, row.shiftId, row.rawMarks, row.normalized, row.wrongCount, row.rank, JSON.stringify(row.changedQuestions || [])],
        );
      }
    });
    log.info({ eventId: event.id, revisionId: payload.revisionId }, "result snapshot stored");
  });

  setInterval(() => {
    void (async () => {
      const due = await pool.query("select * from revisions where notified = false and publish_at <= $1", [clock.now()]);
      for (const revision of due.rows) {
        await withTransaction(pool, async (client) => {
          const locked = await client.query("update revisions set notified = true where id = $1 and notified = false returning id", [revision.id]);
          if (!locked.rowCount) return;
          await insertOutbox(client, envelope("result.published", { revisionId: revision.id }, revision.id, `result.published:${revision.id}`, clock.now().toISOString()));
        });
      }
    })().catch((error) => log.error({ err: error }, "publication scheduler failed"));
  }, 500);

  app.use(express.json());

  app.get("/mine", requireUser(secret, ["candidate"]), async (req, res) => {
    const now = clock.now();
    const rows = await pool.query(
      `select r.id as revision_id, r.publish_at, r.normalization_version, rr.*
       from result_rows rr join revisions r on r.id = rr.revision_id
       where rr.candidate_id = $1 and r.publish_at <= $2
       order by r.publish_at`,
      [userOf(req).id, now],
    );
    const visible = [];
    for (const row of rows.rows) {
      const key = `result:${row.revision_id}:${row.candidate_id}`;
      const cached = await cache.get(key);
      if (cached) visible.push(JSON.parse(cached));
      else {
        const body = {
          revisionId: row.revision_id,
          publishAt: row.publish_at,
          rawMarks: Number(row.raw_marks),
          normalized: Number(row.normalized),
          rank: row.rank,
          wrongCount: row.wrong_count,
          shiftId: row.shift_id,
          changedQuestions: row.changed_questions,
          normalizationVersion: row.normalization_version,
        };
        await cache.set(key, JSON.stringify(body));
        visible.push(body);
      }
    }
    res.json({ results: visible, serverTime: now.toISOString() });
  });

  app.get("/revisions", requireUser(secret, ["board_admin", "department"]), async (_req, res) => {
    const rows = await pool.query("select id, publish_at, expected_count, normalization_version, notified from revisions order by publish_at");
    res.json({ revisions: rows.rows, serverTime: clock.now().toISOString() });
  });

  app.get("/internal/revisions/:id/candidates", async (req, res) => {
    if (req.header("x-internal-token") !== process.env.INTERNAL_TOKEN) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    const revision = await pool.query("select * from revisions where id = $1", [req.params.id]);
    if (!revision.rowCount || new Date(revision.rows[0].publish_at).getTime() > clock.now().getTime()) {
      res.status(409).json({ error: "revision is not published" });
      return;
    }
    const rows = await pool.query("select candidate_id, rank, normalized from result_rows where revision_id = $1", [req.params.id]);
    res.json({ candidates: rows.rows });
  });

  listen(app, log, "results");
}

async function createCache(): Promise<Cache> {
  if (!process.env.REDIS_URL) {
    const memory = new Map<string, string>();
    return { async get(key) { return memory.get(key) ?? null; }, async set(key, value) { memory.set(key, value); } };
  }
  const { default: Redis } = await import("ioredis");
  const redis = new Redis(process.env.REDIS_URL);
  return { async get(key) { return redis.get(key); }, async set(key, value) { await redis.set(key, value, "EX", 300); } };
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
