import { createHash } from "crypto";

export type CandidateInput = {
  id: string;
  appliedAt: string;
  preferences: string[];
  needsGroundFloor: boolean;
  needsScribe: boolean;
};

export type SeatInput = {
  id: string;
  district: string;
  centreId: string;
  shift: number;
  seatNumber: number;
  groundFloor: boolean;
  scribe: boolean;
};

export type Assignment = { candidateId: string; seatId: string };

export type AllocationResult = {
  assignments: Assignment[];
  unallocated: string[];
  checksum: string;
};

function compareCandidates(a: CandidateInput, b: CandidateInput): number {
  if (a.appliedAt !== b.appliedAt) return a.appliedAt.localeCompare(b.appliedAt);
  return a.id.localeCompare(b.id);
}

function compareSeats(a: SeatInput, b: SeatInput): number {
  if (a.centreId !== b.centreId) return a.centreId.localeCompare(b.centreId);
  if (a.shift !== b.shift) return a.shift - b.shift;
  if (a.seatNumber !== b.seatNumber) return a.seatNumber - b.seatNumber;
  return a.id.localeCompare(b.id);
}

function acceptableSeats(candidate: CandidateInput, seats: SeatInput[]): SeatInput[] {
  return seats
    .filter((seat) => {
      if (!candidate.preferences.includes(seat.district)) return false;
      if (candidate.needsGroundFloor && !seat.groundFloor) return false;
      if (candidate.needsScribe && !seat.scribe) return false;
      return true;
    })
    .sort((a, b) => {
      const pref = candidate.preferences.indexOf(a.district) - candidate.preferences.indexOf(b.district);
      if (pref !== 0) return pref;
      return compareSeats(a, b);
    });
}

export function assignmentChecksum(assignments: Assignment[]): string {
  const lines = [...assignments]
    .sort((a, b) => a.candidateId.localeCompare(b.candidateId))
    .map((assignment) => `${assignment.candidateId}:${assignment.seatId}`);
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

/**
 * Deterministic bipartite matching (Kuhn's algorithm).
 *
 * Policy, in order:
 * 1. Accessibility-constrained candidates are matched before general candidates,
 *    so ordinary demand cannot exhaust the only suitable seats.
 * 2. Inside each group, earlier application time wins, then candidate id.
 * 3. Each candidate tries district preferences in rank order, then centre, shift and seat number.
 * 4. An earlier candidate is moved only along an augmenting path, so a feasible matching is not
 *    rejected just because a greedy first-choice assignment stranded someone else.
 *
 * Trade-off versus pure application-time greedy: a later accessibility candidate can be seated
 * before an earlier general candidate. Trade-off versus "everyone's first preference first":
 * we do not run a global preference-rank pass. Maximum cardinality is preferred over letting
 * an early candidate keep a seat that leaves a feasible candidate unallocated.
 */
export function allocate(candidates: CandidateInput[], seats: SeatInput[]): AllocationResult {
  const constrained = candidates.filter((c) => c.needsGroundFloor || c.needsScribe).sort(compareCandidates);
  const general = candidates.filter((c) => !c.needsGroundFloor && !c.needsScribe).sort(compareCandidates);
  const priority = [...constrained, ...general];

  const edges = new Map<string, string[]>();
  for (const candidate of priority) {
    edges.set(
      candidate.id,
      acceptableSeats(candidate, seats).map((seat) => seat.id),
    );
  }

  const seatOwner = new Map<string, string>();
  const candidateSeat = new Map<string, string>();

  function tryAssign(candidateId: string, seen: Set<string>): boolean {
    for (const seatId of edges.get(candidateId) || []) {
      if (seen.has(seatId)) continue;
      seen.add(seatId);
      const owner = seatOwner.get(seatId);
      if (!owner || tryAssign(owner, seen)) {
        seatOwner.set(seatId, candidateId);
        candidateSeat.set(candidateId, seatId);
        return true;
      }
    }
    return false;
  }

  for (const candidate of priority) {
    tryAssign(candidate.id, new Set());
  }

  const assignments = [...candidateSeat.entries()].map(([candidateId, seatId]) => ({ candidateId, seatId }));
  const unallocated = priority.filter((candidate) => !candidateSeat.has(candidate.id)).map((candidate) => candidate.id);
  return { assignments, unallocated, checksum: assignmentChecksum(assignments) };
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSyntheticExam(seed: number, options?: { candidates?: number; seatsPerCentreShift?: number }) {
  const random = mulberry32(seed);
  const districts = Array.from({ length: 30 }, (_, i) => `D${String(i + 1).padStart(2, "0")}`);
  const centres = Array.from({ length: 450 }, (_, i) => ({
    id: `C${String(i + 1).padStart(3, "0")}`,
    district: districts[i % districts.length],
  }));
  const seatsPer = options?.seatsPerCentreShift ?? 2;
  const seats: SeatInput[] = [];
  for (const centre of centres) {
    for (const shift of [1, 2, 3]) {
      for (let n = 1; n <= seatsPer; n++) {
        seats.push({
          id: `${centre.id}-S${shift}-${n}`,
          district: centre.district,
          centreId: centre.id,
          shift,
          seatNumber: n,
          groundFloor: n % 2 === 1,
          scribe: n % 4 === 1,
        });
      }
    }
  }
  const count = options?.candidates ?? 100;
  const candidates: CandidateInput[] = [];
  for (let i = 0; i < count; i++) {
    const first = districts[Math.floor(random() * districts.length)];
    let second = districts[Math.floor(random() * districts.length)];
    let third = districts[Math.floor(random() * districts.length)];
    if (second === first) second = districts[(districts.indexOf(first) + 1) % districts.length];
    if (third === first || third === second) third = districts[(districts.indexOf(first) + 2) % districts.length];
    const roll = random();
    candidates.push({
      id: `cand-${String(i + 1).padStart(6, "0")}`,
      appliedAt: new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString(),
      preferences: [first, second, third],
      needsGroundFloor: roll < 0.08,
      needsScribe: roll < 0.03,
    });
  }
  return { districts, centres, seats, candidates };
}
