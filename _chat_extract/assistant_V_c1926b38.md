# ParikshaHub — Complete beginner-friendly implementation guide

I'll walk you through everything, from creating an empty project on your MacBook to submitting the assessment, including terminal commands, Cursor prompts, infrastructure setup, testing, GitHub, deployment and recording the walkthrough.

Since you already have experience with React and TypeScript, I'll explain the distributed backend, Docker, RabbitMQ and worker architecture from a beginner's perspective.

**We will use Cursor Agent to implement the code, but you will control the architecture, validate each phase and understand how everything works.**

Do not ask Cursor to build the entire application in one go. Implement it in smaller phases so that errors do not accumulate.

## Phase 1 — Development environment

 Step 1 of 15 

### 1.1 Install the required software

Open your MacBook terminal and check whether you have the following installed.

```bash
node -v
npm -v
git --version
docker --version
docker compose version
brew --version
```

You need:

| Software | Purpose |
|---|---|
| Node.js 22 LTS | Running backend and frontend |
| npm | Managing dependencies |
| Git | Version control |
| Docker Desktop | Running services and databases |
| Docker Compose | Managing all containers together |
| Cursor | AI-assisted implementation |
| GitHub account | Hosting source code |

If you are missing Node.js or Git:

```bash
brew install node@22
brew install git
```

Install Docker Desktop if required:

```bash
brew install --cask docker
```

Install Cursor if required:

```bash
brew install --cask cursor
```

Open Docker Desktop:

```bash
open -a Docker
```

Once Docker Desktop is running, verify it:

```bash
docker run --rm hello-world
```

You should see `Hello from Docker!`.

You do not need to manually install PostgreSQL, Redis, RabbitMQ or MinIO on your Mac. Docker will handle all of them.

## Phase 2 — Create the project

 Step 2 of 15 

### 2.1 Download the assessment documentation pack

Download the `ParikshaHub_Assessment_Pack.zip` attachment from my previous response.

Assuming it is saved in your Downloads folder, run:

```bash
mkdir -p ~/Developer/parikshahub
cd ~/Developer/parikshahub

unzip ~/Downloads/ParikshaHub_Assessment_Pack.zip
```

Check the extracted structure:

```bash
ls -la
find . -maxdepth 3 -type f
```

