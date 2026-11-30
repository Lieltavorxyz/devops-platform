# 04 — Message Brokers & Queues

### Q1. When do you need a message broker? When is it the wrong choice?

<details><summary>Show answer</summary>

**Use one when:**
- **Decoupling:** the order service shouldn't know or wait for email, analytics, and
  inventory. Publish `OrderPlaced`; consumers subscribe.
- **Absorbing spikes (load leveling):** 10x burst lands in the queue; workers drain at a
  steady rate the DB can handle.
- **Slow or unreliable work:** video transcoding, PDF generation, calling flaky
  third parties. Respond `202 Accepted` and process in the background.
- **Fan-out:** one event, many consumers.
- **Event streaming / replay:** keep an ordered log you can re-read (Kafka) for
  analytics, rebuilding read models, CDC.

**Wrong choice when:** the caller needs the result now (use a synchronous call);
low volume and one consumer (a DB table with `SELECT ... FOR UPDATE SKIP LOCKED`
works fine); the team can't operate it (async systems are harder to debug).

</details>

### Q2. Queue vs pub/sub vs log (SQS vs SNS vs Kafka vs RabbitMQ).

<details><summary>Show answer</summary>

| | Model | Ordering | Retention / replay | Typical use |
|---|---|---|---|---|
| **SQS Standard** | Queue, competing consumers | Best effort | Until consumed (max 14 days), no replay | Background jobs, simple decoupling, serverless |
| **SQS FIFO** | Queue | Strict per message group | Same | Ordered per entity (per order id) at lower throughput |
| **SNS / EventBridge** | Pub/sub push | None (SNS FIFO exists) | No | Fan-out to many queues/Lambdas, routing by rules |
| **RabbitMQ** | Broker with exchanges and queues | Per queue | Until acked (streams add replay) | Complex routing, RPC patterns, per-message acks |
| **Kafka / Kinesis** | Partitioned append-only log | Strict **per partition** | Time/size-based retention; consumers track offsets; replay anytime | High-throughput events, streaming, CDC, many independent consumers |

Common AWS pattern: **SNS -> multiple SQS queues** (fan-out with buffering per consumer).

</details>

### Q3. Explain at-most-once, at-least-once, exactly-once.

<details><summary>Show answer</summary>

- **At-most-once:** ack before processing. Crash = message lost. Only for metrics you can lose.
- **At-least-once:** ack after processing. Crash after processing but before ack =
  message delivered again. **This is the default for almost every system.**
- **Exactly-once:** end-to-end it's really "at-least-once delivery + idempotent
  processing". Kafka has exactly-once semantics *within Kafka* (idempotent producer
  + transactions for read-process-write between topics), but the moment you call an
  external API or DB, you need idempotency yourself.

**So the senior answer is: assume duplicates and make consumers idempotent.**

</details>

### Q4. How do you make a consumer idempotent?

<details><summary>Show answer</summary>

- **Idempotency key / message id:** store processed ids in a table with a unique
  constraint; insert the id **in the same DB transaction** as the business change.
  If the insert conflicts, skip.
- **Natural idempotency:** `SET status = 'shipped'` is idempotent; `balance = balance - 10` is not.
- **Upserts with version checks:** only apply if `event.version > row.version`.
- **External calls:** pass an idempotency key to the provider (payment APIs support this).

</details>

### Q5. How do you publish an event reliably when you also write to the DB? (Dual-write problem)

<details><summary>Show answer</summary>

Problem: `INSERT order; publish OrderPlaced`. If the process crashes between the two,
the DB has the order but no event was sent (or the reverse if you publish first).

**Transactional outbox:** in the same DB transaction, insert the order **and** a row
in an `outbox` table. A separate relay (poller or CDC like Debezium) reads the outbox
and publishes, marking rows sent. Delivery is at-least-once, so consumers must be
idempotent.

Alternative: **CDC** directly from the DB's change log (no outbox table, but events
mirror table structure rather than domain events).

</details>

### Q6. Ordering: how do you guarantee messages for the same entity are processed in order?

<details><summary>Show answer</summary>

