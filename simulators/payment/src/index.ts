import path from "path";
import { randomUUID } from "crypto";
import express from "express";
import { recordCharge, signBody, withTransaction } from "@pariksha/shared";
import { bootService, listen } from "@pariksha/events";

async function main() {
  const { app, pool, log } = await bootService("payment-sim", path.join(__dirname, "../migrations"));
  await pool.query("insert into settings (id, fault) values ('default', 'none') on conflict (id) do nothing");
  app.use(express.json());

  app.post("/faults", async (req, res) => {
    await pool.query("update settings set fault = $1 where id = 'default'", [String(req.body.fault || "none")]);
    res.json({ fault: req.body.fault || "none" });
  });

  app.post("/charges", async (req, res) => {
    const fault = String(req.body.fault || (await currentFault()));
    const idempotencyKey = String(req.body.idempotencyKey || "");
    const amountPaise = Number(req.body.amountPaise);
    const currency = String(req.body.currency || "INR");
    const outcome = await withTransaction(pool, async (client) => {
      const existing = await client.query("select * from charges where idempotency_key = $1 for update", [idempotencyKey]);
      const current = existing.rows[0];
      const recorded = recordCharge(
        current
          ? { id: current.id, idempotencyKey, amountPaise: current.amount_paise, currency: current.currency, status: "succeeded" }
          : undefined,
        { id: randomUUID(), idempotencyKey, amountPaise, currency },
      );
      if (recorded.created) {
        const reported = fault === "status-lag" || fault === "timeout-lag" ? "pending" : "succeeded";
        await client.query(
          "insert into charges (id, idempotency_key, amount_paise, currency, status, reported_status) values ($1,$2,$3,$4,'succeeded',$5)",
          [recorded.charge.id, idempotencyKey, amountPaise, currency, reported],
        );
      }
      return { ...recorded, reportedStatus: current?.reported_status || (fault === "status-lag" || fault === "timeout-lag" ? "pending" : "succeeded") };
    });
    if ((fault === "timeout" || fault === "timeout-lag") && outcome.created) {
      await new Promise((resolve) => setTimeout(resolve, 8000));
    }
    res.json({
      id: outcome.charge.id,
      idempotencyKey: outcome.charge.idempotencyKey,
      amountPaise: outcome.charge.amountPaise,
      currency: outcome.charge.currency,
      status: "succeeded",
      reportedStatus: outcome.reportedStatus,
      created: outcome.created,
    });
  });

  app.get("/charges/by-key/:key", async (req, res) => {
    const row = await pool.query("select * from charges where idempotency_key = $1", [req.params.key]);
    if (!row.rowCount) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const charge = row.rows[0];
    res.json({
      id: charge.id,
      idempotencyKey: charge.idempotency_key,
      amountPaise: charge.amount_paise,
      currency: charge.currency,
      status: charge.status,
      reportedStatus: charge.reported_status,
    });
  });

  app.get("/ledger", async (_req, res) => {
    const row = await pool.query("select count(*)::int as count, coalesce(sum(amount_paise),0)::int as amount_paise from charges");
    res.json(row.rows[0]);
  });

  app.post("/callbacks/dispatch", async (req, res) => {
    const row = await pool.query("select * from charges where idempotency_key = $1", [String(req.body.idempotencyKey)]);
    if (!row.rowCount) {
      res.status(404).json({ error: "charge not found" });
      return;
    }
    await pool.query("update charges set reported_status = 'succeeded' where idempotency_key = $1", [req.body.idempotencyKey]);
    const charge = row.rows[0];
    const body = JSON.stringify({
      status: "succeeded",
      amountPaise: charge.amount_paise,
      currency: charge.currency,
      idempotencyKey: charge.idempotency_key,
      chargeId: charge.id,
    });
    const secret = process.env.PAYMENT_WEBHOOK_SECRET || "demo-webhook-secret";
    const response = await fetch(`${process.env.APPLICATION_URL || "http://localhost:3001"}/payments/callback`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-signature": signBody(secret, body) },
      body,
    });
    const payload = await response.json();
    res.status(response.status).json(payload);
  });

  listen(app, log, "payment-sim");

  async function currentFault() {
    const row = await pool.query("select fault from settings where id = 'default'");
    return row.rows[0]?.fault || "none";
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
