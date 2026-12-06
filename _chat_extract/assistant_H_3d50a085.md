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

