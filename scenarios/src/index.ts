import { createHash } from "crypto";
import { populationStats } from "@pariksha/shared";

const gateway = process.env.GATEWAY_URL || "http://localhost:8080";
const application = process.env.APPLICATION_URL || "http://localhost:3001";
const paymentSim = process.env.PAYMENT_SIM_URL || "http://localhost:4010";
const admitWorker = process.env.ADMIT_WORKER_URL || "http://localhost:3102";
const results = process.env.RESULTS_URL || "http://localhost:3004";
const internal = process.env.INTERNAL_TOKEN || "demo-internal-token";

const idArg = process.argv.find((arg) => arg.startsWith("--id="))?.slice(5) || process.argv[process.argv.indexOf("--id") + 1];
const seed = Number(process.argv.find((arg) => arg.startsWith("--seed="))?.slice(7) || process.argv[process.argv.indexOf("--seed") + 1] || 42);

async function main() {
  const scenario = Number(idArg);
  const implemented: Record<number, () => Promise<void>> = {
    1: scenario1,
    2: scenario2,
    4: scenario4,
    7: scenario7,
    10: scenario10,
  };
  if (!implemented[scenario]) {
    console.error(`Scenario ${scenario || "?"} is NOT IMPLEMENTED. Implemented: 1, 2, 4, 7, 10.`);
    process.exit(1);
  }
  await implemented[scenario]();
  console.log(`PASS scenario ${scenario} seed ${seed}`);
}

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const text = await response.text();
  const body = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(`${response.status} ${url} ${text}`);
  return body;
}

async function login(email: string, password = "demo123") {
  const body = await request(`${gateway}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  return body.token as string;
}

function auth(token: string, extra?: Record<string, string>) {
  return { authorization: `Bearer ${token}`, "content-type": "application/json", ...extra };
}

async function register(prefix: string) {
  const email = `${prefix}-${seed}-${Date.now()}@scenario.local`;
  const body = await request(`${application}/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "demo123", name: prefix, dateOfBirth: "1999-05-05" }),
  });
  return { token: body.token as string, id: body.user.id as string, email };
}

async function scenario1() {
  const { token, id } = await register("pay");
  const applicationBody = await request(`${gateway}/api/applications`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ preferences: ["Hyderabad", "Rangareddy", "Medchal"], needsGroundFloor: false, needsScribe: false }),
  });
  const before = await request(`${paymentSim}/ledger`);
  await request(`${paymentSim}/faults`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fault: "timeout-lag" }) });
  const pay = await fetch(`${gateway}/api/applications/${applicationBody.id}/pay`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ fault: "timeout-lag" }),
  });
  if (pay.status !== 202) throw new Error(`expected timeout status 202, got ${pay.status}`);
  const ledger1 = await request(`${paymentSim}/ledger`);
  assert(ledger1.count === before.count + 1 && ledger1.amount_paise === before.amount_paise + 50000, "gateway charged once");
  const payment = await request(`${gateway}/api/applications/${applicationBody.id}`, { headers: auth(token) });
  const reconciled = await request(`${gateway}/api/payments/${payment.payment.id}/reconcile`, { method: "POST", headers: auth(token) });
  assert(reconciled.status === "pending", "status lag must not create another charge");
  const ledger2 = await request(`${paymentSim}/ledger`);
  assert(ledger2.count === ledger1.count && ledger2.amount_paise === ledger1.amount_paise, "ledger unchanged after reconcile");
  const key = `application:${applicationBody.id}:fee`;
  const first = await request(`${paymentSim}/callbacks/dispatch`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idempotencyKey: key }) });
  const second = await request(`${paymentSim}/callbacks/dispatch`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idempotencyKey: key }) });
  await request(`${application}/internal/clock`, { method: "POST", headers: { "content-type": "application/json", "x-internal-token": internal }, body: JSON.stringify({ iso: new Date(Date.now() + 60 * 60 * 1000).toISOString() }) });
  const late = await request(`${paymentSim}/callbacks/dispatch`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idempotencyKey: key }) });
  assert(first.status === "paid" && first.duplicate === false, "first callback pays");
  assert(second.duplicate === true && late.duplicate === true, "duplicate and late callbacks are ignored");
  const ledger3 = await request(`${paymentSim}/ledger`);
  assert(ledger3.count === before.count + 1 && ledger3.amount_paise === before.amount_paise + 50000, "still charged exactly ₹500");
  void id;
}

