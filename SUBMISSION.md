# Submission notes

Walkthrough, after the stack is running and the features below have been exercised:

1. Show the four services, the workers, and that each service has its own database.
2. Register or use the demo candidate, submit an application, and pay. For scenario 1, show a timed-out charge that still appears once in the payment simulator ledger, then a duplicate callback that does not charge again.
3. Run allocation and open the admit card. The QR verification response does not include the candidate's name.
4. Kill the admit-card worker from the admin "Arm admit-card crash" control, or `docker kill` the admit-card container, and show that the crash log increments and each allocated candidate still has one card.
5. Show a revised answer key, the changed question numbers, and a result that stays hidden until the publish time.
6. State the limits: scenarios other than 1, 2, 4, 7 and 10 are not done; 9 lakh candidates were not allocated; k6 was not run; SMS at 100 messages per second cannot notify 9 lakh people in 30 minutes.

Suggested narration:

Hi, I'm Bhanu Prakash, and this is ParikshaHub. I prioritised correctness under failure. Express services own their own PostgreSQL data. RabbitMQ delivers events from a transactional outbox. Redis caches published results. MinIO stores admit cards and answer sheets. A payment timeout or a duplicate callback keeps a single ₹500 charge. Allocation is a deterministic matching that reserves accessible seats. Admit-card jobs survive a worker being killed because the file key and the database constraint are idempotent. Scores use versioned answer keys and population normalisation, and the result API refuses to answer before the publish time.

Deployment URL: not set. Video URL: not set.

The form is https://forms.gle/xSqJPfBENxRfm5By7. Submit only after the links work in a private window.
