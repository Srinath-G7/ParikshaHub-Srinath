import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { allocate, assignmentChecksum, type CandidateInput, type SeatInput } from "./allocation";
import { applySuccessfulPayment, paymentIdempotencyKey, recordCharge, type PaymentRecord } from "./payment";
import { calculateScore, normalizeMark, populationStats, questionDiff, rankCandidates, scoreQuestion, scoreSheet } from "./scoring";
import { classifySheet, missingParts } from "./uploads";

const question = (accepted: string[], dropped = false) => ({ accepted, dropped });

describe("scoring", () => {
  it("awards one mark for a correct answer", () => {
    expect(calculateScore("A", { acceptedAnswers: ["A"], dropped: false })).toBe(1);
  });

  it("deducts 0.25 for a wrong answer", () => {
    expect(calculateScore("B", { acceptedAnswers: ["A"], dropped: false })).toBe(-0.25);
  });

  it("accepts any listed correct option", () => {
    expect(calculateScore("B", { acceptedAnswers: ["A", "B"], dropped: false })).toBe(1);
  });

  it("awards one mark for a dropped question", () => {
    expect(calculateScore(null, { acceptedAnswers: [], dropped: true })).toBe(1);
  });

  it("uses integer quarter-points for a full sheet", () => {
    const key = [question(["A"]), question(["B"]), question(["C"], true), question(["D"])];
    const scored = scoreSheet(["A", "A", null, ""], key);
    expect(scored.quarterPoints).toBe(4 + -1 + 4 + 0);
    expect(scored.wrongCount).toBe(1);
    expect(scored.rawMarks).toBe(7 / 4);
  });

  it("normalises with the published formula and rounds to two decimals", () => {
    expect(normalizeMark(110, 90, 10, 85, 12)).toBe(109);
  });

  it("maps a zero-variance shift to the overall mean", () => {
    expect(normalizeMark(40, 40, 0, 85, 12)).toBe(85);
  });

  it("uses the population standard deviation", () => {
    const stats = populationStats([1, 2, 3]);
    expect(stats.mean).toBe(2);
    expect(stats.std).toBeCloseTo(Math.sqrt(2 / 3));
  });

  it("ranks by normalised marks, fewer wrong answers, earlier birth date, then id", () => {
    const ranked = rankCandidates([
      { candidateId: "b", normalized: 10, wrongCount: 1, dateOfBirth: "2000-01-01" },
      { candidateId: "a", normalized: 10, wrongCount: 1, dateOfBirth: "1999-01-01" },
      { candidateId: "c", normalized: 11, wrongCount: 4, dateOfBirth: "2001-01-01" },
    ]);
    expect(ranked.map((row) => row.candidateId)).toEqual(["c", "a", "b"]);
    expect(ranked.map((row) => row.rank)).toEqual([1, 2, 3]);
  });

  it("lists questions whose contribution changed between keys", () => {
    const previous = [question(["A"]), question(["C"]), question(["D"]), question(["B"])];
    const next = [question(["B"]), question(["A"]), question(["B", "D"]), question([], true)];
    expect(questionDiff(previous, next, ["A", "C", "D", "B"])).toEqual([1, 2]);
  });
});

describe("payments", () => {
  it("charges an idempotency key once and ignores duplicate callbacks", () => {
    const key = paymentIdempotencyKey("app-1");
    const first = recordCharge(undefined, { id: "ch-1", idempotencyKey: key, amountPaise: 50000, currency: "INR" });
    const second = recordCharge(first.charge, { id: "ch-2", idempotencyKey: key, amountPaise: 50000, currency: "INR" });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.charge.id).toBe("ch-1");

    let payment: PaymentRecord = {
      status: "pending",
      amountPaise: 50000,
      currency: "INR",
      idempotencyKey: key,
      eligibleEmitted: false,
    };
    const confirmation = {
      status: "succeeded" as const,
      amountPaise: 50000,
      currency: "INR",
      idempotencyKey: key,
      chargeId: first.charge.id,
    };
    const paid = applySuccessfulPayment(payment, confirmation);
    const duplicate = applySuccessfulPayment(paid.payment, confirmation);
    const late = applySuccessfulPayment(duplicate.payment, confirmation);
    expect(paid.emitEligible).toBe(true);
    expect(duplicate.emitEligible).toBe(false);
    expect(late.emitEligible).toBe(false);
    expect(late.payment.status).toBe("paid");
  });

  it("rejects a callback whose amount does not match the application fee", () => {
    const payment: PaymentRecord = {
      status: "pending",
      amountPaise: 50000,
      currency: "INR",
      idempotencyKey: "application:app:fee",
      eligibleEmitted: false,
    };
    expect(() =>
      applySuccessfulPayment(payment, {
        status: "succeeded",
        amountPaise: 100,
        currency: "INR",
        idempotencyKey: payment.idempotencyKey,
        chargeId: "x",
      }),
    ).toThrow(/amount/);
  });
});

describe("uploads", () => {
  it("reports missing chunks and classifies duplicate content", () => {
    expect(missingParts(4, [1, 3])).toEqual([2, 4]);
    expect(classifySheet(undefined, "abc")).toBe("new");
    expect(classifySheet("abc", "abc")).toBe("duplicate");
    expect(classifySheet("abc", "def")).toBe("conflict");
  });
});

function fits(candidate: CandidateInput, seat: SeatInput) {
  if (!candidate.preferences.includes(seat.district)) return false;
  if (candidate.needsGroundFloor && !seat.groundFloor) return false;
  if (candidate.needsScribe && !seat.scribe) return false;
  return true;
}