async function scenario2() {
  const token = await login("admin@parikshahub.local");
  const seats = [
    { id: "hyd-g", district: "Hyderabad", centreId: "HYD", centreName: "Hyderabad", shift: 1, seatNumber: 1, groundFloor: true, scribe: false },
    { id: "hyd-n", district: "Hyderabad", centreId: "HYD", centreName: "Hyderabad", shift: 1, seatNumber: 2, groundFloor: false, scribe: false },
    { id: "rr-s", district: "Rangareddy", centreId: "RR", centreName: "Rangareddy", shift: 1, seatNumber: 1, groundFloor: true, scribe: true },
    { id: "rr-n", district: "Rangareddy", centreId: "RR", centreName: "Rangareddy", shift: 1, seatNumber: 2, groundFloor: false, scribe: false },
    { id: "med-n", district: "Medchal", centreId: "MED", centreName: "Medchal", shift: 1, seatNumber: 1, groundFloor: false, scribe: false },
  ];
  const candidates = [
    { id: "A", appliedAt: "2026-12-01T09:00:00Z", preferences: ["Hyderabad", "Rangareddy"], needsGroundFloor: true, needsScribe: false, name: "A" },
    { id: "B", appliedAt: "2026-12-01T09:01:00Z", preferences: ["Hyderabad", "Rangareddy"], needsGroundFloor: false, needsScribe: false, name: "B" },
    { id: "C", appliedAt: "2026-12-01T09:02:00Z", preferences: ["Hyderabad", "Medchal"], needsGroundFloor: false, needsScribe: false, name: "C" },
    { id: "D", appliedAt: "2026-12-01T09:03:00Z", preferences: ["Rangareddy", "Hyderabad"], needsGroundFloor: false, needsScribe: true, name: "D" },
  ];
  const created = await request(`${gateway}/api/exam/allocation/runs`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ mode: "snapshot", snapshotKey: `scenario-2-${seed}`, candidates, seats }),
  });
  const run = await waitForRun(token, created.runId);
  const again = await request(`${gateway}/api/exam/allocation/runs`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ mode: "snapshot", snapshotKey: `scenario-2-${seed}`, candidates, seats }),
  });
  assert(again.duplicate === true, "same snapshot is not allocated twice");
  const assignments = run.result.assignments as Array<{ candidateId: string; seatId: string }>;
  assert(new Set(assignments.map((item) => item.seatId)).size === assignments.length, "no seat assigned twice");
  assert(new Set(assignments.map((item) => item.candidateId)).size === assignments.length, "no candidate assigned twice");
  assert(run.result.unallocated.length === 0, "feasible candidates are allocated");
  const byId = Object.fromEntries(assignments.map((item) => [item.candidateId, item.seatId]));
  assert(byId.A === "hyd-g" && byId.D === "rr-s", "accessibility seats are preserved");
  assert(run.checksum === run.result.checksum, "checksum stored");
}

async function scenario4() {
  const { token } = await register("card");
  const applicationBody = await request(`${gateway}/api/applications`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ preferences: ["Hyderabad", "Rangareddy", "Medchal"], needsGroundFloor: true, needsScribe: false }),
  });
  await request(`${paymentSim}/faults`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fault: "none" }) });
  await request(`${gateway}/api/applications/${applicationBody.id}/pay`, { method: "POST", headers: auth(token), body: JSON.stringify({ fault: "none" }) });
  for (let i = 0; i < 30; i++) {
    const eligible = await request(`${gateway}/api/exam/eligible/mine`, { headers: auth(token) });
    if (eligible.eligible) break;
    if (i === 29) throw new Error("candidate did not become eligible");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  await fetch(`${admitWorker}/faults/crash-next`, { method: "POST", headers: { "x-internal-token": internal } });
  const admin = await login("admin@parikshahub.local");
  const before = await request(`${gateway}/api/exam/admit-cards/progress`, { headers: auth(admin) });
  const created = await request(`${gateway}/api/exam/allocation/runs`, {
    method: "POST",
    headers: auth(admin),
    body: JSON.stringify({ mode: "eligible", snapshotKey: `scenario-4-${seed}-${Date.now()}` }),
  });
  await waitForRun(admin, created.runId);
  let progress = before;
  let mine = { cards: [] as unknown[] };
  for (let i = 0; i < 40; i++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    progress = await request(`${gateway}/api/exam/admit-cards/progress`, { headers: auth(admin) });
    mine = await request(`${gateway}/api/exam/admit-cards/mine`, { headers: auth(token) });
    if (progress.crashes > before.crashes && mine.cards.length === 1) break;
  }
  assert(progress.crashes > before.crashes, "worker reached the kill checkpoint");
  assert(mine.cards.length === 1, "candidate has exactly one admit card after the worker restart");
}

