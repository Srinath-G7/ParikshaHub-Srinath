# Algohire Take-Home Assessment — ParikshaHub

I've reviewed the complete 10-page assessment. This is primarily a **distributed systems engineering assessment**, rather than a conventional full-stack application assignment.

The evaluators care more about data consistency, concurrency, fault tolerance, event-driven architecture and engineering decisions than a polished frontend.

Given the submission deadline of **December 6, 2026, 11:59 PM IST**, and the current time of approximately 10:10 PM, you have around **1 hour and 49 minutes remaining**. I recommend targeting a working minimum-level submission before attempting advanced scenarios.

## 1. Assessment strategy

The fictional ParikshaHub platform must support:

 
 
 
 Applicants 
 9 lakh 
 
 
 
 
 Examination centres 
 450 
 
 
 
 
 Result lookups in first hour 
 20 lakh 
 
 
 
 
 Government vacancies 
 3,200 
 
 
 

The most important guidance is on page 8: a working, well-reasoned minimum-level submission is preferred over an ambitious implementation that does not run. 

### Minimum scenarios you must implement

| Scenario | Requirement | Priority |
|---|---|---|
| 1 | Payment timeout and duplicate callbacks | P0 |
| 2 | Deterministic, capacity-safe seat allocation | P0 |
| 4 | Admit card generation with worker crash recovery | P0 |
| 7 | Resumable uploads and duplicate batch handling | P0 |
| 10 | Revised answer keys, re-scoring and normalisation | P0 |

You also need at least three communicating services, two types of workers, automated tests, a scenario runner and a one-command containerized setup.

## 2. Recommended technology stack

Considering your TypeScript, React and PostgreSQL experience, I would avoid introducing an unfamiliar programming language or unnecessary infrastructure for this assessment.

| Layer | Technology |
|---|---|
| Frontend | React + Vite + TypeScript |
| Backend | Node.js + Express + TypeScript |
| Database | PostgreSQL |
| ORM | Drizzle ORM |
| Event broker and queues | RabbitMQ |
| Cache | Redis |
| Object storage | MinIO |
| PDF generation | PDFKit |
| QR generation | QRCode |
| Automated testing | Vitest + Supertest |
| Property-based testing | fast-check |
| Load testing | k6 |
| Containerization | Docker Compose |
| Logging | Pino |
| Repository | npm workspaces monorepo |

RabbitMQ provides durable queues, acknowledgements, retries, dead-letter queues and routing for event-driven services. PostgreSQL remains the authoritative source of business state.

