import express from "express";
import { createLogger } from "@pariksha/shared";

const log = createLogger("notify-sim");
const messages: Array<{ channel: string; to: string; body: string; at: number }> = [];
const recent = new Map<string, number[]>();

const app = express();
app.use(express.json());
app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/messages", (req, res) => {
  const channel = String(req.body.channel || "sms");
  const limit = channel === "sms" ? 100 : 1000;
  const now = Date.now();
  const stamps = (recent.get(channel) || []).filter((stamp) => now - stamp < 1000);
  if (stamps.length >= limit) {
    res.status(429).json({ error: `${channel} rate limit exceeded`, limitPerSecond: limit });
    return;
  }
  stamps.push(now);
  recent.set(channel, stamps);
  messages.push({ channel, to: String(req.body.to), body: String(req.body.body || ""), at: now });
  res.status(202).json({ accepted: true, channel });
});

app.get("/messages", (_req, res) => {
  res.json({
    count: messages.length,
    byChannel: messages.reduce<Record<string, number>>((counts, message) => {
      counts[message.channel] = (counts[message.channel] || 0) + 1;
      return counts;
    }, {}),
  });
});

app.listen(Number(process.env.PORT || 4011), () => log.info("notify simulator listening"));
