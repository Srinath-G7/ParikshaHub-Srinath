# Events

Envelope:

```json
{
  "id": "application.eligible:APPLICATION_ID",
  "type": "application.eligible",
  "version": 1,
  "correlationId": "APPLICATION_ID",
  "occurredAt": "2026-12-06T12:00:00.000Z",
  "payload": {}
}
```

Broker: RabbitMQ topic exchange `pariksha.events`. Messages are persistent and publisher confirms are enabled. The local dev broker is `RABBIT_URL=file:./data/broker`. It is a durable directory queue used when RabbitMQ is not running. Docker Compose sets the AMQP URL.

| Event | Queue | Producer | Consumer |
|---|---|---|---|
| application.eligible | q.examination.eligible | application outbox | examination |
| allocation.requested | q.allocation.jobs | examination outbox | allocation worker |
| seat.allocated | q.admitcard.jobs | examination outbox | admit-card worker |
| admitcard.urgent | q.admitcard.urgent | reserved | admit-card worker |
| sheet.accepted | q.evaluation.sheets | evaluation outbox | scoring worker |
| scoring.requested | q.scoring.jobs | evaluation outbox | scoring worker |
| result.snapshot.ready | q.results.snapshots | evaluation outbox | results |
| result.published | q.notification.jobs | results outbox | notification worker |

Failed deliveries are retried up to 5 times with exponential backoff, then copied to `pariksha.dlq` (RabbitMQ) or `{queue}.dlq` (file broker). Consumers acknowledge only after the handler finishes. Inbox uniqueness makes a replay a no-op.

Payment callbacks are not broker events. They are HMAC-SHA256 signed HTTP requests. The signature covers the raw JSON body and the header `x-signature`.