function maximumMatching(candidates: CandidateInput[], seats: SeatInput[]) {
  const edges = candidates.map((candidate) => seats.filter((seat) => fits(candidate, seat)));
  let best = 0;
  const used = new Set<string>();
  function walk(index: number) {
    if (index === candidates.length) {
      best = Math.max(best, used.size);
      return;
    }
    walk(index + 1);
    for (const seat of edges[index]) {
      if (used.has(seat.id)) continue;
      used.add(seat.id);
      walk(index + 1);
      used.delete(seat.id);
    }
  }
  walk(0);
  return best;
}

describe("allocation", () => {
  const seats: SeatInput[] = [
    { id: "hyd-g", district: "Hyderabad", centreId: "HYD", shift: 1, seatNumber: 1, groundFloor: true, scribe: false },
    { id: "hyd-n", district: "Hyderabad", centreId: "HYD", shift: 1, seatNumber: 2, groundFloor: false, scribe: false },
    { id: "rr-s", district: "Rangareddy", centreId: "RR", shift: 1, seatNumber: 1, groundFloor: true, scribe: true },
    { id: "rr-n", district: "Rangareddy", centreId: "RR", shift: 1, seatNumber: 2, groundFloor: false, scribe: false },
    { id: "med-n", district: "Medchal", centreId: "MED", shift: 1, seatNumber: 1, groundFloor: false, scribe: false },
  ];

  it("is deterministic and keeps accessibility seats for constrained candidates", () => {
    const candidates: CandidateInput[] = [
      { id: "A", appliedAt: "2026-12-01T09:00:00Z", preferences: ["Hyderabad", "Rangareddy"], needsGroundFloor: true, needsScribe: false },
      { id: "B", appliedAt: "2026-12-01T09:01:00Z", preferences: ["Hyderabad", "Rangareddy"], needsGroundFloor: false, needsScribe: false },
      { id: "C", appliedAt: "2026-12-01T09:02:00Z", preferences: ["Hyderabad", "Medchal"], needsGroundFloor: false, needsScribe: false },
      { id: "D", appliedAt: "2026-12-01T09:03:00Z", preferences: ["Rangareddy", "Hyderabad"], needsGroundFloor: false, needsScribe: true },
    ];
    const first = allocate(candidates, seats);
    const second = allocate(candidates, seats);
    expect(second.checksum).toBe(first.checksum);
    expect(first.unallocated).toEqual([]);
    const byCandidate = Object.fromEntries(first.assignments.map((item) => [item.candidateId, item.seatId]));
    expect(byCandidate.A).toBe("hyd-g");
    expect(byCandidate.D).toBe("rr-s");
    expect(new Set(first.assignments.map((item) => item.seatId)).size).toBe(4);
  });

  it("moves an earlier candidate when that is required for a feasible assignment", () => {
    const crowded: CandidateInput[] = [
      { id: "early", appliedAt: "2026-12-01T09:00:00Z", preferences: ["Hyderabad", "Rangareddy"], needsGroundFloor: false, needsScribe: false },
      { id: "later", appliedAt: "2026-12-01T09:05:00Z", preferences: ["Hyderabad"], needsGroundFloor: false, needsScribe: false },
    ];
    const twoSeats = seats.filter((seat) => ["hyd-n", "rr-n"].includes(seat.id));
    const result = allocate(crowded, twoSeats);
    expect(result.unallocated).toEqual([]);
    expect(result.assignments).toHaveLength(2);
  });

  it("leaves candidates unallocated instead of double-booking when capacity is insufficient", () => {
    const candidates: CandidateInput[] = [
      { id: "s1", appliedAt: "2026-12-01T09:00:00Z", preferences: ["Hyderabad"], needsGroundFloor: false, needsScribe: true },
      { id: "s2", appliedAt: "2026-12-01T09:01:00Z", preferences: ["Hyderabad"], needsGroundFloor: false, needsScribe: true },
    ];
    const result = allocate(candidates, seats);
    expect(result.assignments).toEqual([]);
    expect(result.unallocated).toEqual(["s1", "s2"]);
  });

  it("matches brute-force maximum cardinality on small random instances", () => {
    const districts = ["Hyderabad", "Rangareddy"];
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 99999 }),
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 4 }),
        (seed, candidateCount, seatCount) => {
          const random = mulberry(seed);
          const candidates: CandidateInput[] = Array.from({ length: candidateCount }, (_, index) => ({
            id: `c${index}`,
            appliedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
            preferences: [districts[Math.floor(random() * 2)], districts[Math.floor(random() * 2)]],
            needsGroundFloor: random() < 0.3,
            needsScribe: random() < 0.2,
          }));
          const generated: SeatInput[] = Array.from({ length: seatCount }, (_, index) => ({
            id: `s${index}`,
            district: districts[index % 2],
            centreId: "C",
            shift: 1,
            seatNumber: index + 1,
            groundFloor: random() < 0.5,
            scribe: random() < 0.5,
          }));
          const result = allocate(candidates, generated);
          const seatIds = result.assignments.map((item) => item.seatId);
          expect(new Set(seatIds).size).toBe(seatIds.length);
          expect(new Set(result.assignments.map((item) => item.candidateId)).size).toBe(result.assignments.length);
          for (const assignment of result.assignments) {
            const candidate = candidates.find((item) => item.id === assignment.candidateId)!;
            const seat = generated.find((item) => item.id === assignment.seatId)!;
            expect(fits(candidate, seat)).toBe(true);
          }
          expect(result.assignments.length).toBe(maximumMatching(candidates, generated));
          expect(result.checksum).toBe(assignmentChecksum(result.assignments));
          expect(allocate(candidates, generated).checksum).toBe(result.checksum);
        },
      ),
      { numRuns: 25 },
    );
  });
});

function mulberry(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
