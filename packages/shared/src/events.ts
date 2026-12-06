export type EventEnvelope<T = unknown> = {
  id: string;
  type: string;
  version: number;
  correlationId: string;
  occurredAt: string;
  payload: T;
};

export function envelope<T>(type: string, payload: T, correlationId: string, id: string, occurredAt: string): EventEnvelope<T> {
  return { id, type, version: 1, correlationId, occurredAt, payload };
}