Your project should have the following documents at its root. If the archive extracted into a nested directory, open that directory instead.

 
 **parikshahub/** 
 README.md 
 IMPLEMENTATION_PROMPT.md 
 SUBMISSION.md 
 docs/ 
 {#each ["solution.md","openapi.yaml","events.md","operations.md","testing.md"] as f}
 {f} 
 {/each}
 

### 2.2 Initialize Git

From the directory containing `README.md`:

```bash
git init
git branch -M main
```

Create your `.gitignore` file:

```bash
cat > .gitignore <<'EOF'
node_modules/
dist/
coverage/
.env
.env.*
!.env.example
.DS_Store
*.log
artifacts/
EOF
```

Commit your initial documentation:

```bash
git add .
git commit -m "docs: define assessment requirements and architecture"
```

### 2.3 Open the project in Cursor

```bash
cursor .
```

If the command is unavailable, open Cursor manually and select **File → Open Folder → parikshahub**.

Open the Agent panel using `Cmd + I` and select Agent mode.

You will use the prompts in the following phases sequentially.

## Phase 3 — Create the application skeleton

 Step 3 of 15 

### 3.1 Understand the folder structure

Unlike a normal React application with one backend, this project has multiple independently running backend services.

Ask Cursor to create the following structure:

 
 **parikshahub/** 
 apps/ 
 {#each ["web","gateway"] as f}
 {f}/ 
 {/each}
 services/ 
 {#each ["application","examination","evaluation","results"] as f}
 {f}/ 
 {/each}
 workers/ 
 {#each ["allocation","admit-card","scoring","notification"] as f}
 {f}/ 
 {/each}
 packages/ 
 {#each ["shared","events","database"] as f}
 {f}/ 
 {/each}
 {#each ["simulators","tests","scenarios","load-tests","infrastructure","docs"] as f}
 {f}/ 
 {/each}
 {#each ["docker-compose.yml","package.json","tsconfig.json",".env.example",".gitignore","README.md"] as f}
 {f} 
 {/each}
 

### 3.2 Understand what each service does

| Service | Responsibility |
|---|---|
| Gateway | Receives frontend API requests, authentication and routing |
| Application | Candidate registration, applications and payments |
| Examination | Centres, seats, allocations and admit cards |
| Evaluation | Answer sheets, answer keys, objections and scoring |
| Results | Published results, ranks and result history |
| Workers | Execute slow tasks in the background |
| Simulators | Behave like external payment, SMS and other vendors |

### 3.3 Cursor Prompt 1 — Project initialization

 Read README.md, IMPLEMENTATION_PROMPT.md and all documents inside docs/.

Initialize ParikshaHub as an npm workspaces TypeScript monorepo.

Create:

- apps/web using React, Vite and TypeScript
- apps/gateway using Express and TypeScript
- services/application
- services/examination
- services/evaluation
- services/results
- workers/allocation
- workers/admit-card
- workers/scoring
- packages/shared
- packages/events
- simulators
- tests
- scenarios
- load-tests
- infrastructure

Configure TypeScript, ESLint, Prettier, Vitest and npm workspace scripts.

Every backend service must have its own Express entry point, configuration validation, structured logging and a /health endpoint.

Keep the implementation simple and beginner-friendly. Do not implement business logic yet.

Create the necessary Dockerfiles and ensure dependencies are pinned with a package-lock.json.

Install dependencies, run type checking and builds, and fix all errors before finishing.

Explain the files created and how to run the project. 

### 3.4 Verify the implementation

```bash
npm install
npm run build
```

Run any additional validation commands created by Cursor.

Once everything builds:

```bash
git add .
git commit -m "feat: initialize TypeScript monorepo"
```

---

## Phase 4 — Set up Docker and infrastructure

 Step 4 of 15 

This is where you establish the foundation of the entire application.

### 4.1 Understand Docker

Think of Docker as a way of packaging each application with everything it needs to run.

Docker Compose allows you to start all these applications with a single command.

 
 
 
 Docker Compose 
 {#each [{x:17,y:36,t:"React UI",s:"Frontend"},{x:176,y:36,t:"API Gateway",s:"Express"},{x:17,y:84,t:"Backend services",s:"Independent containers"},{x:176,y:84,t:"Workers",s:"Background jobs"},{x:17,y:132,t:"PostgreSQL",s:"Permanent data"},{x:176,y:132,t:"RabbitMQ",s:"Events & queues"},{x:17,y:180,t:"Redis",s:"Fast cache"},{x:176,y:180,t:"MinIO",s:"PDFs & images"}] as d}
 
 {d.t} 
 {d.s} 
 {/each}
 
 All application components run together using Docker Compose. 
 

### 4.2 Understand the infrastructure components

 
 
 
 
 **PostgreSQL**

 Stores applications, payments, seat allocations, marks and other permanent business data.
 
 
 
 
 
 
 **RabbitMQ**

 Transfers events between services and distributes background tasks to workers.
 
 
 
 
 
 
 **Redis**

 Stores frequently accessed temporary data so that every request does not need to query PostgreSQL.
 
 
 
 
 
 
 **MinIO**

 Stores generated admit card PDFs, candidate photographs and uploaded answer sheet images.
 
 
 

### 4.3 Cursor Prompt 2 — Infrastructure

 Configure the complete Docker Compose infrastructure for the existing monorepo.

Include PostgreSQL, RabbitMQ with management UI, Redis, MinIO, all application services, workers and frontend.

Requirements:

- Persistent named volumes for databases, broker and object storage.
- Separate logical PostgreSQL databases and credentials for each service.
- Drizzle ORM with committed SQL migrations.
- Automated database initialization and idempotent demo-data seeding.
- Health checks and dependency readiness checks.
- Automatically create required MinIO buckets.
- Internal Docker networking.
- Public frontend and API gateway.
- Local-only management ports.
- .env.example containing demo configuration.
- No real secrets committed to Git.
- A containerized tools service for running tests and scenarios.

Use one command to start everything:

docker compose up --build -d

Run the command, inspect all container logs and resolve every startup problem.

Do not implement additional business features until infrastructure startup works.

Document actual ports, credentials and commands in README.md. 

### 4.4 Start the infrastructure

```bash
docker compose up --build -d
```

Check running containers:

```bash
docker compose ps
```

Check logs:

```bash
docker compose logs --tail=100
```

To continuously monitor logs:

```bash
docker compose logs -f
```

Press `Ctrl + C` to stop viewing logs. This does not stop your containers.

Your intended local URLs can be:

| Component | URL |
|---|---|
| Frontend | http://localhost:5173 |
| API Gateway | http://localhost:8080 |
| RabbitMQ management | http://localhost:15672 |
| MinIO console | http://localhost:9001 |

These ports are proposed. Use the actual ports defined by Cursor in your Compose file.

### 4.5 Important Docker commands

| Command | Purpose |
|---|---|
| `docker compose ps` | Check running containers |
| `docker compose logs -f` | View live logs |
| `docker compose stop` | Stop containers |
| `docker compose start` | Start existing containers |
| `docker compose restart` | Restart containers |
| `docker compose down` | Remove containers, preserve named volumes |
| `docker compose up --build -d` | Rebuild and start |

Avoid running `docker compose down -v` unless you intentionally want to delete your stored data.

Commit:

```bash
git add .
git commit -m "feat: configure containerized infrastructure"
```

---

## Phase 5 — Implement the event-driven architecture

 Step 5 of 15 

This is one of the most important parts of your assessment.

### 5.1 What is an event?

An event is a message describing something that has already happened.

For example, when a candidate completes payment, the application service publishes:

```json
{
 "id": "evt-001",
 "type": "application.eligible",
 "version": 1,
 "correlationId": "req-001",
 "occurredAt": "2026-12-06T15:00:00Z",
 "payload": {
 "candidateId": "candidate-001",
 "applicationId": "application-001"
 }
}
```

The examination service receives this event and records the candidate as eligible for seat allocation.

The application service does not need to directly access the examination service's database.

### 5.2 How the complete workflow works

 
 
 **Candidate submits application**

 Application service saves candidate details. 
 
 **Payment confirmed**

 Publishes application.eligible. 
 
 **Seat allocated**

 Examination service publishes seat.allocated. 
 
 **Admit card generated**

 Worker creates PDF and uploads it to MinIO. 
 
 **Answer sheet uploaded**

 Evaluation service validates and queues scoring. 
 
 **Answer sheet scored**

 Worker calculates raw marks using a versioned answer key. 
 
 **Marks normalized and ranked**

 Evaluation service builds an immutable result revision. 
 
 **Result published**

 Results service exposes the revision at the scheduled time. 
 
 **Candidate notified**

 Notification worker sends the result availability message. 
 
 
 

### 5.3 Understand the critical concepts

| Concept | Simple explanation |
|---|---|
| Producer | Service that sends a message |
| Consumer | Service that receives a message |
| Queue | Waiting area for pending work |
| Acknowledgement | Worker confirms successful processing |
| Retry | Attempt failed work again |
| Dead-letter queue | Holds repeatedly failed messages |
| Idempotency | Repeating an operation does not repeat its business effect |
| Transactional outbox | Saves business changes and outgoing events together |
| Inbox | Records previously processed events |
| Correlation ID | Tracks a request across multiple services |

### 5.4 Cursor Prompt 3 — Event infrastructure

 Implement the shared event-driven infrastructure using RabbitMQ and PostgreSQL.

Read docs/events.md and docs/solution.md first.

Implement:

1. A versioned event envelope with event ID, type, version, timestamp, correlation ID and payload.
2. RabbitMQ durable exchanges and queues.
3. Persistent messages and publisher confirmations.
4. Transactional outbox tables in each event-producing service.
5. An outbox relay that publishes committed events and safely handles duplicate publication.
6. Consumer inbox tables with unique event IDs.
7. Idempotent consumers that commit business effects and inbox records in the same database transaction.
8. Manual acknowledgements after successful processing.
9. Bounded retries with exponential backoff and dead-letter queues.
10. Configurable worker concurrency and prefetch limits.
11. Structured logs containing service name, event ID, job ID and correlation ID.
12. An injectable clock for deterministic deadline and publication tests.

Write automated tests demonstrating duplicate-event handling and recovery after a consumer failure.

Use simple abstractions and avoid unnecessary frameworks.

Update docs/events.md to reflect the actual implementation. 

Commit:

```bash
git add .
git commit -m "feat: implement durable event delivery and idempotent consumers"
```

---

## Phase 6 — Candidate application and payment

 Step 6 of 15 · Mandatory scenario 1 

### 6.1 What you are building

A candidate should be able to register, submit their application, enter three preferred districts, specify accessibility requirements, pay ₹500 or receive an eligible fee waiver, and check their application status.

### 6.2 Understand payment failure handling

The assessment specifically asks what happens when a payment succeeds, but the response times out and the gateway sends duplicate callbacks.

 
 
 {#each [{x:52,t:"Application"},{x:278,t:"Payment simulator"}] as n}
 
 {n.t} 
 
 {/each}
 {#each [{y:58,t:"Pay ₹500 (stable key)",rev:false},{y:94,t:"Response timeout",rev:true},{y:130,t:"Success callback",rev:true},{y:169,t:"Duplicate callback",rev:true},{y:207,t:"Late duplicate callback",rev:true}] as a}
 {a.t} 
 
 {/each}
 
 
 
 
 The first valid callback confirms payment. Subsequent callbacks do not create another charge or eligibility event. 
 

Your payment record needs a unique constraint, but that alone is not sufficient. The simulated payment gateway must also recognize the same idempotency key and avoid charging the candidate again.

### 6.3 Cursor Prompt 4 — Payments

 Implement the application service and payment gateway simulator for mandatory assessment scenario 1.

Create database schemas and migrations for candidates, applications, district preferences, accessibility requirements, payments, payment attempts and outbox events.

Implement candidate registration, application submission, fee waiver validation, payment initiation, callback processing and payment status reconciliation.

Use a stable payment idempotency key for each application. Store monetary amounts as integer paise.

The payment gateway simulator must persist its own charge ledger and support configurable faults:

- Successful charge followed by HTTP timeout.
- Duplicate success callbacks.
- Delayed callbacks using the injected clock.
- Temporary disagreement between status query and callback.

Never initiate a new charge while the original payment outcome is ambiguous.

Authenticate payment callbacks and verify amount, currency and payment references.

Transition payment state transactionally and publish application.eligible only once.

Implement scenario 1 as an automated test and as a repeatable scenario runner against the live system.

Assert that the gateway actually charged exactly ₹500 once, not merely that the application database contains one record.

Expose the implemented endpoints in OpenAPI and add a minimal application/payment UI.

Execute tests and fix failures. 

### 6.4 Expected outcome

| Action | Total charged |
|---|---:|
| Candidate initiates payment | ₹500 |
| Payment response times out | ₹500 |
| Success callback arrives | ₹500 |
| Duplicate callback arrives | ₹500 |
| Another callback arrives one hour later | ₹500 |

If the simulator charges ₹1,000 anywhere in this process, scenario 1 has failed.

Commit:

```bash
git add .
git commit -m "feat: implement idempotent payments and gateway reconciliation"
```

---

## Phase 7 — Seat allocation engine

 Step 7 of 15 · Mandatory scenario 2 

This is the algorithmic part of the assessment.

### 7.1 Allocation rules

The problem statement says allocation must consider three district preferences, application time, available seats, accessibility and deterministic execution.

Your algorithm must also handle situations where there are not enough suitable seats.

### 7.2 Understand the algorithm

Imagine this dataset:

| Candidate | Applied | Preference 1 | Preference 2 | Accessibility |
|---|---|---|---|---|
| A | 9:00 AM | Hyderabad | Rangareddy | Ground floor |
| B | 9:01 AM | Hyderabad | Rangareddy | None |
| C | 9:02 AM | Hyderabad | Medchal | None |
| D | 9:03 AM | Rangareddy | Hyderabad | Scribe |

{@body const [hyderabad,setHyderabad] = DIL.useState(2)}
{@body const [rangareddy,setRangareddy] = DIL.useState(2)}
{@body const alloc = (()=>{const remaining={"Hyderabad":hyderabad,"Rangareddy":rangareddy,"Medchal":1};return [{id:"A",p:["Hyderabad","Rangareddy"]},{id:"B",p:["Hyderabad","Rangareddy"]},{id:"C",p:["Hyderabad","Medchal"]},{id:"D",p:["Rangareddy","Hyderabad"]}].map(c=>{const district=c.p.find(p=>remaining[p]>0);if(district)remaining[district]--;return {id:c.id,district:district||"Unallocated"}})})()}
 
 Interactive allocation example 
 
 Hyderabad seats 
 
 **{hyderabad}**
 
 
 
 Rangareddy seats 
 
 **{rangareddy}**
 
 
 Medchal capacity: 1 seat 
 
 {#each alloc as a}
 
 
 Candidate {a.id} 
 
 {a.district} 
 
 {/each}
 Simplified capacity demonstration assuming all available seats meet accessibility needs. The real algorithm must track accessibility separately. 
 

For the real implementation, use deterministic ordering, reserve suitable accessibility capacity, and document how preference priority is interpreted. A simple greedy allocation can fail even when a feasible assignment exists, so test competing preferences and accessibility constraints.

### 7.3 Database design

Suggested tables:

```text
centres
centre_shifts
seats
eligible_candidates
allocation_runs
seat_allocations
```

Use database constraints to enforce uniqueness of active candidate assignments and physical seats, in addition to algorithmic capacity validation.

### 7.4 Cursor Prompt 5 — Allocation

 Implement the deterministic seat allocation engine in the examination service for mandatory scenario 2.

Consume application.eligible events and maintain a local eligible-candidate projection.

Create centre, shift, seat, allocation run and allocation tables using Drizzle migrations.

Implement allocation using:

- Three ordered district preferences.
- Application timestamp.
- Stable candidate ID tie-breaker.
- Ground-floor accessibility.
- Scribe availability.
- Deterministic centre, shift and seat ordering.

Document whether district preference rank is globally prioritized or candidates are processed by application time, and explain the trade-off.

Prevent ordinary assignments from exhausting capacity required by accessibility candidates. Test competing accessibility constraints and feasible versus infeasible input.

Prevent over-allocation using database constraints and transactional concurrency control, not only application-side counters.

The same input snapshot must produce the same assignment mapping and checksum.

Make allocation execution asynchronous through RabbitMQ. Handle duplicate jobs and concurrent allocation requests safely.

Generate deterministic synthetic data for 30 districts, 450 centres, three shifts and 900,000 candidates, with sufficient accessible capacity.

Add scenario 2, automated capacity checks, repeatability checks and property-based tests using fast-check.

Measure actual execution time and report limitations honestly. Do not claim a 900,000-candidate run unless it was executed.

Publish seat.allocated events through the transactional outbox. 

### 7.5 What to verify

You must be able to show that:

- Every eligible candidate is allocated exactly one seat when feasible.
- No physical seat is assigned twice.
- Centre and shift capacities are not exceeded.
- Accessibility requirements are satisfied.
- Running twice with the same dataset generates identical assignments.
- Insufficient capacity produces an explicit failure or unallocated outcome rather than an invalid assignment.

Commit:

```bash
git add .
git commit -m "feat: implement deterministic capacity-safe seat allocation"
```

---

## Phase 8 — Admit card generation

 Step 8 of 15 · Mandatory scenario 4 

### 8.1 Why use a background worker?

Generating 9 lakh PDFs inside an HTTP request would be a terrible design. The request would time out, and the API would struggle to handle other candidates.

Instead, the API creates jobs and dedicated workers generate the files.

 
 
 
 Seat allocated event 
 
 
 {#each Array.from({length:9}) as _,i}
 
 {/each}
 Admit card job queue 
 {#each [15,117,219] as x,i}
 
 
 Worker {i+1} 
 {i===1?"Killed":"Processing"} 
 {/each}
 
 Unacknowledged jobs are redelivered 
 
 

If one worker crashes, RabbitMQ can redeliver its unacknowledged job to another worker. The worker must still be idempotent because the original worker may already have uploaded the PDF.

### 8.2 What the admit card should contain

 
 
 SAPTAGIRI STATE RECRUITMENT BOARD 
 EXAMINATION ADMIT CARD 
 
 
 
 Candidate name 
 **Demo Candidate**
 Application number 
 PH-000001
 Examination centre 
 Centre HYD-001
 Shift / Seat 
 Shift 1 / Seat 024
 
 
 
 Demo photo 
 
 
 
 
 
 Card version: 1 
 Scan QR to verify card validity. 
 Bring a valid identity document. 
 
 
 
 
 Illustrative admit card layout. The implementation must generate a real PDF and functional QR code. 
 

### 8.3 Cursor Prompt 6 — Admit card workers

 Implement the admit card generation workflow for mandatory assessment scenario 4.

Consume seat.allocated events and create durable generation jobs.

Use PDFKit to generate a PDF containing candidate name, current photo, application number, centre, shift, seat number and QR code.

Store files in MinIO, not PostgreSQL.

Implement:

- Stable job identity based on candidate ID and card version.
- Deterministic object storage keys.
- Unique database constraints on card versions.
- Idempotent PDF generation and job completion.
- Pending, processing, ready and failed status.
- Authenticated candidate downloads.
- Public QR validation exposing minimal non-personal information.
- Separate urgent and bulk work queues.
- Job progress counters.
- Retry policies and dead-letter handling.

A worker must acknowledge a message only after the PDF exists and the database state is committed.

If the worker crashes after uploading but before committing, retry using the same object key and card version.

Add a controllable fault checkpoint so the scenario runner can actually kill a worker container while work is in progress.

Scenario 4 must restart workers and prove that all expected candidates have exactly one current admit card, no missing files and no duplicate logical records.

Implement a scalable synthetic workload and record actual results. Do not fake a worker crash using only a thrown exception.

Add a basic admit card status and download screen. 

### 8.4 Test worker recovery manually

Start two copies of the worker:

```bash
docker compose up -d --scale admit-worker=2
```

Check their container names:

```bash
docker compose ps
```

While a generation run is in progress, kill one specific worker:

```bash
docker kill 
```

Start it again:

```bash
docker start 
```

Then check the generation progress and confirm that no cards are missing.

The exact service name might differ depending on the generated Compose configuration.

Commit:

```bash
git add .
git commit -m "feat: implement recoverable admit card generation workers"
```

---

## Phase 9 — Answer sheet uploads

 Step 9 of 15 · Mandatory scenario 7 

### 9.1 Understand the problem

Scanning centres have unreliable internet connections. Uploading an entire batch as one request means that a network failure could force them to restart from the beginning.

Your system needs resumable uploads.

 
 **Uploading batch — Example**

 File divided into 8 chunks 
 
 {#each Array.from({length:8}) as _,i}
 
 
 {i+1} 
 
 
 {/each}
 
 Network disconnects during chunk 5. 
 
 
 {#each Array.from({length:8}) as _,i}
 
 
 {i+1} 
 
 
 {/each}
 
 Reconnect and resume from the missing chunks without uploading the completed chunks again. 
 

### 9.2 Suggested upload API

| Endpoint | Purpose |
|---|---|
| `POST /uploads` | Create or recover an upload session |
| `GET /uploads/:id` | Find successfully uploaded parts |
| `PUT /uploads/:id/parts/:part` | Upload an individual chunk |
| `POST /uploads/:id/complete` | Verify and finalize the upload |

These are proposed routes; keep the OpenAPI document aligned with the actual implementation.

### 9.3 Cursor Prompt 7 — Scan ingestion

 Implement the answer sheet ingestion pipeline and scanning hub simulator for mandatory scenario 7.

Support resumable uploads using persistent upload sessions and chunk manifests.

Implement:

- Stable batch identity and expected file metadata.
- Chunk upload with checksum verification.
- Idempotent chunk retries.
- Querying completed chunks.
- Upload resumption after network interruption.
- Final checksum and manifest validation.
- Object storage using MinIO.
- Duplicate batch and duplicate logical sheet detection across hubs.
- Candidate and shift identity validation.
- Conflict detection if the same logical sheet arrives with different content.
- Explicit review status for unreadable or conflicting sheets.

Only publish sheet.accepted after the complete file is verified and durable metadata is committed.

Use generated synthetic answer sheet images with an encoded answer payload or equivalent documented simulator format. Clearly distinguish simulated extraction from real OMR scanning.

Create a scanning hub simulator capable of uploading a batch, disconnecting midway, resuming and uploading duplicate batches.

Implement automated tests and scenario 7 against the running system.

Assert that accepted logical sheets are complete, no sheets are lost, duplicates do not produce repeated scoring work, and interrupted uploads can resume after restart.

Update API and event documentation. 

Commit:

```bash
git add .
git commit -m "feat: implement resumable and deduplicated answer sheet ingestion"
```

---

## Phase 10 — Scoring and answer key revisions

 Step 10 of 15 · Mandatory scenario 10 

### 10.1 Implement the scoring rules

The assessment specifies 150 questions per shift.

| Answer | Marks |
|---|---:|
| Correct | +1 |
| Incorrect | −0.25 |
| Blank | 0 |
| Dropped question | +1 for everyone |
| Multiple correct options | +1 for any accepted answer |

{@body const [correct,setCorrect] = DIL.useState(100)}
{@body const [dropped,setDropped] = DIL.useState(1)}
{@body const [wrong,setWrong] = DIL.useState(30)}
{@body const actualCorrect=Math.min(correct,150-dropped)}
{@body const actualWrong=Math.min(wrong,150-dropped-actualCorrect)}
 
 Interactive scoring calculator 
 Correct answers **{actualCorrect}** 
 
 Wrong answers **{actualWrong}** 
 
 Dropped questions **{dropped}** 
 
 Blank answers **{150-actualCorrect-actualWrong-dropped}** 
 
 Raw marks 
 {(actualCorrect-actualWrong*.25+dropped).toFixed(2)} / 150 
 {actualCorrect} − ({actualWrong} × 0.25) + {dropped} 
 

Internally, you can represent raw marks as integer quarter-points to avoid floating-point accumulation errors.

For example:

```ts
const MARKS = {
 CORRECT: 4,
 WRONG: -1,
 BLANK: 0,
 DROPPED: 4,
};

const rawMarks = totalQuarterPoints / 4;
```

### 10.2 Normalisation

Since candidates in different shifts receive different question papers, their raw marks are normalized using the formula provided in the assessment.

\[
N=\frac{R-\mu_s}{\sigma_s}\times\sigma_o+\mu_o
\]

Where:

- \(R\) = candidate's raw marks
- \(\mu_s\) = shift mean
- \(\sigma_s\) = shift standard deviation
- \(\mu_o\) = overall mean
- \(\sigma_o\) = overall standard deviation

{@body const [raw,setRaw] = DIL.useState("110")}
{@body const [sm,setSm] = DIL.useState("90")}
{@body const [ss,setSs] = DIL.useState("10")}
{@body const [om,setOm] = DIL.useState("85")}
{@body const [os,setOs] = DIL.useState("12")}
{@body const normValid=[raw,sm,ss,om,os].every(v=>v.trim()!==""&&Number.isFinite(Number(v)))&&Number(ss)>0&&Number(os)>=0}
 
 Normalisation calculator 
 
 Candidate raw marks 
 
 
 
 
 Shift mean 
 
 
 
 Shift standard deviation 
 
 
 
 Overall mean 
 
 
 
 Overall standard deviation 
 
 
 
 
 Normalised marks 
 {#if normValid}
 {((Number(raw)-Number(sm))/Number(ss)*Number(os)+Number(om)).toFixed(2)} 
 {:else}
 Invalid input or zero shift standard deviation. Publication must follow an explicitly defined policy for this case. 
 {/if}
 

### 10.3 Why answer key versioning matters

Never overwrite an existing answer key.

For example:

| Question | Version 1 | Version 2 |
|---|---|---|
| Q1 | A | B |
| Q2 | C | A |
| Q3 | D | B or D |
| Q4 | B | Dropped |

Every score must reference the version of the key used to calculate it.

When one key changes, the overall mean and standard deviation may change. Consequently, normalized marks in other shifts may also need recalculation.

### 10.4 Cursor Prompt 8 — Scoring

 Implement the evaluation service and scoring workers for mandatory scenario 10.

Use immutable answer key versions with exactly 150 questions per shift. Each question supports one or multiple accepted answers or dropped status.

Implement raw scoring using integer quarter-point arithmetic:

- Correct: +4
- Wrong: -1
- Blank: 0
- Dropped: +4

Convert to marks by dividing by four.

Store scoring provenance including candidate ID, logical sheet ID, immutable image reference and checksum, answer key version, raw marks and wrong-answer count.

Ensure a logical sheet is scored at most once for each answer key version using unique constraints and idempotent jobs.

Implement provisional and final answer key revisions.

When a revised key changes three answers and drops one question:

1. Identify affected scoring records.
2. Queue required re-scoring jobs.
3. Wait for required final-key scores.
4. Recompute shift and overall statistics across all eligible scored candidates.
5. Recompute normalized marks for every affected candidate, including other shifts where overall statistics changed.
6. Round normalized marks to two decimal places using a documented rule.
7. Generate deterministic merit ranks by normalized marks, fewer wrong answers, earlier date of birth and stable candidate ID as a final tie-breaker.
8. Preserve prior results and show question-level and normalization differences.

Document population versus sample standard deviation, zero-variance policy, treatment of absent candidates and unresolved sheets. Block publication when required inputs are incomplete or invalid.

Implement automated scoring tests and scenario 10 using independently calculated expected values.

Also implement restart-safe re-scoring jobs where possible, but do not claim scenario 11 until a real worker crash test passes.

Update all API, events and solution documentation to reflect actual behavior. 

Commit:

```bash
git add .
git commit -m "feat: implement versioned scoring normalization and merit ranking"
```

---

## Phase 11 — Result publication

 Step 11 of 15 

### 11.1 Understand the read model

If 20 lakh people are checking results in one hour, you should not calculate marks and rankings on every request.

The average expected traffic is approximately 556 result lookups per second, with potentially much higher instantaneous peaks.

Prepare the results before publication and serve them from a dedicated read model.

 
 
 {#each [{y:5,t:"Scoring workers",s:"Calculate marks"},{y:58,t:"Immutable result snapshot",s:"Precompute ranks and revisions"},{y:111,t:"Dedicated results read model",s:"PostgreSQL + Redis"},{y:164,t:"Candidate result API",s:"Fast authenticated lookups"}] as d,i}
 
 {d.t} 
 {d.s} 
 {#if i<3} {/if}
 {/each}
 
 Result lookups continue working even when the scoring workers are stopped. 
 

### 11.2 Cursor Prompt 9 — Publishing results

 Implement a separate results service that owns its own durable result read model.

Receive versioned result snapshot events from the evaluation service without directly accessing its database.

Implement:

- Immutable numbered result revisions.
- Expected candidate and score count validation.
- Final answer key and normalization version verification.
- Snapshot readiness tracking.
- An authoritative publication timestamp.
- Atomic activation of a complete result revision.
- Strict prevention of result access before the announced minute.
- Authenticated candidate-specific result lookups.
- Result history and reasons for marks changes.
- Redis caching that cannot bypass authorization or publication-time validation.
- Results availability while evaluation services and scoring workers are stopped.

Use the injectable clock to test immediately before and after the publication time.

Do not expose draft results through public endpoints, cached responses or object storage.

Implement a minimal candidate result page.

Write integration tests for incomplete snapshot rejection, premature access prevention and result lookup independence from scoring workers.

Document the distinction between logically simultaneous publication and unavoidable client/network latency. 

Commit:

```bash
git add .
git commit -m "feat: implement scheduled immutable result publication"
```

---

## Phase 12 — Build the frontend and simulators

 Step 12 of 15 

You should not spend too much time here. The assessment explicitly says that a plain working interface is sufficient.

### 12.1 Required screens

 
 
 
 
 ParikshaHub 
 Admin · Logout 
 
 {#each ["Dashboard","Applications","Payments","Allocation","Admit Cards","Answer Sheets","Answer Keys","Results","Scenarios"] as t,i}
 {t} 
 {/each}
 Exam dashboard 
 {#each [{x:103,t:"Applications",v:"1,000"},{x:221,t:"Paid",v:"950"},{x:103,t:"Seats allocated",v:"950"},{x:221,t:"Cards ready",v:"823"}] as a,i}
 
 {a.t} 
 {a.v} 
 {/each}
 
 Recent events 
 {#each ["application.eligible","seat.allocated","admitcard.generated"] as t,i}
 
 {t} 
 {/each}
 
 Suggested minimal administration dashboard. All numbers shown are illustrative. 
 

### 12.2 Role-based access

| Role | Features |
|---|---|
| Candidate | Application, payment, admit card, results |
| Board admin | Allocation, bulk jobs, publication |
| Finance officer | Payment reconciliation and refunds |
| Scanning operator | Uploads and batch progress |
| Subject expert | Answer keys and objections |
| Reviewer | Unreadable sheet review |
| Department | Merit lists and selection changes |

Do not provide unrestricted access to candidate details simply because this is a demo application.

### 12.3 Cursor Prompt 10 — Frontend and remaining simulators

 Complete the minimal React Vite frontend using the existing backend APIs.

Use simple responsive CSS and avoid unnecessary UI libraries.

Implement login and role-based navigation for candidate, board admin, finance officer, scanning operator, subject expert, reviewer and department roles.

Create functional screens for implemented features:

- Candidate application and payment
- Application status
- Seat allocation dashboard
- Admit card generation progress and PDF download
- Scanning batch upload progress
- Answer key management
- Scoring progress
- Result publication
- Candidate result and revision history
- Admin event and job tracing

Implement remaining external simulators for SMS, WhatsApp and department endpoints with configurable rate limits, failures and delayed acknowledgements.

Use synthetic demo data only.

Do not simulate successful UI operations when the corresponding backend functionality is missing. Clearly label unavailable features.

Enforce role and ownership checks on backend endpoints, not only frontend navigation.

Restrict destructive scenario and fault-injection operations to authorized demo/test users.

Seed demo accounts for each supported role, document credentials in README and verify login flows.

Run frontend and backend builds and end-to-end smoke tests. 

Commit:

```bash
git add .
git commit -m "feat: add role-based frontend and external simulators"
```

---

## Phase 13 — Automated testing, scenario runner and load testing

 Step 13 of 15 

This phase is more important than improving the UI.

### 13.1 Understand the testing types

| Test type | Purpose |
|---|---|
| Unit test | Verify an individual function such as raw scoring |
| Integration test | Verify database, queue and service interactions |
| End-to-end test | Verify the entire application workflow |
| Property-based test | Generate random action sequences to discover bugs |
| Fault-injection test | Kill workers or introduce network/vendor failures |
| Load test | Measure system behavior under concurrent requests |

### 13.2 Example scoring unit test

```ts
import { describe, expect, it } from "vitest";
import { calculateScore } from "./scoring";

describe("calculateScore", () => {
 it("awards one mark for a correct answer", () => {
 expect(
 calculateScore("A", {
 acceptedAnswers: ["A"],
 dropped: false,
 })
 ).toBe(1);
 });

 it("deducts 0.25 for a wrong answer", () => {
 expect(
 calculateScore("B", {
 acceptedAnswers: ["A"],
 dropped: false,
 })
 ).toBe(-0.25);
 });

 it("accepts multiple correct options", () => {
 expect(
 calculateScore("B", {
 acceptedAnswers: ["A", "B"],
 dropped: false,
 })
 ).toBe(1);
 });

 it("awards one mark for a dropped question", () => {
 expect(
 calculateScore(null, {
 acceptedAnswers: [],
 dropped: true,
 })
 ).toBe(1);
 });
});
```

This is illustrative code. Match the function signature to your actual implementation.

### 13.3 Cursor Prompt 11 — Testing infrastructure

 Read docs/testing.md and implement the automated test suite, live scenario runner and load test.

Mandatory scenarios:

1. Payment timeout, duplicate and late callbacks.
2. Deterministic allocation with capacity and accessibility checks.
4. Real admit worker termination and restart during generation.
7. Interrupted upload, resumption and duplicate batch submission.
10. Revised key, re-scoring, normalization and mark-change explanation.

The scenario runner must operate against the running system, accept --id and --seed, isolate test data, inject actual faults and assert business invariants.

Support a small repeatable demo dataset and configurable full-scale datasets.

Add property-based testing using fast-check for payment retries, seat uniqueness, allocation capacity and logical sheet deduplication.

Create a k6 load test for authenticated published-result lookups.

Measure:

- Requests per second
- Successful requests
- Error rate
- p50 and p95 response times
- p99 response time

Use real measured values only.

Run automated tests and all five mandatory scenarios. Fix failures before adding optional scenarios.

Ensure tests fail with non-zero exit codes when invariants are violated.

Generate a final scenario status report with PASS, FAIL or NOT IMPLEMENTED and include executed commands, dataset sizes and limitations.

Update README.md with verified commands that run from a container-only environment. 

### 13.4 Run the tests

The proposed commands from our assessment documentation are:

```bash
docker compose run --rm tools npm test
```

Run individual scenarios:

```bash
docker compose run --rm tools \
 npm run scenario -- --id 1 --seed 42
```

```bash
docker compose run --rm tools \
 npm run scenario -- --id 2 --seed 42
```

```bash
docker compose run --rm tools \
 npm run scenario -- --id 4 --seed 42
```

```bash
docker compose run --rm tools \
 npm run scenario -- --id 7 --seed 42
```

```bash
docker compose run --rm tools \
 npm run scenario -- --id 10 --seed 42
```

Run the load test:

```bash
docker compose run --rm tools npm run load
```

These commands will work only once the corresponding scripts and tooling have been implemented. A scenario runner that kills containers also needs an appropriately configured local Docker control mechanism; do not expose that mechanism through your public deployment.

### 13.5 Track your assessment readiness

{@body const requiredScenarios=[{id:1,name:"Payment timeout and duplicate callbacks"},{id:2,name:"Deterministic seat allocation"},{id:4,name:"Admit card worker crash recovery"},{id:7,name:"Resumable and duplicate uploads"},{id:10,name:"Answer key revision and normalization"}]}
{@body const optionalScenarios=[{id:3,name:"Centre cancellation"},{id:5,name:"Photo change and priority regeneration"},{id:6,name:"Admit card downloads during generation"},{id:8,name:"Unreadable sheet review"},{id:9,name:"Objections and refunds"},{id:11,name:"Scoring worker crash recovery"},{id:12,name:"Scheduled result publication"},{id:13,name:"Notification delivery and fallback"},{id:14,name:"Corrected result revision"},{id:15,name:"Late and offline attendance"},{id:16,name:"Corrupt sheet isolation"},{id:17,name:"Event schema evolution"},{id:18,name:"Rebuilding the merit list"}]}
{@body const [scenarioStatus,setScenarioStatus]=DIL.useState({})}
 
 
 Mandatory scenarios 
 
 {requiredScenarios.filter(s=>scenarioStatus[s.id]==="pass").length}/5 passing 
 
 
 scenarioStatus[s.id]==="pass").length*20}%`}/>
 
 {#each requiredScenarios as s}
 
 
 Scenario {s.id} 
 {s.name} 
 
 
 setScenarioStatus(old=>({...old,[s.id]:v}))} size="sm"/>
 
 
 {/each}
 
 Additional scenarios 
 {#each optionalScenarios as s}
 setScenarioStatus(old=>({...old,[s.id]:v?"pass":"pending"}))}>{s.id}. {s.name} 
 {/each}
 GenUI.copy([...requiredScenarios,...optionalScenarios].sort((a,b)=>a.id-b.id).map(s=>`Scenario ${s.id}: ${s.name} — ${scenarioStatus[s.id]==="pass"?"PASS":scenarioStatus[s.id]==="fail"?"FAIL":"NOT VERIFIED"}`).join("\n"))}>Copy scenario status report 
 

Commit:

```bash
git add .
git commit -m "test: add scenario runner fault injection and load tests"
```

---

## Phase 14 — GitHub and public deployment

 Step 14 of 15 

### 14.1 Create your GitHub repository

Open GitHub — Create a repository.

Use the following details:

| Field | Value |
|---|---|
| Repository name | parikshahub |
| Description | Fault-tolerant examination management platform |
| Visibility | Public |
| Initialize README | No |
| Add .gitignore | No |

You already have these files locally.

After creating the repository, run:

```bash
git remote add origin \
 https://github.com/YOUR_USERNAME/parikshahub.git

git branch -M main

git push -u origin main
```

Check your commits:

```bash
git log --oneline
```

Your commit history should demonstrate incremental development rather than one enormous commit.

### 14.2 Decide where to deploy

Since your application has several backend services, databases, queues, workers and object storage, deploying only the React application to Vercel is insufficient.

| Hosting option | Suitability |
|---|---|
| Ubuntu VPS | Suitable for the entire Docker Compose stack |
| AWS EC2 | Suitable for the entire Docker Compose stack |
| Railway | Possible, but requires service-by-service configuration |
| Render | Possible, but requires multiple services |
| Vercel alone | Not suitable for the complete infrastructure |

**I recommend a single Ubuntu VPS for this assessment**, assuming you have access to one. This avoids splitting the system across several hosting providers.

A starting demo configuration could be 4 vCPUs, 8 GB RAM and 80 GB SSD storage. This is not a production-scale configuration for 9 lakh candidates.

### 14.3 Connect to the server

Once you have created the VPS, you will receive a public IP address and SSH credentials.

```bash
ssh ubuntu@YOUR_SERVER_IP
```

Install Docker Engine and its Compose plugin following the official Docker Ubuntu installation guide.

Install Git:

```bash
sudo apt update
sudo apt install -y git
```

Verify Docker:

```bash
sudo docker --version
sudo docker compose version
```

Clone your repository:

```bash
git clone \
 https://github.com/YOUR_USERNAME/parikshahub.git

cd parikshahub
```

Configure deployment variables:

```bash
cp .env.example .env
nano .env
```

Replace deployment secrets with strong values, configure the public application origin and keep infrastructure management endpoints private.

Start the application:

```bash
sudo docker compose up --build -d
```

Check containers:

```bash
sudo docker compose ps
```

### 14.4 Cursor Prompt 12 — Production deployment configuration

 Prepare the existing ParikshaHub application for a single-server Docker Compose demo deployment.

Create a deployment configuration with:

- A reverse proxy serving the frontend and routing /api requests.
- HTTPS configuration using a supplied domain.
- No public PostgreSQL, RabbitMQ, Redis or MinIO management ports.
- Secure deployment secrets and environment validation.
- Persistent named volumes.
- Automatic migrations and idempotent seeding.
- Container restart policies.
- Health checks.
- Safe demo credentials and synthetic data.
- Authentication for admin operations.
- No publicly accessible Docker control socket.
- Disabled destructive fault controls on public deployment unless explicitly protected and isolated.

Ensure the frontend uses the public API origin or relative API routes rather than localhost.

Document exact Ubuntu VPS deployment steps, required firewall rules, configuration variables and operational checks.

Do not invent a deployment URL or claim deployment succeeded before verification.

Update docs/operations.md and README.md with the actual deployment architecture. 

For HTTPS, use a domain pointing to your server and a correctly configured reverse proxy such as Caddy. Verify the site in a private browser before adding its URL to the README.

---

## Phase 15 — Final documentation, video and submission

 Step 15 of 15 

### 15.1 Update all required documentation

You already have the initial documents that I prepared. They are architecture proposals and must now be updated to reflect your actual source code.

| File | Final content |
|---|---|
| `README.md` | Verified setup commands, demo logins, live URL and video |
| `docs/solution.md` | Actual architecture, decisions, limitations and scenario status |
| `docs/openapi.yaml` | Actual implemented API endpoints |
| `docs/events.md` | Actual event schemas, producers, consumers and retry rules |
| `docs/operations.md` | Actual deployment, load measurements and capacity estimates |
| `docs/testing.md` | Actual test commands and results |

### 15.2 Cursor Prompt 13 — Final repository audit

 Perform a final assessment-readiness audit of the complete ParikshaHub repository.

Compare actual implementation against README.md, docs/solution.md, docs/openapi.yaml, docs/events.md, docs/operations.md and docs/testing.md.

Update every document to match the implemented system.

Verify:

- Fresh clone startup using one Docker Compose command.
- Automated migrations and demo seeding.
- All mandatory scenario commands.
- Worker scaling and restart commands.
- Actual API contracts and authorization.
- Actual event schemas and queue topology.
- Automated test outcomes.
- Real measured load-test results.
- Known bugs, missing scenarios and scalability limitations.
- AI usage disclosure and the validation performed.
- No committed secrets or real personal data.
- Accurate deployment and video link placeholders until provided.

Run final builds and tests.

Create a concise assessment readiness report showing exactly which requirements are implemented, which are tested and which remain incomplete.

Do not fabricate benchmark data, passing scenarios, test output or deployment information.

Explain important engineering decisions and identify code that I must understand before the follow-up interview. 

### 15.3 Record your three-minute walkthrough

Use Loom or macOS screen recording (`Cmd + Shift + 5`).

The assessment specifically requests a demonstration of one candidate going from application to published result, followed by a real worker termination during scenario 4 or 11.

 
 Three-minute video timeline 
 
 {#each [{n:25,c:"#64748b"},{n:35,c:"#2563eb"},{n:35,c:"#0891b2"},{n:30,c:"#0d9488"},{n:40,c:"#d97706"},{n:15,c:"#64748b"}] as s}
 
 {/each}
 
 {#each [{t:"0:00–0:25",name:"Architecture and service boundaries",c:"#64748b"},{t:"0:25–1:00",name:"Application and payment",c:"#2563eb"},{t:"1:00–1:35",name:"Allocation and admit card",c:"#0891b2"},{t:"1:35–2:05",name:"Scoring and published result",c:"#0d9488"},{t:"2:05–2:45",name:"Worker crash and recovery",c:"#d97706"},{t:"2:45–3:00",name:"Tests, limitations and conclusion",c:"#64748b"}] as s}
 
 
 {s.t} 
 {s.name} 
 
 {/each}
 

Use a small preconfigured demo dataset so that generation and recovery can finish during the recording.

### 15.4 Walkthrough narration script

Use this script only after verifying the features it describes. Remove any claims that your implementation does not support.

 Hi, I'm Bhanu Prakash, and this is ParikshaHub, my submission for the Algohire software engineering assessment.

I prioritized correctness under failure over frontend complexity.

The platform uses independently owned services built with Express and TypeScript. PostgreSQL stores authoritative business data, RabbitMQ handles asynchronous events and worker jobs, Redis supports fast lookups, and MinIO stores generated documents and answer sheets.

Services communicate through versioned events. Transactional outbox and idempotent consumer patterns help maintain consistency during retries and failures.

I'll demonstrate a candidate submitting an application and completing payment. Even when the gateway times out or sends duplicate callbacks, the same payment identity prevents duplicate charges.

The examination service allocates a seat based on the configured preference and accessibility rules. An asynchronous worker then generates the admit card and stores it in object storage.

Next, the candidate's answer sheet is ingested and scored against a versioned answer key. Marks are normalized across shifts, and the completed result revision becomes accessible after publication.

Now I'll demonstrate worker failure recovery. While admit cards are being generated, I'm terminating one worker container. The unacknowledged work becomes available for processing again.

After restarting the worker, the generation process completes, and the scenario runner checks for missing and duplicate admit cards.

The repository contains the setup instructions, architecture decisions, API contracts, event documentation, automated scenarios and operations guidance.

I've also documented the features that remain incomplete and the limitations of the current deployment.

Thank you for reviewing my submission. 

### 15.5 Upload your video

Upload it to Google Drive or Loom.

For Google Drive, select **Share → General access → Anyone with the link → Viewer**.

Copy the link, open a private browser window and verify that the video plays without requesting access.

### 15.6 Final Git commit

Update the live deployment URL and walkthrough URL in `README.md`.

Then:

```bash
git add .
git commit -m "docs: finalize assessment submission and verified results"
git push origin main
```

Verify the latest commit:

```bash
git log -1
git status
```

Your Git working tree should be clean.

### 15.7 Submit the assessment

{@body const finalTasks=["Public GitHub repository accessible","Fresh clone Docker startup verified","Mandatory scenarios executed","Actual test results documented","Public deployment accessible","Demo credentials verified","Walkthrough video under 3 minutes","Video sharing permissions verified","README contains deployment and video links","Resume available as PDF","No secrets or real personal data committed","Final commit pushed before deadline"]}
{@body const [finalChecks,setFinalChecks]=DIL.useState({})}
 
 
 Final submission checklist 
 
 {finalTasks.filter((_,i)=>finalChecks[i]).length}/{finalTasks.length} 
 
 
 finalChecks[i]).length/finalTasks.length*100}%`}/>
 
 {#each finalTasks as task,i}
 setFinalChecks(old=>({...old,[i]:v}))} lineThrough={!!finalChecks[i]}>{task} 
 {/each}
 GenUI.openUrl("https://forms.gle/xSqJPfBENxRfm5By7")}>Open Algohire submission form 
 Deadline: December 6, 2026, 11:59 PM IST. The form accepts only one submission. 
 

---

# Frequently asked interview questions

You must understand your implementation because the evaluators may ask you to modify it live.

| Question | What you should explain |
|---|---|
| Why RabbitMQ? | Durable work queues, acknowledgements, routing and asynchronous processing |
| Why PostgreSQL? | ACID transactions, constraints and reliable business state |
| Why Redis? | Faster read access and reduced database load |
| Why MinIO? | Separates large binary files from relational data |
| Why microservices? | Independent data ownership, failure isolation and scaling, as required by the brief |
| What if RabbitMQ goes down? | Business events remain in the transactional outbox until delivery resumes |
| What if a consumer receives an event twice? | Inbox records and unique constraints prevent repeated business effects |
| What if a worker crashes? | Unacknowledged jobs are redelivered and processing is idempotent |
| How do you prevent overbooking? | Unique constraints, transactional allocation and capacity verification |
| How do you prevent duplicate payments? | Stable provider idempotency keys, reconciliation and transactional state transitions |
| Why version answer keys? | Reproducibility, auditability and safe recalculation |
| Why precompute results? | Reduces expensive computation during peak result traffic |
| Can SMS meet the deadline? | No. 100 messages/second is insufficient for 9 lakh candidates in 30 minutes |
| Can you guarantee exactly-once external delivery? | Not without suitable provider idempotency and delivery guarantees |
| Why Docker Compose? | Reproducible one-command setup with independently restartable components |

# Your immediate execution order

Considering the submission deadline, follow this priority order rather than trying to implement all 18 scenarios.

 
 
 **Infrastructure and project setup**

 Phases 1–5 
 
 **Payment correctness**

 Phase 6 · Scenario 1 
 
 **Seat allocation**

 Phase 7 · Scenario 2 
 
 **Admit card worker recovery**

 Phase 8 · Scenario 4 
 
 **Upload deduplication**

 Phase 9 · Scenario 7 
 
 **Scoring and result publication**

 Phases 10–11 · Scenario 10 
 
 **Minimal frontend and testing**

 Phases 12–13 
 
 **Deployment and submission**

 Phases 14–15 
 
 
 

The complete implementation is substantial, even for an experienced backend developer. Completing all these phases before tonight's deadline is not guaranteed. The prompts above are implementation instructions, not verified working source code, and deployment has not been performed.

**Start with Phase 1 and Phase 2, then paste Cursor Prompt 1 into Agent mode.** After each phase, verify that the application actually builds and runs before proceeding to the next prompt. That will give you the best chance of producing a submission you can confidently explain during your interview.

---

If you want, I can:

- Continue with candidate application
- Explain event-driven architecture setup
- Detail Docker infrastructure setup