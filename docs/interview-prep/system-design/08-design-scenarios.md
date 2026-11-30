# 08 — Full Design Scenarios

Do these timed (45 minutes), out loud, drawing on paper. Use the framework in
`00-framework.md`. Open the outline only after you've finished your own answer.

---

### Scenario 1. Design a URL shortener for 100M new links per month and 10B redirects per month.

<details><summary>Show outline</summary>

- **Estimates:** 100M/month writes ~ 40/s; 10B redirects/month ~ 4k/s average, plan
  ~20k/s peak. Read:write 100:1. Storage: 100M x ~500 bytes x 5 years ~ 3 TB.
- **Write path:** API -> generate ID (counter range per instance + base62, or random +
  collision check) -> store in DynamoDB/Postgres.
- **Read path:** CDN/edge -> redirect service -> Redis cache (hot links) -> DB.
  Return 301 (cached by browsers, lose analytics) vs 302 (every click hits you).
- **Analytics:** don't write a row per click synchronously; publish click events to
  Kafka/Kinesis -> aggregate.
- **What breaks:** a viral link (hot key: edge caching, local cache); abuse (spam,
  phishing links: rate limits, scanning); ID generation as a bottleneck or collision source.

</details>

### Scenario 2. Design the backend for a global e-commerce checkout (users in US, EU, APAC).

<details><summary>Show outline</summary>

- **Requirements:** checkout must not double-charge, must not lose orders; catalog
  browsing must be fast everywhere; EU personal data in EU.
- **Routing:** CDN + Route 53 latency routing (or Global Accelerator) to the nearest
  region; after login, user's home region for personal data.
- **Catalog:** single writer, replicated read-only to all regions, heavily cached at the CDN.
- **Cart:** regional, can tolerate merge (multi-writer OK).
- **Orders / payments:** strongly consistent in the user's home region; idempotency key
  per checkout attempt; payment provider called with that key.
- **Async:** `OrderPlaced` via transactional outbox -> Kafka/SNS+SQS -> inventory,
  email, fulfillment. Consumers idempotent; DLQs with alerts.
- **Inventory:** reserve on checkout with a TTL; saga with compensation if payment fails.
- **Failure modes:** region outage (what happens to in-flight checkouts; failover of the
  orders DB with RPO > 0 = reconcile with the payment provider); flash sale (hot item:
  queue the purchases, cap concurrency, shed); payment provider slow (timeouts +
  circuit breaker + "we'll email you").

</details>

### Scenario 3. Design a notification system that sends 50M push/email/SMS per day.

<details><summary>Show outline</summary>

- ~600/s average, big spikes (campaigns). Very bursty -> queue-based.
- API accepts request -> validate, check user preferences / opt-outs -> enqueue per
  channel (separate queues so slow SMS doesn't block push).
- Workers per channel call providers (APNs, FCM, email provider, SMS provider) with
  per-provider rate limits and retries with backoff.
- **Priority queues:** password reset/2FA must not wait behind a marketing blast.
- **Dedup / idempotency** so retries don't send twice.
- **DLQ** + status tracking per notification (sent, delivered, failed, bounced).
- **What breaks:** provider outage (fail over to a second provider), provider rate limits,
  queue backlog making 2FA codes arrive after they expire (age-based alerts and priority).

</details>

### Scenario 4. Design multi-region active-passive for a payments API with RTO 15 min and RPO 1 min.

<details><summary>Show outline</summary>

- Primary us-east-1, standby us-west-2 (or EU, depending on users).
- **Data:** Aurora Global Database (typical lag ~1 s, within RPO 1 min), or Postgres
  with async streaming replica; monitor replication lag and alert well below 60 s.
- **Compute:** warm standby: EKS cluster running at reduced size, same images (ECR
  replication), same GitOps config; pre-approved quotas to scale to full size.
- **Secrets / config / DNS** replicated or available in both regions; no hidden
  dependency on us-east-1 for the failover itself.
- **Routing:** Route 53 failover records with health checks, or Global Accelerator;
  low TTLs.
- **Runbook:** detect -> human decision (payments: risk of double processing) ->
  fence the old primary (stop writes) -> promote secondary DB -> scale up standby ->
  shift traffic -> verify -> reconcile in-flight transactions with the payment provider
  using idempotency keys.
- **Prove it:** quarterly game day; measure actual RTO and RPO.
- **Split brain:** fencing is the critical step; never allow both to accept writes.

</details>

### Scenario 5. Design a metrics / logging pipeline for 5,000 pods.

<details><summary>Show outline</summary>

- **Logs:** node-level agent (Fluent Bit DaemonSet) -> buffer (Kafka/Kinesis) ->
  processing (parse, drop noise, redact PII) -> storage (OpenSearch / Loki / S3 for
  cheap long-term). The buffer protects you when the backend is slow.
- **Metrics:** Prometheus per cluster (or agent mode) -> remote write to a scalable
  store (Thanos, Mimir, managed Prometheus). OpenTelemetry Collector as agent +
  gateway tier.
- **Biggest problem: cardinality.** A label with user IDs or request IDs creates
  millions of series and kills the TSDB. Enforce label allow-lists, drop at the collector.
- **Cost:** sampling traces (tail-based keeps errors and slow ones), log retention
  tiers, dropping debug logs in prod.
- **What breaks:** log storms during incidents (exactly when you need it): rate limit
  per pod, backpressure at the agent; pipeline outage = blind during the incident.

</details>

### Scenario 6. Design a file upload and processing service (images/videos) for millions of users.

<details><summary>Show outline</summary>

- Client asks the API for a **pre-signed S3 URL** and uploads directly to S3 (the API
  never handles the bytes). Multipart upload for large files.
- S3 event -> SQS -> workers (or Step Functions) for virus scan, thumbnails, transcoding.
  Autoscale workers on queue depth (KEDA); spot instances for cost.
- Status in DB (uploaded, processing, ready, failed); client polls or gets a websocket/push.
- Serve via CDN with signed URLs/cookies for private content.
- **What breaks:** huge or malicious files (size limits on the pre-signed URL, content
  type checks); processing backlog (age-of-oldest alert); duplicate S3 events
  (idempotent workers); cost of storage (lifecycle rules to cheaper tiers).

</details>

---

## Follow-up questions interviewers use on every scenario

Practice answering these for each design above:

1. What's the single point of failure?
2. What happens when the cache / queue / DB goes down?
3. Where would you add a cache, and how do you invalidate it?
4. How does this work if traffic grows 10x? 100x?
5. How would you deploy a change to this safely?
6. How do you know it's working? What are your SLOs and alerts?
7. What does this cost, and what would you cut first?
8. How would you make it multi-region? Is it worth it?
9. What's the hardest part to change later?
10. What would you build first if you had two weeks?
