# ParikshaHub

Examination platform for the Algohire take-home assessment. Candidates apply and pay, the board allocates seats, workers generate admit cards, scanning hubs upload answer sheets, and results are published as an immutable revision.

The services keep separate databases. PostgreSQL is the source of business state. RabbitMQ carries events and jobs. Redis caches published result reads. MinIO stores PDFs and sheet files. Docker Compose starts the whole set.

## Demo accounts

Password for every account: `demo123`

| Email | Role |
|---|---|
| candidate@parikshahub.local | Candidate |
| admin@parikshahub.local | Board admin |
| finance@parikshahub.local | Finance |
| scanner@parikshahub.local | Scanning operator |
| expert@parikshahub.local | Subject expert |
| reviewer@parikshahub.local | Reviewer |
| department@parikshahub.local | Department |

## Run with Docker

```bash
docker compose up --build -d
```

- Web: http://localhost:5173
- API: http://localhost:8080
- RabbitMQ: http://localhost:15672 (`pariksha` / `pariksha`)
- MinIO: http://localhost:9001 (`pariksha` / `pariksha123`)

```bash
docker compose --profile tools run --rm tools test
```

## Run without Docker

Node.js 22 is required. The supervisor downloads an embedded PostgreSQL, uses a file queue instead of RabbitMQ, and stores objects on disk. Use this for local development. The assessment setup is Docker Compose.

```bash
npm install
npm test
npm run dev
```

Then open http://localhost:5173.

Scenarios, against a running stack:

```bash
npm run scenario -- --id 1 --seed 42
npm run scenario -- --id 2 --seed 42
npm run scenario -- --id 4 --seed 42
npm run scenario -- --id 7 --seed 42
npm run scenario -- --id 10 --seed 42
```

## Documents

- [docs/solution.md](docs/solution.md) — decisions, conflicts and scenario status
- [docs/events.md](docs/events.md) — event catalogue
- [docs/openapi.yaml](docs/openapi.yaml) — HTTP API
- [docs/operations.md](docs/operations.md) — deployment and limits
- [docs/testing.md](docs/testing.md) — how tests run
- [SUBMISSION.md](SUBMISSION.md) — walkthrough notes

AI tools were used to draft this repository. The behaviour described above is what the code does. Scenarios that are not listed as implemented are not implemented. Load-test figures and a public deployment URL are not claimed because those runs were not completed in this workspace.
