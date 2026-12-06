import path from "path";
import { randomUUID } from "crypto";
import express from "express";
import { allocate, createObjectStore, envelope, requireInternal, requireUser, userOf, withTransaction, type CandidateInput, type SeatInput } from "@pariksha/shared";
import { bootService, insertOutbox, listen, startOutboxRelay, takeInbox } from "@pariksha/events";

type StoredSeat = SeatInput & { centreName: string };

async function main() {
  const { app, pool, broker, clock, log } = await bootService("examination", path.join(__dirname, "../migrations"));
  const objects = await createObjectStore();
  const secret = process.env.JWT_SECRET || "demo-jwt-secret-change-me";
  await seedSeats();
  startOutboxRelay(pool, broker, log);

  await broker.consume("q.examination.eligible", async (event) => {
    const payload = event.payload as {
      candidateId: string;
      applicationId: string;
      name: string;
      dateOfBirth: string;
      preferences: string[];
      needsGroundFloor: boolean;
      needsScribe: boolean;
      appliedAt: string;
    };
    await withTransaction(pool, async (client) => {
      if (!(await takeInbox(client, event.id))) return;
      await client.query(
        `insert into eligible_candidates
         (candidate_id, application_id, name, date_of_birth, preferences, needs_ground_floor, needs_scribe, applied_at)
         values ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)
         on conflict (candidate_id) do nothing`,
        [
          payload.candidateId,
          payload.applicationId,
          payload.name,
          String(payload.dateOfBirth).slice(0, 10),
          JSON.stringify(payload.preferences),
          payload.needsGroundFloor,
          payload.needsScribe,
          payload.appliedAt,
        ],
      );
    });
    log.info({ eventId: event.id, correlationId: event.correlationId, candidateId: payload.candidateId }, "eligible candidate recorded");
  });

  app.use(express.json({ limit: "20mb" }));

  app.get("/centres", requireUser(secret), async (_req, res) => {
    const rows = await pool.query("select centre_id, centre_name, district, count(*)::int as seats from seats group by centre_id, centre_name, district order by centre_id");
    res.json({ centres: rows.rows });
  });

  app.post("/allocation/runs", requireUser(secret, ["board_admin"]), async (req, res) => {
    const snapshotKey = String(req.body.snapshotKey || randomUUID());
    const existing = await pool.query("select * from allocation_runs where snapshot_key = $1", [snapshotKey]);
    if (existing.rows[0]) {
      res.status(202).json({ runId: existing.rows[0].id, status: existing.rows[0].status, duplicate: true });
      return;
    }
    const input = req.body.mode === "snapshot"
      ? { mode: "snapshot", candidates: req.body.candidates, seats: req.body.seats }
      : { mode: "eligible", ...(await loadEligibleInput()) };
    if (!Array.isArray(input.candidates) || !Array.isArray(input.seats)) {
      res.status(400).json({ error: "candidates and seats are required" });
      return;
    }
    const runId = randomUUID();
    await withTransaction(pool, async (client) => {
      await client.query(
        "insert into allocation_runs (id, snapshot_key, status, input) values ($1,$2,'queued',$3::jsonb)",
        [runId, snapshotKey, JSON.stringify(input)],
      );
      await insertOutbox(client, envelope("allocation.requested", { runId }, runId, `allocation.requested:${runId}`, clock.now().toISOString()));
    });
    res.status(202).json({ runId, status: "queued" });
  });

  app.get("/allocation/runs/:id", requireUser(secret, ["board_admin", "department"]), async (req, res) => {
    const run = await pool.query("select id, snapshot_key, status, checksum, result, created_at from allocation_runs where id = $1", [req.params.id]);
    if (!run.rowCount) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.json({ run: run.rows[0] });
  });

  app.post("/internal/allocation/runs/:id/execute", requireInternal, async (req, res) => {
    try {
      const outcome = await executeRun(req.params.id);
      res.json(outcome);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.get("/eligible/mine", requireUser(secret, ["candidate"]), async (req, res) => {
    const row = await pool.query("select candidate_id from eligible_candidates where candidate_id = $1", [userOf(req).id]);
    res.json({ eligible: row.rowCount === 1 });
  });

  app.get("/allocations/mine", requireUser(secret, ["candidate"]), async (req, res) => {
    const user = userOf(req);
    const row = await pool.query(
      `select a.candidate_id, a.seat_id, s.centre_name, s.district, s.shift, s.seat_number
       from seat_allocations a join seats s on s.id = a.seat_id where a.candidate_id = $1`,
      [user.id],
    );
    res.json({ allocation: row.rows[0] || null });
  });

  app.post("/internal/admit-cards/crash-log", express.json(), requireInternal, async (req, res) => {
    await pool.query("insert into admit_crash_log (candidate_id, note) values ($1,$2)", [req.body.candidateId, req.body.note || "sigkill-before-commit"]);
    res.json({ ok: true });
  });

  app.post("/internal/admit-cards/commit", express.json(), requireInternal, async (req, res) => {
    const body = req.body;
    const inserted = await pool.query(
      `insert into admit_cards (id, candidate_id, version, object_key, token, status, centre_name, shift, seat_number, seat_id)
       values ($1,$2,$3,$4,$5,'ready',$6,$7,$8,$9)
       on conflict (candidate_id, version) do nothing returning id`,
      [body.id, body.candidateId, body.version, body.objectKey, body.token, body.centreName, body.shift, body.seatNumber, body.seatId],
    );
    res.json({ created: inserted.rowCount === 1 });
  });

  app.get("/admit-cards/progress", requireUser(secret, ["board_admin"]), async (_req, res) => {
    const cards = await pool.query("select status, count(*)::int as count from admit_cards group by status");
    const crashes = await pool.query("select count(*)::int as count from admit_crash_log");
    const allocated = await pool.query("select count(*)::int as count from seat_allocations");
    res.json({ cards: cards.rows, crashes: crashes.rows[0].count, allocated: allocated.rows[0].count });
  });

  app.get("/admit-cards/mine", requireUser(secret, ["candidate"]), async (req, res) => {
    const rows = await pool.query("select id, version, status, centre_name, shift, seat_number, token from admit_cards where candidate_id = $1 order by version", [userOf(req).id]);
    res.json({ cards: rows.rows });
  });

  app.get("/admit-cards/:id/download", requireUser(secret), async (req, res) => {
    const card = await pool.query("select * from admit_cards where id = $1", [req.params.id]);
    const row = card.rows[0];
    if (!row) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const user = userOf(req);
    if (user.role === "candidate" && row.candidate_id !== user.id) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    const body = await objects.get("admit-cards", row.object_key);
    res.setHeader("content-type", "application/pdf");
    res.send(body);
  });

  app.get("/verify/:token", async (req, res) => {
    const card = await pool.query("select centre_name, shift, seat_number, version, status from admit_cards where token = $1", [req.params.token]);
    if (!card.rowCount) {
      res.status(404).json({ valid: false });
      return;
    }
    res.json({ valid: true, centre: card.rows[0].centre_name, shift: card.rows[0].shift, seat: card.rows[0].seat_number, version: card.rows[0].version, status: card.rows[0].status });
  });

  listen(app, log, "examination");

  async function seedSeats() {
    const count = await pool.query("select count(*)::int as count from seats");
    if (count.rows[0].count > 0) return;
    const districts = [
      ["Hyderabad", "HYD"],
      ["Rangareddy", "RR"],
      ["Medchal", "MED"],
      ["Warangal", "WGL"],
    ];
    for (const [district, code] of districts) {
      for (const shift of [1, 2]) {
        for (let n = 1; n <= 8; n++) {
          await pool.query(
            `insert into seats (id, district, centre_id, centre_name, shift, seat_number, ground_floor, scribe)
             values ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [`${code}-S${shift}-${n}`, district, code, `${district} Centre ${code}`, shift, n, n <= 4, n % 4 === 1],
          );
        }
      }
    }
  }

  async function loadEligibleInput() {
    const eligible = await pool.query("select * from eligible_candidates order by applied_at, candidate_id");
    const seats = await pool.query("select * from seats order by district, centre_id, shift, seat_number");
    return {
      candidates: eligible.rows.map((row) => ({
        id: row.candidate_id,
        appliedAt: new Date(row.applied_at).toISOString(),
        preferences: row.preferences,
        needsGroundFloor: row.needs_ground_floor,
        needsScribe: row.needs_scribe,
        name: row.name,
        dateOfBirth: row.date_of_birth,
        applicationId: row.application_id,
      })),
      seats: seats.rows.map(toSeat),
    };
  }

  function toSeat(row: Record<string, any>): StoredSeat {
    return {
      id: row.id,
      district: row.district,
      centreId: row.centre_id || row.centreId,
      centreName: row.centre_name || row.centreName || row.centre_id || row.centreId,
      shift: Number(row.shift),
      seatNumber: Number(row.seat_number ?? row.seatNumber),
      groundFloor: Boolean(row.ground_floor ?? row.groundFloor),
      scribe: Boolean(row.scribe),
    };
  }

  async function executeRun(runId: string) {
    return withTransaction(pool, async (client) => {
      await client.query("select pg_advisory_xact_lock(742001)");
      const found = await client.query("select * from allocation_runs where id = $1 for update", [runId]);
      const run = found.rows[0];
      if (!run) throw new Error("run not found");
      if (run.status === "completed") return { runId, status: "completed", checksum: run.checksum, duplicate: true };
      const input = run.input;
      if (input.mode === "eligible") {
        const live = await loadEligibleInput();
        input.candidates = live.candidates;
        input.seats = live.seats;
      }
      const seats: StoredSeat[] = input.seats.map(toSeat);
      const taken = new Set<string>();
      const already = new Set<string>();
      if (input.mode === "eligible") {
        const existing = await client.query("select candidate_id, seat_id from seat_allocations");
        for (const row of existing.rows) {
          taken.add(row.seat_id);
          already.add(row.candidate_id);
        }
      }
      const candidates: CandidateInput[] = input.candidates.filter((candidate: CandidateInput) => !already.has(candidate.id));
      const freeSeats = seats.filter((seat) => !taken.has(seat.id));
      const result = allocate(candidates, freeSeats);
      const seatById = new Map(seats.map((seat) => [seat.id, seat]));
      const candidateById = new Map<string, CandidateInput & { name?: string; dateOfBirth?: string; applicationId?: string }>(
        input.candidates.map((candidate: CandidateInput & { name?: string; dateOfBirth?: string; applicationId?: string }) => [candidate.id, candidate]),
      );
      for (const assignment of result.assignments) {
        if (input.mode === "eligible") {
          await client.query("insert into seat_allocations (candidate_id, seat_id, run_id) values ($1,$2,$3)", [assignment.candidateId, assignment.seatId, runId]);
        } else {
          await client.query("insert into run_assignments (run_id, candidate_id, seat_id) values ($1,$2,$3)", [runId, assignment.candidateId, assignment.seatId]);
        }
        const seat = seatById.get(assignment.seatId)!;
        const candidate = candidateById.get(assignment.candidateId)!;
        if (input.mode !== "eligible") continue;
        await insertOutbox(client, envelope("seat.allocated", {
          candidateId: assignment.candidateId,
          applicationId: candidate.applicationId || assignment.candidateId,
          name: candidate.name || assignment.candidateId,
          dateOfBirth: candidate.dateOfBirth || "1990-01-01",
          seatId: seat.id,
          centreId: seat.centreId,
          centreName: seat.centreName,
          district: seat.district,
          shift: seat.shift,
          seatNumber: seat.seatNumber,
          version: 1,
          runId,
        }, runId, `seat.allocated:${runId}:${assignment.candidateId}`, clock.now().toISOString()));
      }
      const stored = { assignments: result.assignments, unallocated: result.unallocated, checksum: result.checksum };
      await client.query("update allocation_runs set status = 'completed', checksum = $2, result = $3::jsonb where id = $1", [runId, result.checksum, JSON.stringify(stored)]);
      return { runId, status: "completed", ...stored };
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
