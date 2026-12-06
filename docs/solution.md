# Solution

ParikshaHub is a small examination platform split by data ownership. The application service owns candidates and payments. The examination service owns centres, allocations and admit cards. The evaluation service owns uploads, answer keys and scores. The results service owns the published read model. Workers and simulators are separate processes. No service queries another service's tables.

## Consistency

Payments use one idempotency key per application, `application:{applicationId}:fee`. The payment simulator keeps its own charge ledger and will not insert a second charge for that key. If the HTTP response times out, the application leaves the payment pending and reconciles the original charge. It does not start another one. An authenticated callback and a later duplicate use the same state transition. `application.eligible` is written to the outbox in the same transaction as the paid status, with a stable event id, so it is published once.

Each service stores outgoing events in an outbox and records consumed event ids in an inbox. The relay publishes only after the business transaction commits. Consumers apply the business change and the inbox row in one transaction. RabbitMQ messages are persistent. Failures are retried with backoff and then dead-lettered. The local `npm run dev` path uses a file-backed queue with the same acknowledge-after-success behaviour so a killed worker process can be restarted without RabbitMQ. Docker Compose uses RabbitMQ.

## Allocation

Seat assignment is a deterministic bipartite matching. Accessibility-constrained candidates are matched before general candidates, ordered by application time and then candidate id. Inside a candidate, district preferences are tried in rank order, then centre, shift and seat number. An earlier candidate is moved only when an augmenting path keeps the matching feasible. This is not a global "everyone's first preference first" pass, and it is not a pure greedy time order. Pure greedy time order can leave a feasible candidate unallocated. The matching avoids that on the tested inputs. It is too expensive to materialise every acceptable seat for 9 lakh candidates, and that run was not executed.

Database uniqueness on `(candidate, seat)` and a transaction advisory lock back the eligible-candidate run. A repeated snapshot key returns the original result.

## Admit cards

The admit-card worker writes the PDF to object storage before it commits the card row. The object key and card version are stable, so a redelivered job overwrites the same object and the unique `(candidate, version)` constraint prevents a second logical card. The fault endpoint commits a crash record and then sends SIGKILL before the card insert. Compose restarts that container. The dev supervisor restarts the process and the file queue redelivers the job.

## Uploads and scoring

Sheet uploads are chunked. A batch id reopens the same session and reports chunks already stored. Completion checks the full-file checksum. The same logical sheet and checksum is a duplicate and does not create another scoring event. Different content is a conflict and blocks an unscoped publication.

Answer keys are append-only versions of exactly 150 questions. Raw marks use integer quarter-points: correct +4, wrong -1, blank 0, dropped +4, then divide by 4. Normalisation uses the population standard deviation because each shift's scored candidates are the whole population, not a sample. A zero shift standard deviation maps the candidate to the overall mean. Absent candidates are omitted. Unresolved conflicts block an unscoped publication. Ranks are unique: higher normalised marks, then fewer wrong answers, then earlier date of birth, then candidate id.

Normalised marks are rounded half-up to two decimal places.

## Results

The results service copies an immutable snapshot from object storage into its own database. Lookups read that snapshot. They do not call the scoring service. Rows and cache entries are returned only when the server clock is at or after `publish_at`.

## Notification conflict

Nine lakh messages in 30 minutes requires about 500 messages per second. The SMS simulator rejects traffic above 100 messages per second. SMS alone would take 150 minutes, before retries. The notification worker falls back to WhatsApp when SMS returns 429. That demonstrates the channel split. It has not been run at 9 lakh messages, and exactly-once delivery to a real provider is not claimed.

## Scenario status

| Scenario | Status |
|---|---|
| 1 Payment timeout and duplicate callbacks | Implemented, covered by the scenario runner |
| 2 Deterministic allocation | Implemented, covered by unit tests and the scenario runner |
| 4 Admit-card worker crash | Implemented. The worker is SIGKILLed after upload. Recovery depends on the process being restarted |
| 7 Resumable and duplicate uploads | Implemented, covered by the scenario runner |
| 10 Revised key, normalisation, publication time | Implemented, covered by the scenario runner |
| 3, 5, 6, 8, 9, 11–18 | Not implemented |

No load-test numbers are claimed. `load-tests/results.js` is a k6 script, and it was not executed against a full result population.
