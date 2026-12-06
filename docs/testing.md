# Testing

Unit tests do not need Docker:

```bash
npm test
```

They cover quarter-point scoring, population normalisation, ranking, payment idempotency, chunk classification, allocation determinism, accessibility, and maximum cardinality on small random cases.

With the stack running:

```bash
npm run scenario -- --id 1 --seed 42
npm run scenario -- --id 2 --seed 42
npm run scenario -- --id 4 --seed 42
npm run scenario -- --id 7 --seed 42
npm run scenario -- --id 10 --seed 42
```

Scenario 4 arms `POST /faults/crash-next` on the admit-card worker. The worker writes the PDF, records the crash, and is killed with SIGKILL before the card row is inserted. The dev supervisor or Compose restart policy starts it again. The queue redelivers the job.

Inside Compose, unit tests can be run with:

```bash
docker compose --profile tools run --rm tools test
```

The k6 script is `load-tests/results.js`. It was not executed, so there is no requests-per-second or percentile result to report.

Scenarios 3, 5, 6, 8, 9 and 11 through 18 are not implemented. The runner exits non-zero for those ids.