## 3. Proposed system architecture

 
 
 
 React + Vite 
 Candidate / Admin / Reviewer 
 
 
 API Gateway / Authentication 
 
 {#each [{x:5,t:"Application",s:"Payments"},{x:120,t:"Exam",s:"Seats / Cards"},{x:235,t:"Evaluation",s:"Sheets / Results"}] as a}
 
 {a.t} 
 {a.s} 
 
 
 Own PostgreSQL 
 + Outbox 
 
 {/each}
 
 RabbitMQ Event Broker 
 Durable queues · Retries · DLQ · Priority 
 {#each [{x:5,t:"Allocation"},{x:89,t:"Admit cards"},{x:173,t:"Scan / Score"},{x:257,t:"Notification"}] as a}
 
 
 {a.t} 
 Worker 
 {/each}
 
 {#each [{x:10,t:"MinIO",s:"Object storage"},{x:120,t:"Redis",s:"Cache"},{x:230,t:"Read models",s:"Result / QR"}] as a}
 
 {a.t} 
 {a.s} 
 {/each}
 
 Proposed architecture — independently owned data, transactional outbox, asynchronous workers and rebuildable read models. 
 

The services can share one PostgreSQL server for the assessment deployment while maintaining separate logical databases and credentials. No service should directly query another service's tables.

## 4. Prepared assessment documentation

I've created a repository-ready documentation package with eight files, following the deliverable structure specified on page 9 of the assessment.

 
 
 
 
 ParikshaHub Assessment Pack 
 ZIP archive · 8 files · Editable documentation 
 
 
 GenUI.openUrl("sandbox:/mnt/data/ParikshaHub_Assessment_Pack.zip")} block={true}> Download complete assessment pack 
 

### Individual documents

| Document | Contents |
|---|---|
| README.md | Proposed setup, commands and documentation index |
| solution.md | Architecture, derived requirements, conflicts, engineering decisions and limitations |
| openapi.yaml | Proposed REST API specification covering 28 endpoints |
| events.md | Event catalogue, payloads, queues, retries and webhook security |
| operations.md | Deployment, scaling, monitoring, recovery and estimated infrastructure costs |
| testing.md | All 18 scenarios, 10 invariants and property-based testing strategy |
| IMPLEMENTATION_PROMPT.md | Detailed instructions for Cursor to implement the application |
| SUBMISSION.md | Walkthrough script, draft written answers and submission checklist |

The ZIP archive has been checked for integrity.

## 5. Important engineering decisions

These are particularly valuable to understand before your follow-up interview.

### Payment consistency

Use stable idempotency keys, a unique payment ledger and transactional state transitions. If a gateway times out, reconcile the existing payment instead of creating another payment.

### Transactional outbox

 
 
 
 Single database transaction 
 
 Business state 
 
 Outbox event 
 
 
 Outbox relay 
 
 
 RabbitMQ 
 
 
 Idempotent consumer + inbox 
 
 

This prevents a situation where a payment succeeds in the database but the corresponding event is lost because the application crashes before publishing it.

### Result publication

Generate immutable result snapshots, validate that every expected sheet has been scored against the final key, and expose the revision only after the scheduled publication time.

If a correction is required, publish a new numbered revision rather than overwriting the existing results.

### Notification throughput — a deliberate conflict in the assessment

The assessment expects 9 lakh candidates to be notified within 30 minutes, but the SMS vendor only supports 100 messages per second.

 
 
 
 Required throughput 
 500/s 
 
 
 SMS throughput 
 100/s 
 
 
 
 
 SMS capacity 
 
 1,80,000 
 
 
 
 
 
 Required candidate coverage 
 
 9,00,000 
 
 
 
 
 SMS alone would require 150 minutes, excluding retries and silent delivery failures. 
 

The solution needs parallel notification channels, with an alternative channel capable of at least 400 messages per second before retries.

Identifying and explaining these conflicting requirements demonstrates engineering judgement rather than blindly implementing the problem statement.

## 6. Implementation plan for tonight

| Time (IST) | Task |
|---|---|
| 10:10–10:25 PM | Monorepo, Docker Compose, databases and broker |
| 10:25–10:40 PM | Payment service and simulator |
| 10:40–10:55 PM | Deterministic seat allocation |
| 10:55–11:10 PM | Admit card worker and crash recovery |
| 11:10–11:20 PM | Upload ingestion and scoring |
| 11:20–11:35 PM | Automated tests, scenario runner and fixes |
| 11:35–11:45 PM | Deployment |
| 11:45–11:52 PM | Record walkthrough video |
| 11:52–11:57 PM | Final verification and submission |

This is an aggressive schedule, particularly for the distributed backend. Prioritize working functionality rather than attempting to implement everything superficially.

## 7. Start implementation using Cursor

Extract the downloaded ZIP into an empty project directory, open it in Cursor Agent mode, and give it the following prompt:

 Act as a senior distributed systems engineer and implement ParikshaHub for the Algohire Software Engineer take-home assessment.

Read IMPLEMENTATION_PROMPT.md, README.md and every document inside the docs directory before writing code.

Follow the proposed architecture using React Vite, Node.js, Express, TypeScript, PostgreSQL, Drizzle ORM, RabbitMQ, Redis, MinIO and Docker Compose.

Prioritize the minimum qualifying scenarios: 1, 2, 4, 7 and 10.

Implement the system incrementally, ensuring:

- Independent services with isolated data ownership.
- Transactional outbox and idempotent consumers.
- Durable queues, retry policies and dead-letter queues.
- Deterministic and concurrency-safe seat allocation.
- Recoverable admit card generation workers.
- Resumable and deduplicated sheet uploads.
- Versioned scoring, normalisation and immutable result revisions.
- Automated tests, scenario runner and load testing.
- One-command Docker Compose startup.
- Minimal functional frontend with role-based access.

Prioritize correctness and failure recovery over UI styling.

Execute builds and tests after each implementation phase. Fix errors before proceeding. Do not create placeholder implementations that falsely report success.

Update all documentation to reflect the actual implementation. Clearly identify unsupported scenarios, failed tests and known limitations.

Do not fabricate benchmark results, deployment URLs or test outcomes.

Keep the implementation straightforward, readable and suitable for explaining during a technical interview.

Begin implementation now. 

## 8. Submission checklist

{@body const tasks = ["Create public GitHub repository","Implement minimum five scenarios","Verify Docker Compose startup from a fresh clone","Run automated tests and scenario runner","Run load test and record actual measurements","Update documentation to match implementation","Deploy application at a public URL","Verify demo logins","Record walkthrough video under three minutes","Upload video to Google Drive or Loom","Prepare resume PDF","Verify all links in incognito mode","Submit assessment form before 11:59 PM IST"]}
{@body const [done,setDone] = DIL.useState({})}
 
 
 Submission readiness 
 
 {tasks.filter((_,i)=>done[i]).length}/{tasks.length} 
 
 
 done[i]).length/tasks.length*100}%`}/>
 
 {#each tasks as task,i}
 setDone(old=>({...old,[i]:v}))} lineThrough={!!done[i]}>{task} 
 {/each}
 GenUI.openUrl("https://forms.gle/xSqJPfBENxRfm5By7")}>Open assessment submission form 
 

**Current deliverable status:** The architecture, engineering documentation, proposed API contracts, scenario test plans, operations estimates, implementation prompt and submission materials are prepared. The application source code, running infrastructure, executed tests, live deployment, resume and recorded video are not included. No scenarios are claimed as passing.

Start with the downloadable ZIP and the Cursor implementation prompt. Given the deadline, spend your remaining time on backend correctness and a demonstrable end-to-end flow rather than frontend design.