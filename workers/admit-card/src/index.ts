import { createHash } from "crypto";
import express from "express";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { createLogger, createObjectStore } from "@pariksha/shared";
import { connectBroker, type Broker } from "@pariksha/events";
import type { EventEnvelope } from "@pariksha/shared";

type SeatEvent = {
  candidateId: string;
  applicationId: string;
  name: string;
  centreName: string;
  shift: number;
  seatNumber: number;
  seatId: string;
  version: number;
};

async function main() {
  const log = createLogger("admit-card-worker");
  const broker = await connectBroker();
  const objects = await createObjectStore();
  let crashNext = false;
  const app = express();
  app.use(express.json());
  app.get("/health", (_req, res) => res.json({ ok: true, service: "admit-card-worker", crashArmed: crashNext }));
  app.post("/faults/crash-next", (req, res) => {
    if (req.header("x-internal-token") !== (process.env.INTERNAL_TOKEN || "demo-internal-token")) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    crashNext = true;
    res.json({ ok: true });
  });
  app.listen(Number(process.env.PORT || 3102), () => log.info("admit card worker listening"));

  const handle = async (event: EventEnvelope) => {
    const payload = event.payload as SeatEvent;
    const version = payload.version || 1;
    const objectKey = `${payload.candidateId}/v${version}.pdf`;
    const token = createHash("sha256").update(`${payload.candidateId}:${version}:${process.env.JWT_SECRET || "demo-jwt-secret-change-me"}`).digest("hex").slice(0, 24);
    const verifyUrl = `${process.env.PUBLIC_WEB_ORIGIN || "http://localhost:5173"}/verify/${token}`;
    const pdf = await renderCard({ ...payload, version, verifyUrl });
    await objects.put("admit-cards", objectKey, pdf, "application/pdf");
    if (crashNext) {
      crashNext = false;
      await fetch(`${process.env.EXAMINATION_URL || "http://localhost:3002"}/internal/admit-cards/crash-log`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_TOKEN || "demo-internal-token" },
        body: JSON.stringify({ candidateId: payload.candidateId, note: "sigkill-after-upload-before-commit" }),
      });
      log.warn({ eventId: event.id, candidateId: payload.candidateId }, "killing worker before admit card commit");
      process.kill(process.pid, "SIGKILL");
    }
    const response = await fetch(`${process.env.EXAMINATION_URL || "http://localhost:3002"}/internal/admit-cards/commit`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-token": process.env.INTERNAL_TOKEN || "demo-internal-token" },
      body: JSON.stringify({
        id: `${payload.candidateId}-v${version}`,
        candidateId: payload.candidateId,
        version,
        objectKey,
        token,
        centreName: payload.centreName,
        shift: payload.shift,
        seatNumber: payload.seatNumber,
        seatId: payload.seatId,
      }),
    });
    if (!response.ok) throw new Error(await response.text());
    log.info({ eventId: event.id, correlationId: event.correlationId, candidateId: payload.candidateId }, "admit card ready");
  };

  await broker.consume("q.admitcard.jobs", handle);
  await broker.consume("q.admitcard.urgent", handle);
  void brokerSatisfies(broker);
}

function brokerSatisfies(_broker: Broker) {
  return undefined;
}

async function renderCard(input: SeatEvent & { verifyUrl: string }): Promise<Buffer> {
  const qr = await QRCode.toBuffer(input.verifyUrl, { margin: 1, width: 180 });
  const doc = new PDFDocument({ size: "A4", margin: 48 });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
  doc.fontSize(12).text("SAPTAGIRI STATE RECRUITMENT BOARD", { align: "center" });
  doc.moveDown(0.4);
  doc.fontSize(18).text("EXAMINATION ADMIT CARD", { align: "center" });
  doc.moveDown();
  doc.rect(48, 150, 110, 130).stroke();
  doc.fontSize(10).text("PHOTOGRAPH", 70, 200, { width: 70, align: "center" });
  doc.text(initials(input.name), 70, 220, { width: 70, align: "center" });
  doc.fontSize(12);
  doc.text(`Candidate name: ${input.name}`, 180, 160);
  doc.text(`Application number: ${input.applicationId}`, 180, 182);
  doc.text(`Examination centre: ${input.centreName}`, 180, 204);
  doc.text(`Shift / Seat: Shift ${input.shift} / Seat ${String(input.seatNumber).padStart(3, "0")}`, 180, 226);
  doc.text(`Card version: ${input.version}`, 180, 248);
  doc.image(qr, 48, 310, { width: 120 });
  doc.text("Scan the QR code to verify this card. Bring a valid identity document.", 180, 340, { width: 320 });
  doc.end();
  return done;
}

function initials(name: string) {
  return name.split(/\s+/).map((part) => part[0]?.toUpperCase() || "").join("").slice(0, 3);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
