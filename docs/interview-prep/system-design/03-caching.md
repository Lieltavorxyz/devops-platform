# 03 — Caching

"There are only two hard things in computer science: cache invalidation and naming
things." Expect to be asked where you'd cache, how you'd invalidate, and what goes
wrong.

## Where caches live

```
Browser cache -> CDN edge -> API gateway / reverse proxy cache -> app in-memory cache
  -> distributed cache (Redis / Memcached) -> DB buffer pool -> disk page cache
```

Each layer closer to the user is faster and cheaper per request but harder to
invalidate and more likely to serve stale data.

---

### Q1. When should you add a cache, and when shouldn't you?

<details><summary>Show answer</summary>

**Add one when:** reads greatly outnumber writes; the same data is read repeatedly;
the source is slow or expensive (complex query, third-party API, rendering); slightly
stale data is acceptable.

**Don't when:** data changes constantly and must be exact (account balance at
payment time); every request is unique (low hit ratio); the DB is fine and you're
adding complexity for nothing. Measure first: fix the slow query or add an index
before adding Redis.

A cache is also a **new dependency that can fail** and a **second copy of the truth**
that can be wrong.

</details>

### Q2. Explain cache-aside, read-through, write-through, write-behind.

<details><summary>Show answer</summary>

- **Cache-aside (lazy loading):** app checks cache; on miss reads DB and writes to
  cache with a TTL. On write, update DB then **delete** the cache key. Most common.
  Only requested data gets cached. First request after a miss is slow.
- **Read-through:** cache library loads from DB itself on miss. Same idea, logic in the cache layer.
- **Write-through:** writes go to cache and DB synchronously. Cache always fresh; writes slower; caches data that may never be read.
- **Write-behind (write-back):** write to cache, flush to DB asynchronously. Fast writes; **risk of data loss** if the cache dies before flushing. Rarely right for important data.

**Why delete instead of update on write?** Two concurrent writers can update the cache
in the opposite order to the DB and leave it permanently wrong. Deleting means the
next read loads the current value.

</details>

### Q3. How do you invalidate a cache?

<details><summary>Show answer</summary>

- **TTL:** simplest; bounded staleness. Pick based on how stale is OK (seconds for
  prices, hours for product descriptions).
- **Explicit delete on write:** delete the key when the source changes.
- **Event-driven:** DB change stream / CDC (Debezium) or domain events publish
  "product 42 changed" -> consumers delete keys. Decouples writers from cache knowledge.
- **Versioned keys:** `product:42:v17`. Bump the version; old keys just expire. Great
  for CDN assets (`app.3f9a2c.js` with hashed filenames, cache forever).
- **CDN purge API:** for HTML and API responses; purges take seconds to propagate
  and are often rate-limited, so don't build a design that needs thousands per second.

**Struggle:** race between "delete key" and a concurrent reader that loaded the old
value just before the write and puts it back after the delete. Mitigations: short TTL
as a safety net, delayed double-delete, or versioning.

</details>

### Q4. What is a cache stampede (thundering herd) and how do you prevent it?

<details><summary>Show answer</summary>

A popular key expires; thousands of requests miss at once and all hit the DB, which
falls over; the cache never gets refilled because the DB is down.

Prevent:
- **Request coalescing / single-flight:** only one request rebuilds the key; others
  wait for it or get the stale value. (A lock in Redis with `SET key NX PX`.)
- **Serve stale while revalidating:** keep the old value and refresh in the background
  (`stale-while-revalidate` on CDNs).
- **Jittered TTLs:** `ttl = 300 + random(0, 60)` so keys loaded together don't expire together.
- **Probabilistic early refresh:** refresh slightly before expiry with increasing
  probability as expiry approaches.
- **Warm the cache** before sending traffic (after a deploy or a cache cluster restart).

</details>

### Q5. Redis went down. What happens to your system?

<details><summary>Show answer</summary>

This is the real question behind "do you understand caching". If the cache is
holding up the DB, losing it means the full read load hits the DB, which may not
survive (cache hit ratio 95% -> DB sees 20x its usual load).

Design for it:
- Know your **DB headroom** without the cache. Load-test it.
- **Circuit breaker** around the cache: on failure, fall through to DB but with a
  **concurrency limit**, and shed or degrade the rest (serve defaults, hide
  non-critical widgets).
- **Replicas + automatic failover** (Redis Sentinel, ElastiCache Multi-AZ, Redis Cluster).
- **Bring it back gradually:** an empty cache after recovery is another stampede.
- Never store the only copy of important data in a cache unless it's configured and
  operated as a database (persistence, backups).

</details>

### Q6. What's a hot key and how do you handle it?

<details><summary>Show answer</summary>

One key gets a huge share of traffic (a celebrity's profile, a flash-sale product).
In a sharded cache it lives on one node, which saturates its CPU or network while
the others idle.

Fixes:
- **Local in-process cache** for a few seconds in front of Redis (absorbs most reads).
- **Replicate the key:** `product:42#1`..`#N`, read a random suffix.
- **Read replicas** for the cache shard.
- Detect it: Redis `--hotkeys` / `OBJECT FREQ` with LFU policy, per-key metrics in the client.

</details>

### Q7. Cache penetration: requests for keys that don't exist. What's the risk?

<details><summary>Show answer</summary>

Requests for IDs that don't exist always miss the cache and always hit the DB.
An attacker (or a bug) can bypass the cache entirely.

- **Negative caching:** cache "not found" with a short TTL.
- **Bloom filter** of existing IDs in front of the DB.
- Input validation and rate limiting per client.

</details>

### Q8. How do you cache at the CDN for an API or a dynamic site?

<details><summary>Show answer</summary>

- Static assets: hashed filenames + `Cache-Control: public, max-age=31536000, immutable`.
- `index.html`: `no-cache` (revalidate each time) so new deploys show up immediately.
- API responses: `Cache-Control: public, s-maxage=60, stale-while-revalidate=30`
  for public data; `private` or `no-store` for anything user-specific.
- **Cache key design:** include only what changes the response (path, some query
  params, `Accept-Language` if localized). Including all headers/cookies -> hit ratio
  near zero. Forgetting one -> users see each other's content.
- **Biggest risk:** caching a personalized or authenticated response publicly
  (one user's data shown to others). Default to not caching anything with
  `Authorization` or session cookies.

</details>

### Q9. Redis eviction policies and memory: what do you configure?

<details><summary>Show answer</summary>

- `maxmemory` set below the instance's memory (leave room for fork-based snapshots
  and replication buffers).
- Policy: `allkeys-lru` or `allkeys-lfu` for a pure cache; `volatile-*` only evicts
  keys with a TTL; `noeviction` returns errors when full (right for a queue or a
  primary datastore, wrong for a cache).
- Watch: evictions/s, hit ratio, memory fragmentation, latency, connected clients.
- Avoid big keys (multi-MB values, huge hashes) and `KEYS *` in production: Redis is
  single-threaded for commands, so one slow command blocks everyone. Use `SCAN`.

</details>

### Q10. How do you keep cache and DB consistent across regions?

<details><summary>Show answer</summary>

You mostly don't get strong consistency; you choose bounded staleness.

- Per-region caches invalidated by events replicated across regions (or CDC from the
  replicated DB in each region).
- Short TTLs as the backstop.
- Read-your-own-writes: after a user writes, route their reads to the primary (or
  bypass cache) for a few seconds, e.g. with a cookie flag.
- Avoid globally replicated caches for data that must be exact.

</details>
