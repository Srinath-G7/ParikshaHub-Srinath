import { createHash } from "crypto";

export function sha256(bytes: Buffer | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function missingParts(totalParts: number, completed: number[]): number[] {
  const have = new Set(completed);
  const missing: number[] = [];
  for (let part = 1; part <= totalParts; part++) {
    if (!have.has(part)) missing.push(part);
  }
  return missing;
}

export type DuplicateClass = "new" | "duplicate" | "conflict";

export function classifySheet(existingChecksum: string | undefined, incomingChecksum: string): DuplicateClass {
  if (!existingChecksum) return "new";
  if (existingChecksum === incomingChecksum) return "duplicate";
  return "conflict";
}
