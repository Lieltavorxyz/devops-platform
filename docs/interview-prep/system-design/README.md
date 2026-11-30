# System Design & Architecture: Interview Question Bank

For DevOps / platform / SRE interviews. Every question has a model answer hidden
under a "Show answer" toggle: say your answer out loud first, then open it.

## Files

| # | Topic | What interviewers are really testing |
|---|-------|--------------------------------------|
| 00 | [Answer framework](00-framework.md) | Can you structure an open question and talk trade-offs |
| 01 | [Network flow](01-network-flow.md) | Do you know every hop a request takes, and where it breaks |
| 02 | [Load balancing](02-load-balancing.md) | L4 vs L7, health checks, draining, sticky sessions, client IP |
| 03 | [Caching](03-caching.md) | Where to cache, invalidation, stampedes, consistency |
| 04 | [Message brokers & queues](04-message-brokers.md) | When async is right, delivery guarantees, ordering, backpressure |
| 05 | [Databases & consistency](05-databases-consistency.md) | Replication, sharding, CAP/PACELC, connection limits |
| 06 | [Multi-region & global traffic](06-multi-region-global-traffic.md) | Routing users worldwide, failover, data replication, DR tiers |
| 07 | [Resilience & scale](07-resilience-and-scale.md) | Timeouts, retries, rate limiting, load shedding, blast radius |
| 08 | [Full design scenarios](08-design-scenarios.md) | Put it all together in a 45-minute mock |

## Every answer should have four parts

1. **Problem**: what are we solving, for whom, at what scale.
2. **Design**: the components and how a request flows through them.
3. **Trade-offs**: what you gave up and why that's acceptable here.
4. **What breaks**: the failure modes you've seen or would expect, and how you'd detect and handle them.

Part 4 is what separates a senior answer. Interviewers ask "what are the struggles
with X?" because anyone can describe X from a blog post; only people who've run it
know how it fails.

## Two-week plan (about 1 hour a day)

| Day | Do |
|-----|----|
| 1 | 00 framework + 01 network flow. Draw the request path from memory on paper. |
| 2 | 02 load balancing |
| 3 | 03 caching |
| 4 | 04 message brokers |
| 5 | 05 databases |
| 6 | 06 multi-region (part 1: routing) |
| 7 | 06 multi-region (part 2: data + DR). Review days 1-6: answer only the questions you rated weak. |
| 8 | 07 resilience |
| 9 | 08 scenario 1 + 2, timed (45 min each), out loud |
| 10 | 08 scenario 3 + 4 |
| 11 | 08 scenario 5 + 6 |
| 12 | Redo the 10 questions you found hardest |
| 13 | Mock with a friend, or record yourself answering 3 random questions |
| 14 | Write your own "war stories" list (see 00) and rehearse them |

## Related pages on the platform

- `/knowledge/request-flow`, `/knowledge/networking`, `/knowledge/advanced-networking`
- `/knowledge/multi-region`, `/knowledge/database-scaling`
- `/knowledge/autoscaling`, `/knowledge/service-mesh`, `/knowledge/sre`
- `/interview` (Multi-Region and Networking categories)