- **Kafka:** partition by key (`order_id`). All messages with the same key go to the
  same partition, which is consumed by one consumer in the group at a time -> ordered.
  Global ordering across all keys = one partition = no parallelism.
- **SQS FIFO:** `MessageGroupId = order_id`; ordered within the group, parallel across groups.
- **Things that break ordering:** retries that re-queue a message behind newer ones;
  increasing partition count (keys remap to different partitions); producers retrying
  without idempotence (enable `enable.idempotence=true`); multiple producers for one key.
- Often better: **design consumers to tolerate disorder** using versions or timestamps
  ("ignore events older than what I already have").

</details>

### Q7. What is a dead-letter queue and how should it be operated?

<details><summary>Show answer</summary>

After N failed attempts (SQS `maxReceiveCount` in the redrive policy) a message moves
to a DLQ instead of blocking or looping forever (the "poison message").

Operating it:
- **Alert on DLQ depth > 0.** A DLQ nobody watches is just a slower way to lose data.
- Store enough context (error, attempt count, original timestamp).
- **Redrive** tooling to replay after fixing the bug; consumers must be idempotent.
- Distinguish **transient** errors (retry with backoff) from **permanent** ones
  (validation error: straight to DLQ, don't waste retries).

</details>

### Q8. What is backpressure and what happens without it?

<details><summary>Show answer</summary>

Producers outpace consumers. Without backpressure the queue grows without limit:
latency grows (messages wait hours), memory/disk fills, and eventually the broker or
consumers fall over.

Handle it:
- **Monitor lag / queue depth and age of oldest message** (more useful than depth).
- **Autoscale consumers on lag** (KEDA on SQS depth or Kafka consumer lag).
  But capped by the downstream: 100 more consumers just move the bottleneck to the DB.
- **Bound the queue** and reject / shed at the producer when full (return 429/503).
- **Prioritize:** separate queues for critical vs. bulk work.
- Kafka retention: if consumers fall behind longer than retention, **data is deleted
  before it's read**.

</details>

### Q9. Kafka operational struggles: what goes wrong in production?

<details><summary>Show answer</summary>

- **Consumer group rebalances:** a consumer takes too long between polls
  (`max.poll.interval.ms`), gets kicked, the group rebalances, processing stops for
  everyone, the slow consumer rejoins, repeat. Fix: smaller batches, faster
  processing, cooperative sticky assignor, static membership.
- **Partition count:** caps parallelism (max one consumer per partition per group);
  hard to reduce; increasing it reshuffles keys.
- **Durability settings:** `acks=all` + `min.insync.replicas=2` + replication factor 3,
  or you can lose acknowledged writes when a broker dies.
- **Hot partitions** from skewed keys.
- **Disk:** retention x throughput sizing; a full broker disk is an outage.
- **Lag monitoring** per partition (Burrow, exporter metrics).
- Running it yourself is a lot of work; managed (MSK, Confluent) is usually worth it.

</details>

### Q10. SQS visibility timeout: explain it and the classic bug.

<details><summary>Show answer</summary>

When a consumer receives a message it becomes invisible for the visibility timeout
(default 30 s). If the consumer deletes it before then, it's done. If not, it becomes
visible again and another consumer gets it.

**Classic bug:** processing takes 45 s, timeout is 30 s -> a second consumer picks it
up while the first is still working -> duplicates, and both may end up in the DLQ.
Fix: set the timeout above worst-case processing time, or extend it with
`ChangeMessageVisibility` as a heartbeat. Also use long polling (`WaitTimeSeconds`
up to 20) to cut empty receives and cost.

</details>

### Q11. Saga pattern: how do you do a "transaction" across services?

<details><summary>Show answer</summary>

No distributed transaction across order, payment, and inventory services. Instead a
sequence of local transactions, each with a **compensating action** if a later step fails
(payment failed -> release reserved inventory -> cancel order).

- **Choreography:** each service reacts to events. Simple for 2-3 steps, hard to follow beyond.
- **Orchestration:** a coordinator (Step Functions, Temporal) drives the steps and
  compensations. Easier to see and debug.
- Users see intermediate states ("pending"), so the UX must allow it.

</details>
