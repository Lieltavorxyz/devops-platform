# 05 — Databases & Consistency

### Q1. Your Postgres primary is at 90% CPU. What are your options, in order?

<details><summary>Show answer</summary>

Cheapest and safest first:
1. **Find the queries.** `pg_stat_statements`, Performance Insights. Usually a few
   queries dominate. Add an index, fix an N+1, remove a `SELECT *` on a wide table.
2. **Connection pooling** (PgBouncer, RDS Proxy) if the CPU goes to connection churn.
3. **Cache** hot reads (see 03).
4. **Read replicas** for read traffic that tolerates lag.
5. **Vertical scale** (bigger instance): minutes of work, often the right call.
6. **Move workloads out:** analytics to a warehouse, search to OpenSearch, queues out of the DB.
7. **Partition** big tables (by time is common).
8. **Shard** only when a single primary truly can't hold the writes. It's a one-way door.

</details>

### Q2. Read replicas: what are the struggles?

<details><summary>Show answer</summary>

- **Replication lag:** user writes, then reads from a replica, and doesn't see their
  own write. Fix: read-your-writes routing (read from primary for N seconds after a
  write, or for that session), or check the replica's replay position.
- Lag spikes under heavy write load or long queries on the replica (query conflicts).
- **Failover:** promoting a replica with async replication can lose the last
  transactions (RPO > 0). Applications must reconnect (DNS endpoint change; cached
  DNS in JVMs is a classic issue).
- Replicas don't help write throughput at all.

</details>

### Q3. Why can't a database handle 10,000 connections, and what do you do?

<details><summary>Show answer</summary>

Postgres uses a process per connection: memory per connection, context switching,
lock contention. Performance usually peaks at a few hundred active connections.

With 200 pods x a pool of 20 = 4,000 connections, you're in trouble even if most are idle.

- **PgBouncer / RDS Proxy** in transaction pooling mode: thousands of client
  connections multiplexed onto tens of DB connections. Caveat: session features
  (prepared statements in older setups, `SET`, advisory locks) behave differently.
- **Right-size app pools.** Total = pods x pool size; autoscaling pods silently
  multiplies DB connections. Many teams' "DB outage" is really an HPA scale-out.

</details>

### Q4. How does sharding work and what problems does it create?

<details><summary>Show answer</summary>

Split data across multiple databases by a shard key (`tenant_id`, `user_id`).

- **Strategies:** hash (even spread, range queries hard), range (good for ranges,
  hot spots on recent data), directory/lookup (flexible, the lookup is a dependency).
- **Problems:** cross-shard queries and joins; cross-shard transactions; rebalancing
  when a shard is full; hot tenants; every operational task x N shards; choosing the
  wrong key is very expensive to undo.
- **Alternatives first:** vertical scale, read replicas, partitioning, or a
  distributed SQL DB (Aurora Limitless, CockroachDB, Spanner, Vitess for MySQL).

</details>

### Q5. Explain CAP and PACELC in a way that's actually useful.

<details><summary>Show answer</summary>

**CAP:** during a network **partition** you must choose: refuse some requests to stay
**consistent** (CP) or keep answering and risk stale/conflicting data (AP). Without a
partition you can have both. Partitions are not optional in distributed systems.

**PACELC** adds the everyday case: **Else** (no partition) you trade **Latency** vs
**Consistency**. Synchronous replication to another region = consistent but every
write waits ~70+ ms. Async = fast, but a failover can lose recent writes.

Examples: a payments ledger chooses consistency; a "likes" counter or shopping-cart
view chooses availability.

</details>

### Q6. How do you do a zero-downtime schema migration?

<details><summary>Show answer</summary>

**Expand / contract** (parallel change):
1. **Expand:** add the new column/table, nullable, no code uses it yet. Backward compatible.
2. Deploy code that **writes both** old and new.
3. **Backfill** existing rows in small batches (avoid long locks and replication lag).
4. Deploy code that **reads new**.
5. Stop writing old.
6. **Contract:** drop the old column in a later release.

Watch out: `ALTER TABLE` operations that rewrite the table or take an exclusive lock
(adding a column with a volatile default, changing a type, creating an index without
`CONCURRENTLY`). Old and new app versions run side by side during a rolling deploy,
so every migration must work with both.

</details>

### Q7. SQL vs NoSQL: how do you choose?

<details><summary>Show answer</summary>

- **Relational (Postgres, MySQL):** default choice. Transactions, joins, constraints,
  flexible queries. Scales further than most people think.
- **Key-value / wide column (DynamoDB, Cassandra):** known access patterns at massive
  scale, predictable latency, easy horizontal scale. You design tables around queries;
  ad-hoc queries are painful; hot partitions are the main failure mode.
- **Document (MongoDB):** flexible schema, nested data read together.
- **Search (OpenSearch), time series (Prometheus, Timestream), graph** for their specific jobs.

Senior answer: start with Postgres unless you have a concrete reason, and name it.

</details>

### Q8. What are RPO and RTO, and how do backup strategies map to them?

<details><summary>Show answer</summary>

- **RPO** (Recovery Point Objective): how much data you can lose (time).
- **RTO** (Recovery Time Objective): how long until you're back.

| Strategy | RPO | RTO |
|---|---|---|
| Nightly snapshot | up to 24 h | hours |
| Snapshots + WAL / point-in-time recovery | minutes | hours (restore time grows with size) |
| Async replica, promote on failure | seconds | minutes |
| Synchronous replica (Multi-AZ) | ~0 | 1-2 min failover |
| Multi-region active-active | ~0-seconds | ~0 |

**Untested backups are not backups.** Schedule restore drills and time them.

</details>
