# Operations

## Local process supervisor

`npm run dev` downloads PostgreSQL into `data/pg`, creates one database per service, and uses a file queue and filesystem object store. This is a development stand-in. The deployment target is Docker Compose with RabbitMQ, Redis and MinIO.

The admit-card worker is restarted by the supervisor after it exits, including after SIGKILL.

## Docker Compose

```bash
docker compose up --build -d
```

| Port | Process |
|---|---|
| 5173 | Web |
| 8080 | API gateway |
| 15672 | RabbitMQ management (`pariksha` / `pariksha`) |
| 9001 | MinIO console (`pariksha` / `pariksha123`) |

PostgreSQL roles are separate: `application`, `examination`, `evaluation`, `results`, `paymentsim`. Management ports are published for a local demo. A public server should keep 5432, 5672, 6379, 9000, 9001 and 15672 off the firewall and set `ALLOW_TEST_CLOCK=false`.

There is no measured production capacity. The matching algorithm and the snapshot message are suitable for the demo cohorts used by the scenario runner, not for 9 lakh candidates or 20 lakh result lookups. Those figures were not executed.

## Recovery

- RabbitMQ or the file broker can be down while the outbox still holds unpublished events.
- A consumer crash before acknowledge leaves the message for another worker.
- An admit-card crash after upload uses the same object key and card version on the next attempt.
- Result reads do not require the evaluation service or scoring worker to be running after the snapshot has been stored.

## Notifications

SMS is limited to 100 messages per second in the simulator. Covering 9 lakh candidates in 30 minutes needs about 500 per second, so SMS cannot be the only channel. No production SMS vendor is configured.
