import path from "path";
import { randomUUID } from "crypto";
import express from "express";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { boolean, date, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import {
  FEE_CURRENCY,
  FEE_PAISE,
  applySuccessfulPayment,
  applyWaiver,
  envelope,
  hashPassword,
  paymentIdempotencyKey,
  requireUser,
  signToken,
  userOf,
  verifyPassword,
  withTransaction,
  type PaymentRecord,
} from "@pariksha/shared";
import { bootService, insertOutbox, listen, startOutboxRelay } from "@pariksha/events";

const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull(),
  name: text("name").notNull(),
  dateOfBirth: date("date_of_birth"),
});

const applications = pgTable("applications", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id").notNull(),
  status: text("status").notNull(),
  preferences: jsonb("preferences").$type<string[]>().notNull(),
  needsGroundFloor: boolean("needs_ground_floor").notNull(),
  needsScribe: boolean("needs_scribe").notNull(),
  feePaise: integer("fee_paise").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

const DEMO = [
  { id: "user-candidate", email: "candidate@parikshahub.local", role: "candidate", name: "Demo Candidate", dob: "1998-04-12" },
  { id: "user-admin", email: "admin@parikshahub.local", role: "board_admin", name: "Board Admin", dob: null },
  { id: "user-finance", email: "finance@parikshahub.local", role: "finance", name: "Finance Officer", dob: null },
  { id: "user-scanner", email: "scanner@parikshahub.local", role: "scanner", name: "Scanning Operator", dob: null },
  { id: "user-expert", email: "expert@parikshahub.local", role: "expert", name: "Subject Expert", dob: null },
  { id: "user-reviewer", email: "reviewer@parikshahub.local", role: "reviewer", name: "Sheet Reviewer", dob: null },
  { id: "user-department", email: "department@parikshahub.local", role: "department", name: "Department Officer", dob: null },
];

async function main() {
  const { app, pool, broker, clock, log } = await bootService(
    "application",
    path.join(__dirname, "../migrations"),
  );
  const db = drizzle(pool);
  const secret = process.env.JWT_SECRET || "demo-jwt-secret-change-me";
  const passwordHash = hashPassword("demo123");
  for (const user of DEMO) {
    await pool.query(
      `insert into users (id, email, password_hash, role, name, date_of_birth)
       values ($1,$2,$3,$4,$5,$6) on conflict (id) do nothing`,
      [user.id, user.email, passwordHash, user.role, user.name, user.dob],
    );
  }
  startOutboxRelay(pool, broker, log);

  app.post("/payments/callback", express.raw({ type: "application/json" }), async (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
    const signature = req.header("x-signature") || "";
    const { verifySignature } = await import("@pariksha/shared");
    if (!verifySignature(process.env.PAYMENT_WEBHOOK_SECRET || "demo-webhook-secret", raw, signature)) {
      res.status(401).json({ error: "invalid signature" });
      return;
    }
    try {
      const outcome = await confirmPayment(JSON.parse(raw), "callback");
      res.json(outcome);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.use(express.json());

  app.post("/auth/register", async (req, res) => {
    const email = String(req.body.email || "").toLowerCase();
    const password = String(req.body.password || "");
    const name = String(req.body.name || "");
    const dateOfBirth = String(req.body.dateOfBirth || "");
    if (!email || password.length < 6 || !name || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
      res.status(400).json({ error: "email, password (6+), name and dateOfBirth (YYYY-MM-DD) are required" });
      return;
    }
    const id = randomUUID();
    try {
      await pool.query(
        `insert into users (id, email, password_hash, role, name, date_of_birth) values ($1,$2,$3,'candidate',$4,$5)`,
        [id, email, hashPassword(password), name, dateOfBirth],
      );
    } catch {
      res.status(409).json({ error: "email already registered" });
      return;
    }
    const token = signToken({ id, email, role: "candidate", name }, secret);
    res.status(201).json({ token, user: { id, email, role: "candidate", name } });
  });

  app.post("/auth/login", async (req, res) => {
    const email = String(req.body.email || "").toLowerCase();
    const found = await db.select().from(users).where(eq(users.email, email));
    const user = found[0];
    if (!user || !verifyPassword(String(req.body.password || ""), user.passwordHash)) {
      res.status(401).json({ error: "invalid credentials" });
      return;
    }
    const authUser = { id: user.id, email: user.email, role: user.role as "candidate", name: user.name };
    res.json({ token: signToken(authUser, secret), user: authUser });
  });

  app.get("/auth/me", requireUser(secret), async (req, res) => {
    res.json({ user: userOf(req) });
  });

  app.post("/applications", requireUser(secret, ["candidate"]), async (req, res) => {
    const user = userOf(req);
    const preferences = req.body.preferences as string[];
    if (!Array.isArray(preferences) || preferences.length !== 3 || new Set(preferences).size !== 3) {
      res.status(400).json({ error: "three distinct district preferences are required" });
      return;
    }
    const existing = await pool.query("select id from applications where candidate_id = $1 limit 1", [user.id]);
    if (existing.rowCount) {
      res.status(409).json({ error: "application already exists", id: existing.rows[0].id });
      return;
    }
    const waiverCode = req.body.waiverCode ? String(req.body.waiverCode) : null;
    const id = randomUUID();
    const createdAt = clock.now();
    await pool.query(
      `insert into applications (id, candidate_id, status, preferences, needs_ground_floor, needs_scribe, fee_paise, waiver_code, created_at)
       values ($1,$2,'submitted',$3::jsonb,$4,$5,$6,$7,$8)`,
      [id, user.id, JSON.stringify(preferences), Boolean(req.body.needsGroundFloor), Boolean(req.body.needsScribe), waiverCode ? 0 : FEE_PAISE, waiverCode, createdAt],
    );
    res.status(201).json({ id, status: "submitted", feePaise: waiverCode ? 0 : FEE_PAISE });
  });

  app.get("/applications/mine", requireUser(secret), async (req, res) => {
    const user = userOf(req);
    const rows = await db.select().from(applications).where(eq(applications.candidateId, user.id));
    res.json({ applications: rows });
  });

  app.get("/applications/:id", requireUser(secret), async (req, res) => {
    const row = await loadApplication(req.params.id);
    if (!row) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const user = userOf(req);
    if (user.role === "candidate" && row.candidate_id !== user.id) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    const payment = await pool.query("select * from payments where application_id = $1", [row.id]);
    res.json({ application: row, payment: payment.rows[0] || null });
  });

  app.post("/applications/:id/pay", requireUser(secret, ["candidate"]), async (req, res) => {
    const user = userOf(req);
    const application = await loadApplication(req.params.id);
    if (!application || application.candidate_id !== user.id) {
      res.status(404).json({ error: "not found" });
      return;
    }
    try {
      const result = await ensurePayment(application, req.body.fault ? String(req.body.fault) : "none");
      res.status(result.httpStatus).json(result.body);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.post("/payments/:id/reconcile", requireUser(secret, ["candidate", "finance", "board_admin"]), async (req, res) => {
    const payment = await pool.query("select * from payments where id = $1", [req.params.id]);
    const row = payment.rows[0];
    if (!row) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const user = userOf(req);
    const application = await loadApplication(row.application_id);
    if (user.role === "candidate" && application.candidate_id !== user.id) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    if (row.status === "paid" || row.status === "waived") {
      res.json({ status: row.status, duplicate: true });
      return;
    }
    const remote = await fetch(`${process.env.PAYMENT_SIM_URL || "http://localhost:4010"}/charges/by-key/${encodeURIComponent(row.idempotency_key)}`);
    if (remote.status === 404) {
      res.json({ status: "pending", reason: "gateway has no charge; a new charge was not created" });
      return;
    }
    const charge = await remote.json() as { reportedStatus: string; id: string; amountPaise: number; currency: string; idempotencyKey: string };
    if (charge.reportedStatus !== "succeeded") {
      await recordAttempt(row.id, "reconcile-pending", charge);
      res.json({ status: "pending", reason: "gateway status is not succeeded yet", reportedStatus: charge.reportedStatus });
      return;
    }
    const outcome = await confirmPayment({ ...charge, status: "succeeded", chargeId: charge.id }, "reconcile");
    res.json(outcome);
  });

  app.get("/payments/:id", requireUser(secret), async (req, res) => {
    const payment = await pool.query("select * from payments where id = $1", [req.params.id]);
    if (!payment.rowCount) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.json({ payment: payment.rows[0] });
  });

  listen(app, log, "application");

  async function loadApplication(id: string) {
    const result = await pool.query("select * from applications where id = $1", [id]);
    return result.rows[0];
  }

  async function ensurePayment(application: Record<string, unknown>, fault: string) {
    if (application.waiver_code) {
      const waived = await withTransaction(pool, async (client) => {
        const existing = await client.query("select * from payments where application_id = $1 for update", [application.id]);
        const current = existing.rows[0];
        const record: PaymentRecord = current
          ? toRecord(current)
          : {
              status: "pending",
              amountPaise: 0,
              currency: FEE_CURRENCY,
              idempotencyKey: paymentIdempotencyKey(String(application.id)),
              eligibleEmitted: false,
            };
        const applied = applyWaiver(record, String(application.waiver_code));
        const paymentId = current?.id || randomUUID();
        if (!current) {
          await client.query(
            `insert into payments (id, application_id, idempotency_key, amount_paise, currency, status, eligible_emitted)
             values ($1,$2,$3,0,'INR','waived',$4)`,
            [paymentId, application.id, record.idempotencyKey, applied.payment.eligibleEmitted],
          );
        }
        if (applied.emitEligible) await emitEligible(client, application, paymentId);
        return { paymentId, status: "waived" };
      });
      return { httpStatus: 200, body: waived };
    }

    const idempotencyKey = paymentIdempotencyKey(String(application.id));
    const paymentId = await withTransaction(pool, async (client) => {
      const existing = await client.query("select * from payments where application_id = $1 for update", [application.id]);
      if (existing.rows[0]) return String(existing.rows[0].id);
      const id = randomUUID();
      await client.query(
        `insert into payments (id, application_id, idempotency_key, amount_paise, currency, status, eligible_emitted)
         values ($1,$2,$3,$4,'INR','pending',false)`,
        [id, application.id, idempotencyKey, FEE_PAISE],
      );
      return id;
    });

    const current = await pool.query("select * from payments where id = $1", [paymentId]);
    if (current.rows[0].status === "paid") {
      return { httpStatus: 200, body: { paymentId, status: "paid", duplicate: true } };
    }

    let response: Response;
    try {
      response = await fetch(`${process.env.PAYMENT_SIM_URL || "http://localhost:4010"}/charges`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idempotencyKey, amountPaise: FEE_PAISE, currency: FEE_CURRENCY, fault }),
        signal: AbortSignal.timeout(2500),
      });
    } catch (error) {
      await recordAttempt(paymentId, "initiate-timeout", { message: error instanceof Error ? error.message : String(error) });
      return { httpStatus: 202, body: { paymentId, status: "pending", reason: "gateway response timed out; the original charge was kept" } };
    }
    const charge = await response.json() as { id: string; amountPaise: number; currency: string; idempotencyKey: string; created: boolean };
    await recordAttempt(paymentId, "initiate-response", charge);
    const outcome = await confirmPayment({ ...charge, status: "succeeded", chargeId: charge.id }, "synchronous");
    return { httpStatus: 200, body: outcome };
  }

  async function confirmPayment(confirmation: { status: "succeeded"; amountPaise: number; currency: string; idempotencyKey: string; chargeId: string }, kind: string) {
    return withTransaction(pool, async (client) => {
      const found = await client.query("select * from payments where idempotency_key = $1 for update", [confirmation.idempotencyKey]);
      const row = found.rows[0];
      if (!row) throw new Error("unknown payment");
      const applied = applySuccessfulPayment(toRecord(row), confirmation);
      await client.query(
        `insert into payment_attempts (id, payment_id, kind, detail) values ($1,$2,$3,$4::jsonb)`,
        [randomUUID(), row.id, kind, JSON.stringify({ duplicate: !applied.emitEligible, chargeId: confirmation.chargeId })],
      );
      if (!applied.emitEligible) return { paymentId: row.id, status: row.status, duplicate: true };
      await client.query(
        "update payments set status = 'paid', provider_charge_id = $2, eligible_emitted = true where id = $1",
        [row.id, confirmation.chargeId],
      );
      await client.query("update applications set status = 'paid' where id = $1", [row.application_id]);
      const application = await client.query("select * from applications where id = $1", [row.application_id]);
      await emitEligible(client, application.rows[0], row.id);
      return { paymentId: row.id, status: "paid", duplicate: false };
    });
  }

  async function emitEligible(client: { query: typeof pool.query }, application: Record<string, any>, paymentId: string) {
    const profile = await client.query("select * from users where id = $1", [application.candidate_id]);
    const user = profile.rows[0];
    const event = envelope(
      "application.eligible",
      {
        candidateId: user.id,
        applicationId: application.id,
        name: user.name,
        dateOfBirth: user.date_of_birth,
        preferences: application.preferences,
        needsGroundFloor: application.needs_ground_floor,
        needsScribe: application.needs_scribe,
        appliedAt: new Date(application.created_at).toISOString(),
        paymentId,
      },
      application.id,
      `application.eligible:${application.id}`,
      clock.now().toISOString(),
    );
    await insertOutbox(client, event);
    await client.query("update applications set status = $2 where id = $1", [application.id, application.waiver_code ? "waived" : "paid"]);
  }

  async function recordAttempt(paymentId: string, kind: string, detail: unknown) {
    await pool.query("insert into payment_attempts (id, payment_id, kind, detail) values ($1,$2,$3,$4::jsonb)", [
      randomUUID(),
      paymentId,
      kind,
      JSON.stringify(detail),
    ]);
  }

  function toRecord(row: Record<string, any>): PaymentRecord {
    return {
      status: row.status,
      amountPaise: row.amount_paise,
      currency: row.currency,
      idempotencyKey: row.idempotency_key,
      eligibleEmitted: row.eligible_emitted,
    };
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