async function scenario7() {
  const scanner = await login("scanner@parikshahub.local");
  const logicalKey = `sheet-${seed}-${Date.now()}`;
  const payload = Buffer.from(JSON.stringify({ candidateId: logicalKey, shiftId: "shift-1", answers: Array(150).fill("A") }));
  const checksum = sha(payload);
  const first = await request(`${gateway}/api/evaluation/uploads`, {
    method: "POST",
    headers: auth(scanner),
    body: JSON.stringify({ batchId: `${logicalKey}-a`, logicalKey, candidateId: logicalKey, shiftId: "shift-1", dateOfBirth: "1999-01-01", totalParts: 2, checksum }),
  });
  await putPart(scanner, first.sessionId, 1, payload.subarray(0, 10));
  const status = await request(`${gateway}/api/evaluation/uploads/${first.sessionId}`, { headers: auth(scanner) });
  assert(status.missingParts.includes(2), "upload can stop before the last chunk");
  const resumed = await request(`${gateway}/api/evaluation/uploads`, {
    method: "POST",
    headers: auth(scanner),
    body: JSON.stringify({ batchId: `${logicalKey}-a`, logicalKey, candidateId: logicalKey, shiftId: "shift-1", dateOfBirth: "1999-01-01", totalParts: 2, checksum }),
  });
  assert(resumed.duplicateBatch === true, "the same batch resumes");
  assert(resumed.completedParts.includes(1), "completed chunks are retained");
  await putPart(scanner, first.sessionId, 2, payload.subarray(10));
  const accepted = await request(`${gateway}/api/evaluation/uploads/${first.sessionId}/complete`, { method: "POST", headers: auth(scanner) });
  assert(accepted.status === "accepted", "complete file is accepted");
  const duplicate = await uploadWhole(scanner, `${logicalKey}-b`, logicalKey, payload);
  assert(duplicate.status === "duplicate", "same logical sheet and checksum is a duplicate");
  const other = Buffer.from(JSON.stringify({ candidateId: logicalKey, shiftId: "shift-1", answers: Array(150).fill("B") }));
  const conflict = await uploadWhole(scanner, `${logicalKey}-c`, logicalKey, other);
  assert(conflict.status === "conflict", "different content for the same sheet is a conflict");
  const sheets = await request(`${gateway}/api/evaluation/sheets`, { headers: auth(scanner) });
  const matches = (sheets.sheets as Array<{ logical_key: string; status: string }>).filter((sheet) => sheet.logical_key === logicalKey && sheet.status === "accepted");
  assert(matches.length === 1, "one accepted logical sheet");
}

