# 06 — Multi-Region & Global Traffic

## The picture to draw

```
           Users in EU            Users in US            Users in APAC
                \                     |                      /
                 +---- Global routing layer ----------------+
                 |  DNS (Route 53 latency / geo / failover)  |
                 |  or anycast (Global Accelerator, CDN)     |
                 +-------------------------------------------+
                   |                    |                    |
             eu-west-1             us-east-1           ap-southeast-1
           CDN edge + WAF        CDN edge + WAF        CDN edge + WAF
           ALB -> EKS            ALB -> EKS            ALB -> EKS
           cache (Redis)         cache (Redis)         cache (Redis)
           DB (replica or        DB (primary)          DB (replica or
           regional primary)                           regional primary)
                   \___________ async replication ____________/
```

---

### Q1. Why go multi-region at all? When is it not worth it?

<details><summary>Show answer</summary>

Reasons:
- **Availability:** survive a full region outage (rare, but happens).
- **Latency:** users far from the region pay 150-250 ms per round trip; a page with
  several sequential calls feels slow.
- **Data residency / compliance:** EU data must stay in the EU.
- **Blast radius:** a bad deploy or config in one region doesn't take down everyone.

Costs: roughly 2x infrastructure, cross-region data transfer, much harder data
consistency, more complex deploys and testing, and the team must actually rehearse
failover.

**Not worth it** when multi-AZ in one region already meets the SLO (multi-AZ handles
most real failures), the users are in one geography, or the business can tolerate
hours of downtime in a rare region event. Say this out loud: it shows judgement.

</details>

### Q2. Active-active vs active-passive: explain the trade-offs.

<details><summary>Show answer</summary>

| | Active-passive | Active-active |
|---|---|---|
| Traffic | All in primary; standby idle or minimal | All regions serve traffic |
| Data | One writable primary, async replica in standby | Each region writes, or writes routed to an owner region |
| Failover | Promote standby + switch DNS: minutes | Remove the failed region from routing: seconds |
| RPO | Seconds of async lag can be lost | Depends on data model; conflicts possible |
| Cost | Lower (pilot light / warm standby) | Higher (full capacity everywhere + headroom) |
| Complexity | Moderate | High: conflict resolution, idempotency, global IDs |
| Risk | **Standby that's never tested doesn't work when needed** | Every region must absorb another's load |

**DR tiers** (cheap to expensive): backup & restore (hours) -> pilot light (core data
replicated, compute off) -> warm standby (scaled-down copy running) -> multi-site
active-active.

**Capacity rule:** with N active regions, each must handle its share plus the failed
region's: with 2 regions each runs at <=50% normally.

</details>

### Q3. How do you route users around the world to the nearest healthy region?

<details><summary>Show answer</summary>

**DNS-based (Route 53):**
- **Latency-based:** answers with the region with the lowest measured latency from the
  user's resolver.
- **Geolocation:** by country/continent; for compliance (EU users -> EU).
- **Geoproximity:** by distance with a bias to shift traffic.
- **Weighted:** gradual migration, canary a region.
- **Failover:** primary/secondary with health checks.
- Combine them: latency routing at the top, each region record with a health check,
  failover behind.
- **Limits:** clients and resolvers cache DNS (and some ignore TTLs); the routing is
  based on the **resolver's** location (EDNS Client Subnet helps with public resolvers);
  failover takes TTL + health check time.

**Anycast-based (Global Accelerator, Cloudflare, GCP global LB):**
- Static IPs announced from many edges; users enter the provider's backbone at the
  nearest edge; traffic goes to the nearest healthy region endpoint.
- Failover in seconds, no DNS caching problem, static IPs for allow-listing.

**CDN in front** of everything for static content and edge caching either way.

</details>

### Q4. How do you replicate data across regions? What are the options?

<details><summary>Show answer</summary>

