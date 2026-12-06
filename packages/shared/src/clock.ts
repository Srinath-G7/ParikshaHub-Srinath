export type Clock = { now(): Date };

export function systemClock(): Clock {
  return { now: () => new Date() };
}

export function createOffsetClock(base: Clock = systemClock()): {
  clock: Clock;
  setOffsetMs: (offsetMs: number) => void;
  getOffsetMs: () => number;
} {
  let offsetMs = 0;
  return {
    clock: { now: () => new Date(base.now().getTime() + offsetMs) },
    setOffsetMs: (value) => {
      offsetMs = value;
    },
    getOffsetMs: () => offsetMs,
  };
}