async function scenario10() {
  const first = await register("score-a");
  const second = await register("score-b");
  const expert = await login("expert@parikshahub.local");
  const scanner = await login("scanner@parikshahub.local");
  const admin = await login("admin@parikshahub.local");
  for (const shiftId of ["shift-a", "shift-b"]) {
    const created = await request(`${gateway}/api/evaluation/answer-keys/generate`, { method: "POST", headers: auth(expert), body: JSON.stringify({ shiftId, correct: "A" }) });
    await request(`${gateway}/api/evaluation/answer-keys/${created.id}/finalize`, { method: "POST", headers: auth(expert) });
  }
  const answersA = Array(150).fill("A");
  answersA[0] = "B";
  const answersB = Array(150).fill("A");
  await uploadWhole(scanner, `b-${first.id}`, `${first.id}:shift-a`, Buffer.from(JSON.stringify({ answers: answersA })), first.id, "shift-a");
  await uploadWhole(scanner, `b-${second.id}`, `${second.id}:shift-b`, Buffer.from(JSON.stringify({ answers: answersB })), second.id, "shift-b");
  const keys = await request(`${gateway}/api/evaluation/answer-keys`, { headers: auth(expert) });
  const shiftA = (keys.keys as Array<{ id: string; shift_id: string; version: number }>).find((key) => key.shift_id === "shift-a" && key.version === 1)!;
  const revised = await request(`${gateway}/api/evaluation/answer-keys/${shiftA.id}/revise`, {
    method: "POST",
    headers: auth(expert),
    body: JSON.stringify({ changes: [
      { number: 1, accepted: ["B"] },
      { number: 2, accepted: ["C"] },
      { number: 3, accepted: ["A", "B"] },
      { number: 4, dropped: true, accepted: [] },
    ] }),
  });
  await request(`${gateway}/api/evaluation/answer-keys/${revised.id}/finalize`, { method: "POST", headers: auth(expert) });
  const publishAt = new Date(Date.now() + 60_000).toISOString();
  const published = await request(`${gateway}/api/evaluation/publish`, { method: "POST", headers: auth(admin), body: JSON.stringify({ publishAt, shiftIds: ["shift-a", "shift-b"] }) });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const early = await fetch(`${gateway}/api/results/mine`, { headers: auth(first.token) });
  const earlyBody = await early.json();
  assert(early.ok && earlyBody.results.length === 0, "results stay hidden before the publish minute");
  await request(`${results}/internal/clock`, { method: "POST", headers: { "content-type": "application/json", "x-internal-token": internal }, body: JSON.stringify({ iso: new Date(Date.now() + 120_000).toISOString() }) });
  const visible = await request(`${gateway}/api/results/mine`, { headers: auth(first.token) });
  const expected = expectedNormalized(answersA, answersB);
  const row = (visible.results as Array<{ normalized: number; changedQuestions: number[] }>).at(-1)!;
  assert(Math.abs(row.normalized - expected.first) < 0.001, `normalised mark ${row.normalized} != ${expected.first}`);
  assert(row.changedQuestions.includes(1) && row.changedQuestions.includes(2), "question-level changes are explained");
  void published;
}

function expectedNormalized(answersA: string[], answersB: string[]) {
  const keyA = Array.from({ length: 150 }, (_, index) => {
    if (index === 0) return { accepted: ["B"], dropped: false };
    if (index === 1) return { accepted: ["C"], dropped: false };
    if (index === 2) return { accepted: ["A", "B"], dropped: false };
    if (index === 3) return { accepted: [], dropped: true };
    return { accepted: ["A"], dropped: false };
  });
  const keyB = Array.from({ length: 150 }, () => ({ accepted: ["A"], dropped: false }));
  const rawA = rawMarks(answersA, keyA);
  const rawB = rawMarks(answersB, keyB);
  const shiftA = populationStats([rawA]);
  const shiftB = populationStats([rawB]);
  const overall = populationStats([rawA, rawB]);
  return {
    first: round2(shiftA.std === 0 ? overall.mean : ((rawA - shiftA.mean) / shiftA.std) * overall.std + overall.mean),
    second: round2(shiftB.std === 0 ? overall.mean : ((rawB - shiftB.mean) / shiftB.std) * overall.std + overall.mean),
  };
}

function rawMarks(answers: string[], key: Array<{ accepted: string[]; dropped: boolean }>) {
  let quarter = 0;
  for (let i = 0; i < key.length; i++) {
    if (key[i].dropped) quarter += 4;
    else if (key[i].accepted.includes(answers[i])) quarter += 4;
    else quarter -= 1;
  }
  return quarter / 4;
}

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

async function uploadWhole(token: string, batchId: string, logicalKey: string, payload: Buffer, candidateId = logicalKey, shiftId = "shift-1") {
  const checksum = sha(payload);
  const created = await request(`${gateway}/api/evaluation/uploads`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ batchId, logicalKey, candidateId, shiftId, dateOfBirth: "1999-05-05", totalParts: 1, checksum }),
  });
  const sessionId = created.sessionId || created.session.id;
  await putPart(token, sessionId, 1, payload);
  return request(`${gateway}/api/evaluation/uploads/${sessionId}/complete`, { method: "POST", headers: auth(token) });
}

async function putPart(token: string, sessionId: string, part: number, bytes: Buffer) {
  const response = await fetch(`${gateway}/api/evaluation/uploads/${sessionId}/parts/${part}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream", "x-part-checksum": sha(bytes) },
    body: bytes,
  });
  if (!response.ok) throw new Error(await response.text());
}

function sha(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function waitForRun(token: string, runId: string) {
  for (let i = 0; i < 30; i++) {
    const body = await request(`${gateway}/api/exam/allocation/runs/${runId}`, { headers: auth(token) });
    if (body.run.status === "completed") return body.run;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`allocation ${runId} did not complete`);
}

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

main().catch((error) => {
  console.error(`FAIL ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