- **Single writer + async read replicas** (Aurora Global Database, cross-region RDS
  replicas): writes go to one region (add ~70-150 ms for remote users' writes), reads
  local. Typical lag about a second; failover promotes a secondary region.
- **Multi-writer with conflict resolution** (DynamoDB Global Tables default mode:
  last-writer-wins; Cassandra): writes local everywhere, concurrent updates to the
  same item conflict and one wins silently. DynamoDB now also offers a multi-region
  strong-consistency mode with higher write latency.
- **Partition data by home region** (user's data lives in their region, "cell" per
  geography): writes are local and conflict-free; cross-region access (a US user
  viewing an EU user's profile) is slower; the routing layer needs to know the home region.
- **Globally consistent DBs** (Spanner, CockroachDB): consensus across regions;
  consistent but each write pays cross-region latency.
- **Object storage:** S3 Cross-Region Replication (async; Replication Time Control
  offers an SLA).

The honest point: **you can't have local-latency writes everywhere AND strong
consistency.** Pick per data type: user profile (home region), product catalog
(single writer, replicated reads), shopping cart (multi-writer, merge), payments
(single writer, strongly consistent).

</details>

### Q5. Walk me through a regional failover. What actually happens and what goes wrong?

<details><summary>Show answer</summary>

1. **Detect:** synthetic checks from several external locations, health checks on the
   regional endpoint, error-rate SLO alerts. Avoid flapping (require N consecutive failures).
2. **Decide:** automated for stateless traffic shifting; often **manual approval for
   promoting the database** because of data loss and split-brain risk.
3. **Shift traffic:** mark the region unhealthy in Route 53 / Global Accelerator, or
   change weights. Watch the surviving region's capacity.
4. **Promote data:** promote the secondary DB; repoint apps (DNS endpoint or config).
5. **Communicate:** status page, incident channel.
6. **Fail back later**, carefully: resync data, then shift gradually.

What goes wrong:
- **The standby can't take the load:** autoscaling is too slow, quotas (vCPU, IPs,
  NAT) too low in the passive region. Pre-scale or keep warm capacity.
- **Hidden dependencies on the failed region:** a global service (IAM-style control
  plane, a CI system, a secrets store, a container registry, DNS zone management)
  only lives in that region.
- **Split brain:** both regions think they're primary and accept writes.
  Use fencing (only one writer token), and stop writes in the old region first.
- **DNS caching:** clients keep hitting the dead region for minutes.
- **Data lost** in the replication lag window; reconciling it afterwards.
- **Never tested:** run game days regularly.

</details>

### Q6. A user in Europe hits your API, which runs only in us-east-1. It's slow. What do you do?

<details><summary>Show answer</summary>

Work from cheapest to most expensive:
1. **Measure where the time goes:** TCP/TLS setup across the Atlantic (~80-90 ms per
   round trip, several round trips), sequential API calls from the frontend, server time.
2. **CDN** for static assets and cacheable API responses at EU edges.
3. **Terminate TLS at the edge** (CDN or Global Accelerator): handshakes happen near
   the user; the edge keeps warm connections to the origin over the provider backbone.
4. **Reduce round trips:** batch API calls, HTTP/2, avoid redirects.
5. **Regional read path:** read replicas + app servers in eu-west-1 for reads; writes
   still go to us-east-1.
6. **Full regional deployment** with home-region data if EU is a big market or
   GDPR requires it.

</details>

### Q7. How do you handle data residency (e.g. GDPR: EU data stays in the EU)?

<details><summary>Show answer</summary>

- Store EU users' personal data only in EU regions: partition by home region.
- Route by geolocation **and** by the user's home region after login (a traveling EU
  user hitting US edge still reads/writes EU data).
- Keep global data (catalog, config) separate from personal data.
- Watch the leaks: logs, backups, analytics pipelines, support tools, and third-party
  SaaS often copy data to the US.
- Encryption with keys in the region (KMS per region).

</details>

### Q8. How do you deploy safely across many regions?

<details><summary>Show answer</summary>

- **Waves:** canary in one small region (or one cell) -> one region -> half -> all,
  with bake time and automated checks between waves.
- Never deploy all regions at once; that turns multi-region into a single point of failure.
- **Same artifact** everywhere (one image digest), region differences only in config.
- GitOps: one ArgoCD per region or ApplicationSets with a cluster generator; promotion
  by changing which version each region's overlay points to.
- Automatic rollback on SLO burn.
- Config changes and feature flags go through the same waves; many global outages
  are config pushes, not code.

</details>

### Q9. What is a cell-based architecture and why do large companies use it?

<details><summary>Show answer</summary>

Split the system into many identical, independent **cells** (each a full stack:
services + data), each serving a subset of customers. A thin **routing layer** maps
customer -> cell.

- **Blast radius:** a bad deploy, poison request or noisy tenant affects one cell's customers.
- **Scaling:** add cells instead of growing one giant cluster; each cell has a known
  max size that you've load-tested.
- **Deploys** go cell by cell.
- **Costs:** the router is critical and must be very simple; migrating customers
  between cells; cross-cell features (global search, analytics) need separate paths.

Regions are a coarse form of cell; cells usually exist inside regions too.

</details>

### Q10. How do you keep global IDs unique and time consistent across regions?

<details><summary>Show answer</summary>

- **IDs:** UUIDv4 (random) or **UUIDv7 / ULID / Snowflake-style** (time-ordered, better
  for index locality). Avoid auto-increment across regions (collisions) unless each
  region has its own range or offset.
- **Time:** clocks drift; NTP / Amazon Time Sync keeps them close but not identical.
  Don't use wall-clock timestamps to order events from different regions;
  last-writer-wins on skewed clocks loses data. Use versions, vector clocks, or a
  single writer per entity.

</details>
