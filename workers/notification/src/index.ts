import express from "express";
import { createLogger } from "@pariksha/shared";
import { connectBroker } from "@pariksha/events";

async function main() {
  const log = createLogger("notification-worker");
  const broker = await connectBroker();
  const app = express();
  app.get("/health", (_req, res) => res.json({ ok: true, service: "notification-worker" }));
  app.listen(Number(process.env.PORT || 3104), () => log.info("notification worker listening"));
  await broker.consume("q.notification.jobs", async (event) => {
    const revisionId = (event.payload as { revisionId: string }).revisionId;
    const response = await fetch(`${process.env.RESULTS_URL || "http://localhost:3004"}/internal/revisions/${revisionId}/candidates`, {
      headers: { "x-internal-token": process.env.INTERNAL_TOKEN || "demo-internal-token" },
    });
    if (!response.ok) throw new Error(await response.text());
    const body = await response.json() as { candidates: Array<{ candidate_id: string }> };
    for (const candidate of body.candidates) {
      await deliver(candidate.candidate_id, revisionId);
    }
    log.info({ eventId: event.id, correlationId: event.correlationId, revisionId, count: body.candidates.length }, "notifications attempted");
  });
}

async function deliver(candidateId: string, revisionId: string) {
  const base = process.env.NOTIFY_SIM_URL || "http://localhost:4011";
  const sms = await fetch(`${base}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ channel: "sms", to: candidateId, body: `Result ${revisionId} is available` }),
  });
  if (sms.status === 429) {
    const fallback = await fetch(`${base}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ channel: "whatsapp", to: candidateId, body: `Result ${revisionId} is available` }),
    });
    if (!fallback.ok) throw new Error(await fallback.text());
    return;
  }
  if (!sms.ok) throw new Error(await sms.text());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
