import express from "express";
import { createLogger } from "@pariksha/shared";
import { connectBroker } from "@pariksha/events";

async function main() {
  const log = createLogger("scoring-worker");
  const broker = await connectBroker();
  const app = express();
  app.get("/health", (_req, res) => res.json({ ok: true, service: "scoring-worker" }));
  app.listen(Number(process.env.PORT || 3103), () => log.info("scoring worker listening"));
  const handle = async (event: { id: string; correlationId: string }) => {
    const response = await fetch(`${process.env.EVALUATION_URL || "http://localhost:3003"}/internal/recalculate`, {
      method: "POST",
      headers: { "x-internal-token": process.env.INTERNAL_TOKEN || "demo-internal-token" },
    });
    if (response.status === 409) {
      log.info({ eventId: event.id, correlationId: event.correlationId, reason: await response.text() }, "scoring deferred");
      return;
    }
    if (!response.ok) throw new Error(await response.text());
    log.info({ eventId: event.id, correlationId: event.correlationId }, "scoring recalculated");
  };
  await broker.consume("q.scoring.jobs", handle);
  await broker.consume("q.evaluation.sheets", handle);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
