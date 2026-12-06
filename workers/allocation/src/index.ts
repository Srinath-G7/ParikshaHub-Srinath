import express from "express";
import { createLogger } from "@pariksha/shared";
import { connectBroker } from "@pariksha/events";

async function main() {
  const log = createLogger("allocation-worker");
  const broker = await connectBroker();
  const app = express();
  app.get("/health", (_req, res) => res.json({ ok: true, service: "allocation-worker" }));
  app.listen(Number(process.env.PORT || 3101), () => log.info("allocation worker listening"));
  await broker.consume("q.allocation.jobs", async (event) => {
    const runId = (event.payload as { runId: string }).runId;
    const response = await fetch(`${process.env.EXAMINATION_URL || "http://localhost:3002"}/internal/allocation/runs/${runId}/execute`, {
      method: "POST",
      headers: { "x-internal-token": process.env.INTERNAL_TOKEN || "demo-internal-token" },
    });
    if (!response.ok) throw new Error(await response.text());
    log.info({ eventId: event.id, correlationId: event.correlationId, runId }, "allocation executed");
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
