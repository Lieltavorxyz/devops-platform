# 00 — Answer Framework

## The 45-minute shape

| Minutes | Step | Say things like |
|---------|------|-----------------|
| 0-5 | **Clarify requirements** | "Who are the users, where are they, how many? Read-heavy or write-heavy? What happens if it's down for 5 minutes? Is losing a write acceptable?" |
| 5-10 | **Estimate** | "10M daily users, about 100 requests each = 1B/day = ~12k req/s average, plan for 3-5x peak, so ~50k req/s." |
| 10-25 | **High-level design** | Draw client -> DNS -> CDN -> LB -> services -> cache -> DB -> queue -> workers. Walk one request through it. |
| 25-40 | **Deep dive** | Pick the hardest part (data, consistency, hot spots) or let the interviewer pick. |
| 40-45 | **Failure modes and operations** | "Here's what breaks first, how we'd see it, and what I'd do." Mention monitoring, SLOs, rollout, cost. |

## Non-functional requirements checklist

Ask about, or state assumptions for, each:

- **Scale**: users, req/s, data size, growth
- **Latency**: p50 / p99 targets, and where users are
- **Availability**: SLO (99.9% = 43 min/month down; 99.99% = 4.3 min/month)
- **Durability / RPO**: how much data can we lose
- **Recovery / RTO**: how long can we be down
- **Consistency**: must every read see the latest write
- **Security / compliance**: data residency (GDPR), PII, encryption
- **Cost**: is this a startup or a bank

## Numbers worth knowing

| Thing | Rough value |
|-------|-------------|
| Seconds in a day | ~86,400 (~10^5) |
| 1M requests/day | ~12 req/s |
| Memory read | ~100 ns |
| SSD random read | ~100 µs |
| Same-AZ network round trip | <1 ms |
| Cross-AZ round trip | ~1-2 ms |
| US East <-> US West | ~60-70 ms |
| US East <-> Europe | ~80-90 ms |
| US <-> Asia / Australia | ~150-250 ms |
| TCP + TLS 1.3 setup | 2 round trips (1 TCP + 1 TLS) before the first byte of the request |
| One Postgres primary | thousands of writes/s, tens of thousands of simple reads/s (depends heavily on hardware and query) |
| One Redis node | ~100k+ simple ops/s |
| One Kafka partition | ~tens of MB/s |

**Little's Law**: concurrent requests = arrival rate x latency.
At 1,000 req/s and 200 ms latency you have 200 requests in flight. If latency
goes to 2 s you suddenly need 2,000 workers/connections: this is why slow
dependencies take systems down.

## Phrases that show seniority

- "It depends on X; if X is true I'd do A, otherwise B." Then pick one.
- "The simplest thing that works here is... I'd only add Y when Z happens."
- "The failure mode I'd worry about is..."
- "I'd measure that before optimising it."
- "That's a one-way door, so I'd spend more time on it." (DB choice, data model, region layout.)

## Build your war-stories list

Interviewers will ask "tell me about a time...". For each, have 2 minutes ready:
situation, what you did, what you learned, what you'd do differently.

- An outage you handled (detection, mitigation, root cause, follow-ups)
- A migration you led (zero-downtime, rollback plan)
- A performance problem you found (how you measured it)
- A cost reduction (numbers)
- A design you pushed back on (and why)
- A time caching / a queue / a load balancer surprised you
