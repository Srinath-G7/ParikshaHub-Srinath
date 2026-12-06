export const QUARTER = {
  CORRECT: 4,
  WRONG: -1,
  BLANK: 0,
  DROPPED: 4,
} as const;

export type QuestionKey = {
  accepted: string[];
  dropped: boolean;
};

export type ScoreQuestionResult = { points: number; wrong: boolean };

/** Integer quarter-points. One mark is 4 quarter-points. */
export function scoreQuestion(answer: string | null, question: QuestionKey): ScoreQuestionResult {
  if (question.dropped) return { points: QUARTER.DROPPED, wrong: false };
  if (answer == null || answer.trim() === "") return { points: QUARTER.BLANK, wrong: false };
  if (question.accepted.includes(answer)) return { points: QUARTER.CORRECT, wrong: false };
  return { points: QUARTER.WRONG, wrong: true };
}

/** Marks as a number of whole marks, matching the assessment examples (+1 / -0.25). */
export function calculateScore(
  answer: string | null,
  question: { acceptedAnswers: string[]; dropped: boolean },
): number {
  return scoreQuestion(answer, { accepted: question.acceptedAnswers, dropped: question.dropped }).points / 4;
}

export function scoreSheet(answers: Array<string | null>, key: QuestionKey[]): {
  quarterPoints: number;
  wrongCount: number;
  rawMarks: number;
} {
  if (answers.length !== key.length) {
    throw new Error(`answer length ${answers.length} does not match key length ${key.length}`);
  }
  let quarterPoints = 0;
  let wrongCount = 0;
  for (let i = 0; i < key.length; i++) {
    const result = scoreQuestion(answers[i] ?? null, key[i]);
    quarterPoints += result.points;
    if (result.wrong) wrongCount += 1;
  }
  return { quarterPoints, wrongCount, rawMarks: quarterPoints / 4 };
}

/**
 * Population standard deviation (divide by N, not N-1).
 * Each shift is the full set of scored candidates, not a sample.
 */
export function populationStats(values: number[]): { mean: number; std: number } {
  if (values.length === 0) throw new Error("cannot compute statistics for an empty population");
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return { mean, std: Math.sqrt(variance) };
}

/** Half-up rounding to 2 decimal places for non-negative marks. */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * N = (R - shiftMean) / shiftStd * overallStd + overallMean.
 * Zero shift variance: every candidate is at the shift mean, which maps to the overall mean.
 * A zero overall standard deviation collapses every normalised mark to the overall mean.
 */
export function normalizeMark(
  raw: number,
  shiftMean: number,
  shiftStd: number,
  overallMean: number,
  overallStd: number,
): number {
  if (shiftStd === 0 || overallStd === 0) return round2(overallMean);
  return round2(((raw - shiftMean) / shiftStd) * overallStd + overallMean);
}

export type RankInput = {
  candidateId: string;
  normalized: number;
  wrongCount: number;
  dateOfBirth: string;
};

/**
 * Unique ranks. Higher normalised marks win.
 * Ties break by fewer wrong answers, then earlier date of birth, then candidate id.
 * Candidate id makes every rank unique.
 */
export function rankCandidates(rows: RankInput[]): Array<RankInput & { rank: number }> {
  const ordered = [...rows].sort((a, b) => {
    if (a.normalized !== b.normalized) return b.normalized - a.normalized;
    if (a.wrongCount !== b.wrongCount) return a.wrongCount - b.wrongCount;
    if (a.dateOfBirth !== b.dateOfBirth) return a.dateOfBirth.localeCompare(b.dateOfBirth);
    return a.candidateId.localeCompare(b.candidateId);
  });
  return ordered.map((row, index) => ({ ...row, rank: index + 1 }));
}

export function questionDiff(
  previous: QuestionKey[],
  next: QuestionKey[],
  answers: Array<string | null>,
): number[] {
  const changed: number[] = [];
  for (let i = 0; i < next.length; i++) {
    const before = scoreQuestion(answers[i] ?? null, previous[i]).points;
    const after = scoreQuestion(answers[i] ?? null, next[i]).points;
    if (before !== after) changed.push(i + 1);
  }
  return changed;
}
