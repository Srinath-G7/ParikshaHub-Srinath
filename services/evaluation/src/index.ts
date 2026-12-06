import path from "path";
import { createHash, randomUUID } from "crypto";
import express from "express";
import {
  classifySheet,
  createObjectStore,
  envelope,
  missingParts,
  normalizeMark,
  populationStats,
  questionDiff,
  rankCandidates,
  requireUser,
  scoreSheet,
  sha256,
  withTransaction,
  type QuestionKey,
} from "@pariksha/shared";
import { bootService, insertOutbox, listen, startOutboxRelay } from "@pariksha/events";

async function main() {
  const { app, pool, broker, clock, log } = await bootService("evaluation", path.join(__dirname, "../migrations"));
  const objects = await createObjectStore();
  const secret = process.env.JWT_SECRET || "demo-jwt-secret-change-me";
  startOutboxRelay(pool, broker, log);

  app.put("/uploads/:id/parts/:part", express.raw({ type: "application/octet-stream", limit: "8mb" }), async (req, res) => {
    const session = await pool.query("select * from upload_sessions where id = $1", [req.params.id]);
    if (!session.rowCount) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const part = Number(req.params.part);
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const checksum = sha256(body);
    if (req.header("x-part-checksum") && req.header("x-part-checksum") !== checksum) {
      res.status(400).json({ error: "part checksum mismatch" });
      return;
    }
    await objects.put("answer-sheets", `uploads/${req.params.id}/part-${part}`, body, "application/octet-stream");
    await pool.query(
      `insert into upload_parts (session_id, part_number, checksum, byte_size) values ($1,$2,$3,$4)
       on conflict (session_id, part_number) do update set checksum = excluded.checksum, byte_size = excluded.byte_size`,
      [req.params.id, part, checksum, body.length],
    );
    res.json({ part, checksum, duplicate: false });
  });

  app.use(express.json({ limit: "20mb" }));

  app.post("/uploads", requireUser(secret, ["scanner", "board_admin"]), async (req, res) => {
    const batchId = String(req.body.batchId || "");
    const existing = await pool.query("select * from upload_sessions where batch_id = $1", [batchId]);
    if (existing.rowCount) {
      const parts = await pool.query("select part_number from upload_parts where session_id = $1 order by part_number", [existing.rows[0].id]);
      res.json({ session: existing.rows[0], completedParts: parts.rows.map((row) => row.part_number), duplicateBatch: true });
      return;
    }
    const id = randomUUID();
    await pool.query(
      `insert into upload_sessions (id, batch_id, logical_key, candidate_id, shift_id, date_of_birth, total_parts, expected_checksum, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'open')`,
      [id, batchId, req.body.logicalKey, req.body.candidateId, req.body.shiftId, req.body.dateOfBirth, Number(req.body.totalParts), req.body.checksum],
    );
    res.status(201).json({ sessionId: id, completedParts: [] });
  });

  app.get("/uploads/:id", requireUser(secret, ["scanner", "board_admin", "reviewer"]), async (req, res) => {
    const session = await pool.query("select * from upload_sessions where id = $1", [req.params.id]);
    if (!session.rowCount) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const parts = await pool.query("select part_number from upload_parts where session_id = $1 order by part_number", [req.params.id]);
    const completed = parts.rows.map((row) => row.part_number);
    res.json({
      session: session.rows[0],
      completedParts: completed,
      missingParts: missingParts(session.rows[0].total_parts, completed),
    });
  });

  app.post("/uploads/:id/complete", requireUser(secret, ["scanner", "board_admin"]), async (req, res) => {
    try {
      const outcome = await completeUpload(req.params.id);
      res.json(outcome);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.post("/answer-keys/generate", requireUser(secret, ["expert", "board_admin"]), async (req, res) => {
    const shiftId = String(req.body.shiftId);
    const correct = String(req.body.correct || "A");
    const questions = Array.from({ length: 150 }, () => ({ accepted: [correct], dropped: false }));
    const created = await insertKey(shiftId, questions, "provisional");
    res.status(201).json(created);
  });

  app.post("/answer-keys", requireUser(secret, ["expert", "board_admin"]), async (req, res) => {
    const questions = req.body.questions as QuestionKey[];
    if (!Array.isArray(questions) || questions.length !== 150) {
      res.status(400).json({ error: "an answer key must contain exactly 150 questions" });
      return;
    }
    const created = await insertKey(String(req.body.shiftId), questions, "provisional");
    res.status(201).json(created);
  });

  app.post("/answer-keys/:id/revise", requireUser(secret, ["expert", "board_admin"]), async (req, res) => {
    const current = await pool.query("select * from answer_keys where id = $1", [req.params.id]);
    if (!current.rowCount) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const questions = await loadQuestions(req.params.id);
    for (const change of req.body.changes || []) {
      const index = Number(change.number) - 1;
      questions[index] = {
        accepted: change.accepted || questions[index].accepted,
        dropped: change.dropped ?? questions[index].dropped,
      };
    }
    const created = await insertKey(current.rows[0].shift_id, questions, "provisional");
    await enqueueRecalculate(`revise:${created.id}`);
    res.status(201).json(created);
  });

  app.post("/answer-keys/:id/finalize", requireUser(secret, ["expert", "board_admin"]), async (req, res) => {
    await pool.query("update answer_keys set status = 'final' where id = $1", [req.params.id]);
    res.json({ id: req.params.id, status: "final" });
  });

  app.get("/answer-keys", requireUser(secret, ["expert", "board_admin", "reviewer"]), async (_req, res) => {
    const rows = await pool.query("select * from answer_keys order by shift_id, version");
    res.json({ keys: rows.rows });
  });

  app.get("/sheets", requireUser(secret, ["reviewer", "board_admin", "expert", "scanner"]), async (_req, res) => {
    const sheets = await pool.query("select id, logical_key, candidate_id, shift_id, checksum, status from sheets order by created_at");
    const conflicts = await pool.query("select * from sheet_conflicts order by created_at");
    res.json({ sheets: sheets.rows, conflicts: conflicts.rows });
  });

  app.get("/scores", requireUser(secret, ["expert", "board_admin", "department"]), async (_req, res) => {
    const rows = await pool.query("select * from scores order by shift_id, rank nulls last, candidate_id");
    res.json({ scores: rows.rows });
  });

  app.post("/internal/recalculate", async (req, res) => {
    if (req.header("x-internal-token") !== process.env.INTERNAL_TOKEN && !req.header("authorization")) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    try {
      res.json(await recalculate(req.body?.shiftIds));
    } catch (error) {
      res.status(409).json({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.post("/publish", requireUser(secret, ["board_admin"]), async (req, res) => {
    try {
      const snapshot = await recalculate(Array.isArray(req.body.shiftIds) ? req.body.shiftIds.map(String) : undefined);
      const revisionId = randomUUID();
      const publishAt = req.body.publishAt || clock.now().toISOString();
      const body = { ...snapshot, revisionId, publishAt };
      const objectKey = `snapshots/${revisionId}.json`;
      await objects.put("answer-sheets", objectKey, Buffer.from(JSON.stringify(body)), "application/json");
      await withTransaction(pool, async (client) => {
        await insertOutbox(client, envelope("result.snapshot.ready", {
          revisionId,
          publishAt,
          objectKey,
          expectedCount: snapshot.rows.length,
          normalizationVersion: snapshot.normalizationVersion,
        }, revisionId, `result.snapshot.ready:${revisionId}`, clock.now().toISOString()));
      });
      res.status(202).json({ revisionId, publishAt, expectedCount: snapshot.rows.length, normalizationVersion: snapshot.normalizationVersion });
    } catch (error) {
      res.status(409).json({ error: error instanceof Error ? error.message : String(error) });
    }
  });

  listen(app, log, "evaluation");

  async function completeUpload(sessionId: string) {
    const sessionResult = await pool.query("select * from upload_sessions where id = $1", [sessionId]);
    const session = sessionResult.rows[0];
    if (!session) throw new Error("upload not found");
    const parts = await pool.query("select part_number from upload_parts where session_id = $1 order by part_number", [sessionId]);
    const completed = parts.rows.map((row) => row.part_number);
    const missing = missingParts(session.total_parts, completed);
    if (missing.length) throw new Error(`missing parts: ${missing.join(",")}`);
    const buffers: Buffer[] = [];
    for (const part of completed) buffers.push(await objects.get("answer-sheets", `uploads/${sessionId}/part-${part}`));
    const file = Buffer.concat(buffers);
    const checksum = sha256(file);
    if (checksum !== session.expected_checksum) throw new Error("file checksum mismatch");
    const existing = await pool.query("select * from sheets where logical_key = $1", [session.logical_key]);
    const kind = classifySheet(existing.rows[0]?.checksum, checksum);
    if (kind === "duplicate") {
      await pool.query("update upload_sessions set status = 'duplicate' where id = $1", [sessionId]);
      return { status: "duplicate", sheetId: existing.rows[0].id };
    }
    if (kind === "conflict") {
      await pool.query(
        "insert into sheet_conflicts (id, logical_key, existing_checksum, incoming_checksum, session_id) values ($1,$2,$3,$4,$5)",
        [randomUUID(), session.logical_key, existing.rows[0].checksum, checksum, sessionId],
      );
      await pool.query("update upload_sessions set status = 'conflict' where id = $1", [sessionId]);
      return { status: "conflict" };
    }
    const sheetId = randomUUID();
    const objectKey = `sheets/${session.logical_key}.json`;
    await objects.put("answer-sheets", objectKey, file, "application/json");
    await withTransaction(pool, async (client) => {
      await client.query(
        `insert into sheets (id, logical_key, candidate_id, shift_id, date_of_birth, checksum, object_key, status)
         values ($1,$2,$3,$4,$5,$6,$7,'accepted')`,
        [sheetId, session.logical_key, session.candidate_id, session.shift_id, session.date_of_birth, checksum, objectKey],
      );
      await client.query("update upload_sessions set status = 'accepted' where id = $1", [sessionId]);
      await insertOutbox(client, envelope("sheet.accepted", { sheetId }, sheetId, `sheet.accepted:${sheetId}`, clock.now().toISOString()));
    });
    return { status: "accepted", sheetId };
  }

  async function insertKey(shiftId: string, questions: QuestionKey[], status: string) {
    const versionRow = await pool.query("select coalesce(max(version), 0)::int as version from answer_keys where shift_id = $1", [shiftId]);
    const version = versionRow.rows[0].version + 1;
    const id = randomUUID();
    await withTransaction(pool, async (client) => {
      await client.query("insert into answer_keys (id, shift_id, version, status) values ($1,$2,$3,$4)", [id, shiftId, version, status]);
      for (let i = 0; i < questions.length; i++) {
        await client.query(
          "insert into answer_key_questions (key_id, number, accepted, dropped) values ($1,$2,$3::jsonb,$4)",
          [id, i + 1, JSON.stringify(questions[i].accepted), questions[i].dropped],
        );
      }
    });
    return { id, shiftId, version, questions: questions.length };
  }

  async function loadQuestions(keyId: string): Promise<QuestionKey[]> {
    const rows = await pool.query("select number, accepted, dropped from answer_key_questions where key_id = $1 order by number", [keyId]);
    return rows.rows.map((row) => ({ accepted: row.accepted, dropped: row.dropped }));
  }

  async function enqueueRecalculate(reason: string) {
    await withTransaction(pool, async (client) => {
      const id = `scoring.requested:${reason}:${randomUUID()}`;
      await insertOutbox(client, envelope("scoring.requested", { reason }, reason, id, clock.now().toISOString()));
    });
  }

  async function recalculate(shiftIds?: string[]) {
    const conflicts = await pool.query("select count(*)::int as count from sheet_conflicts");
    if (!shiftIds?.length && conflicts.rows[0].count > 0) throw new Error("publication blocked: conflicting answer sheets need review");
    const allSheets = await pool.query("select * from sheets where status = 'accepted' order by candidate_id");
    const sheets = { rows: allSheets.rows.filter((sheet) => !shiftIds?.length || shiftIds.includes(sheet.shift_id)), rowCount: 0 };
    sheets.rowCount = sheets.rows.length;
    const latestKeys = await pool.query(
      `select distinct on (shift_id) * from answer_keys order by shift_id, version desc`,
    );
    const keyByShift = new Map(latestKeys.rows.map((row) => [row.shift_id, row]));
    for (const sheet of sheets.rows) {
      const key = keyByShift.get(sheet.shift_id);
      if (!key) throw new Error(`no answer key for shift ${sheet.shift_id}`);
      if (key.status !== "final") throw new Error(`answer key for shift ${sheet.shift_id} is still provisional`);
      const existing = await pool.query("select id from scores where sheet_id = $1 and key_id = $2", [sheet.id, key.id]);
      if (existing.rowCount) continue;
      const file = await objects.get("answer-sheets", sheet.object_key);
      const parsed = JSON.parse(file.toString("utf8")) as { answers: Array<string | null> };
      const questions = await loadQuestions(key.id);
      const scored = scoreSheet(parsed.answers, questions);
      let changed: number[] = [];
      const previousKey = await pool.query(
        "select id from answer_keys where shift_id = $1 and version < $2 order by version desc limit 1",
        [sheet.shift_id, key.version],
      );
      if (previousKey.rowCount) {
        const oldQuestions = await loadQuestions(previousKey.rows[0].id);
        changed = questionDiff(oldQuestions, questions, parsed.answers);
      }
      await pool.query(
        `insert into scores (id, sheet_id, key_id, candidate_id, shift_id, quarter_points, wrong_count, raw_marks, changed_questions)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)
         on conflict (sheet_id, key_id) do nothing`,
        [randomUUID(), sheet.id, key.id, sheet.candidate_id, sheet.shift_id, scored.quarterPoints, scored.wrongCount, scored.rawMarks, JSON.stringify(changed)],
      );
    }
    const selectedSheets = new Set(sheets.rows.map((sheet) => sheet.id));
    const scoreResult = await pool.query(
      `select s.*, sh.date_of_birth from scores s
       join sheets sh on sh.id = s.sheet_id
       join answer_keys k on k.id = s.key_id
       where k.id in (select distinct on (shift_id) id from answer_keys order by shift_id, version desc)`,
    );
    const scoreRows = { rows: scoreResult.rows.filter((row) => selectedSheets.has(row.sheet_id)) };
    if (scoreRows.rows.length !== sheets.rows.length) throw new Error("not every accepted sheet has a final-key score");
    const byShift = new Map<string, number[]>();
    for (const row of scoreRows.rows) {
      const list = byShift.get(row.shift_id) || [];
      list.push(Number(row.raw_marks));
      byShift.set(row.shift_id, list);
    }
    const shiftStats = new Map<string, { mean: number; std: number }>();
    for (const [shiftId, values] of byShift) shiftStats.set(shiftId, populationStats(values));
    const overall = populationStats(scoreRows.rows.map((row) => Number(row.raw_marks)));
    const normalized = scoreRows.rows.map((row) => {
      const stats = shiftStats.get(row.shift_id)!;
      return {
        candidateId: row.candidate_id,
        shiftId: row.shift_id,
        rawMarks: Number(row.raw_marks),
        wrongCount: row.wrong_count,
        dateOfBirth: String(row.date_of_birth).slice(0, 10),
        changedQuestions: row.changed_questions,
        normalized: normalizeMark(Number(row.raw_marks), stats.mean, stats.std, overall.mean, overall.std),
        scoreId: row.id,
      };
    });
    const ranked = rankCandidates(normalized);
    for (const row of ranked) {
      const scoreId = normalized.find((item) => item.candidateId === row.candidateId)!.scoreId;
      await pool.query("update scores set normalized = $2, rank = $3 where id = $1", [scoreId, row.normalized, row.rank]);
    }
    const normalizationVersion = createHash("sha256")
      .update(JSON.stringify({ overall, shifts: [...shiftStats.entries()], keys: latestKeys.rows.map((row) => row.id) }))
      .digest("hex")
      .slice(0, 16);
    return {
      normalizationVersion,
      population: true,
      zeroVariancePolicy: "map the candidate to the overall mean when the shift standard deviation is zero",
      rows: ranked.map((row) => ({
        candidateId: row.candidateId,
        shiftId: normalized.find((item) => item.candidateId === row.candidateId)!.shiftId,
        rawMarks: normalized.find((item) => item.candidateId === row.candidateId)!.rawMarks,
        wrongCount: row.wrongCount,
        dateOfBirth: row.dateOfBirth,
        normalized: row.normalized,
        rank: row.rank,
        changedQuestions: normalized.find((item) => item.candidateId === row.candidateId)!.changedQuestions,
      })),
    };
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
