# 07 — Resilience & Scale

### Q1. Retries: how can they make an outage worse, and how do you retry safely?

<details><summary>Show answer</summary>

A dependency slows down -> callers time out and retry -> load on the dependency
doubles or triples -> it gets slower -> more retries. With retries at every layer
(client 3x, gateway 3x, service 3x) one request becomes 27. This is a **retry storm**.

Safe retries:
- **Exponential backoff with jitter** (random spread so clients don't retry in sync).
- **Retry budget:** retries capped at e.g. 10% of requests; beyond that, fail fast.
- **Retry at one layer only**, usually closest to the caller.
- **Only idempotent operations** (GET, or POST with an idempotency key).
- Don't retry on errors that won't change (400, 401, 404).
- **Circuit breaker:** after N failures, stop calling for a cool-down period, then
  test with a few requests (half-open).

</details>

### Q2. Rate limiting: where do you put it and which algorithm?

<details><summary>Show answer</summary>

**Where:** edge/WAF (per IP, crude, protects everything), API gateway / ingress
(per API key or user), service level (per tenant, per expensive operation), and
outbound (don't exceed a third party's limit).

**Algorithms:**
- **Token bucket:** tokens refill at rate R up to burst B; each request takes one.
  Allows bursts, smooth average. Most common.
- **Leaky bucket:** constant outflow rate; smooths bursts.
- **Fixed window:** count per minute; simple; allows 2x burst at window edges.
- **Sliding window:** fixes the edge problem; a bit more state.

**Distributed:** shared counter in Redis (atomic `INCR` with TTL, or a Lua script);
or local limits per instance (limit / N instances), which is approximate but has no
dependency. Return **429** with `Retry-After`.

</details>

### Q3. Load shedding vs rate limiting vs autoscaling: what's the difference?

<details><summary>Show answer</summary>

- **Rate limiting:** per-client fairness ("you've used your quota").
- **Load shedding:** protect the service as a whole when it's overloaded, regardless
  of who's asking: reject early (503) when concurrency, queue time or CPU passes a
  threshold, so the requests you do accept still succeed in time. Shed low-priority
  traffic first (background sync, analytics) before checkout.
- **Autoscaling:** add capacity, but it takes minutes (new nodes, image pulls, warmup).
  Shedding covers the gap; without it, the service can collapse before new capacity arrives.

Without shedding you get **goodput collapse**: the server is 100% busy but every
response arrives after the client already timed out.

</details>

### Q4. Your public API gets a sudden 10x traffic spike. Walk me through what happens and what you'd want in place.

<details><summary>Show answer</summary>

What breaks, roughly in order: pods saturate CPU -> latency rises -> connection pools
exhaust -> DB connections max out -> timeouts -> retries add more load -> errors cascade
to dependent services.

What you want:
- **Edge:** CDN absorbs cacheable traffic; WAF and per-IP limits block abuse/bots.
- **Rate limits** per API key.
- **Load shedding** and **priority** at the service.
- **Autoscaling** with headroom: HPA on a leading metric (RPS/concurrency, not just
  CPU), Karpenter for fast node provisioning, maybe over-provisioning with low-priority
  placeholder pods.
- **Queue** non-urgent work (accept and process later).
- **DB protection:** connection pooler, caching, read replicas.
- **Graceful degradation:** turn off recommendations, show cached results.
- Afterwards: was it legit (marketing launch nobody told you about) or an attack?

</details>

### Q5. What does "blast radius" mean and how do you reduce it?

<details><summary>Show answer</summary>

How much breaks when one thing fails.

Reduce it with: multiple AZs; separate clusters/accounts per environment; cells and
shuffle sharding (each customer mapped to a random subset of nodes, so a poison
customer only hurts the few who share their subset); bulkheads (separate thread/connection
pools per dependency so one slow dependency can't use all of them); progressive
rollouts; feature flags; per-tenant quotas.

</details>

### Q6. How do you set and use SLOs for an architecture decision?

<details><summary>Show answer</summary>

- **SLI:** what you measure (share of requests < 300 ms and not 5xx).
- **SLO:** target (99.9% over 30 days). **Error budget** = 0.1% = ~43 minutes.
- **Availability math:** services called in series multiply: three dependencies at
  99.9% each -> about 99.7% at best. That's why critical paths need redundancy or fewer
  synchronous hops.
- Use the budget to decide: budget left = ship faster; budget burned = freeze risky
  changes, invest in reliability. Alert on **burn rate**, not on single errors.

</details>

### Q7. How does autoscaling interact with the rest of the architecture?

<details><summary>Show answer</summary>

- **More pods = more DB connections** (see 05 Q3).
- **Scale-out lag:** HPA sync + pod startup + node provisioning + app warmup; can be
  minutes. Scale on leading indicators; keep headroom.
- **Thrashing:** scale-up/down oscillation; use stabilization windows.
- **Scale-down** kills pods: needs graceful shutdown and PDBs.
- **Downstream limits:** third-party rate limits, DB, queue partitions (Kafka consumers
  beyond partition count sit idle).
- **Quotas:** account vCPU limits, IPs in subnets (VPC CNI uses a real IP per pod).

</details>

### Q8. What do you monitor to know the architecture is healthy?

<details><summary>Show answer</summary>

- **RED** per service: Rate, Errors, Duration (p50/p95/p99).
- **USE** per resource: Utilization, Saturation, Errors (CPU throttling, memory,
  connection pool usage, disk, network).
- **Dependency-specific:** cache hit ratio and evictions; queue depth and **age of
  oldest message**; consumer lag; replication lag; DB connections; LB 5xx split by
  LB vs target.
- **Golden signals from the user side:** synthetic checks from multiple regions, RUM.
- **Tracing** to see which hop is slow; correlate logs by trace id.

</details>
