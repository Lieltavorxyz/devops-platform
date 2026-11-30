# 02 — Load Balancing

### Q1. Why do we need a load balancer, and where do you put them?

<details><summary>Show answer</summary>

Jobs: spread load, hide individual servers (one stable endpoint), remove unhealthy
servers, terminate TLS, enable zero-downtime deploys (drain old, add new).

Layers where load balancing happens:
- **Global:** DNS (Route 53 latency/geo/weighted), anycast (Global Accelerator, Cloudflare).
- **Regional edge:** ALB / NLB / cloud LB.
- **In-cluster:** Ingress / Gateway API controller, Kubernetes Service (kube-proxy / eBPF).
- **Service-to-service:** mesh sidecars (Envoy) or client-side (gRPC).
- **Data tier:** read replicas behind a proxy (RDS Proxy, PgBouncer, ProxySQL).

</details>

### Q2. ALB vs NLB: when do you pick each?

<details><summary>Show answer</summary>

| | ALB (L7) | NLB (L4) |
|---|---|---|
| Routes by | host, path, headers, query, method | IP + port |
| Protocols | HTTP/1.1, HTTP/2, gRPC, WebSocket | TCP, UDP, TLS |
| Static IP | No (use Global Accelerator in front) | Yes, one per AZ, or Elastic IP |
| Client IP | `X-Forwarded-For` | Preserved, or PROXY protocol v2 |
| Latency / scale | Scales gradually; very sudden spikes may need pre-warming | Handles sudden spikes, very low latency |
| Extras | WAF, OIDC/Cognito auth, redirects, fixed responses | TLS passthrough, PrivateLink endpoint services |

Pick **ALB** for web/APIs where you want path routing and WAF. Pick **NLB** for
non-HTTP (databases, MQTT, game servers), static IPs for allow-listing, PrivateLink,
or extreme connection counts.

</details>

### Q3. Explain load balancing algorithms and when each is bad.

<details><summary>Show answer</summary>

- **Round robin:** simple. Bad when requests vary a lot in cost or servers differ in size.
- **Least outstanding requests / least connections:** sends to the least busy.
  Good for uneven request cost (ALB supports LOR). Can pile onto a fast-failing
  server (it "finishes" requests quickly by erroring).
- **Weighted:** for mixed instance sizes or canaries (90/10).
- **Hash-based / consistent hashing:** same key -> same backend. Good for caches and
  sticky behaviour; adding/removing a node moves only ~1/N of keys. Hot keys still
  overload one node.
- **Random with two choices (P2C):** pick two random backends, send to the less loaded.
  Used by Envoy; near-optimal with little coordination.

</details>

### Q4. How do health checks work, and how do they go wrong?

<details><summary>Show answer</summary>

LB probes each target (e.g. `GET /healthz` every 10 s; healthy after N passes,
unhealthy after M failures).

What goes wrong:
- **Too shallow:** `/healthz` returns 200 while the app can't reach the DB -> traffic
  goes to broken pods.
- **Too deep:** health check calls the DB; the DB has a blip; **every** target fails
  at once; LB has no healthy targets. (Many LBs then "fail open" and send to all.)
  Rule: liveness = "is this process stuck?" (no dependencies), readiness = "can I
  serve?" (may check critical local dependencies, carefully).
- **Kubernetes vs LB mismatch:** pod is Ready in k8s, but the ALB target is still in
  `initial` state; or the reverse during shutdown.
- **Thresholds too slow:** 3 failures x 30 s = 90 s of errors before removal.

</details>

### Q5. How do you deploy without dropping requests? (Connection draining)

<details><summary>Show answer</summary>

The race: Kubernetes sends SIGTERM to the pod **at the same time** as it removes it
from endpoints. The LB / kube-proxy may still send it traffic for a few seconds.

Fix:
1. `preStop` hook with a short sleep (5-15 s) so the pod keeps serving while
   endpoints update.
2. App handles SIGTERM: stop accepting new connections, finish in-flight, then exit.
3. `terminationGracePeriodSeconds` > preStop + drain time.
4. LB **deregistration delay** (ALB default 300 s, often lowered to 30-60 s) so the
   LB stops new requests but lets in-flight finish.
5. With AWS LB Controller, use pod readiness gates so new pods aren't marked Ready
   until the ALB sees them healthy.
6. PodDisruptionBudgets so drains don't take too many at once.

</details>

### Q6. Sticky sessions: when are they OK and what are the problems?

<details><summary>Show answer</summary>

Sticky sessions (cookie or IP affinity) send a user to the same backend.

- **OK for:** legacy apps with in-memory session, WebSocket reconnects, warm local caches.
- **Problems:** uneven load (a few heavy users on one node); losing a node loses its
  sessions; scaling out doesn't help existing users; deploys are harder.
- **Better:** stateless services with session in Redis / a DB / a signed token (JWT).

</details>

### Q7. WebSockets and long-lived connections through a load balancer: what's hard?

<details><summary>Show answer</summary>

- Idle timeouts: the LB closes quiet connections (ALB default 60 s) -> send pings/heartbeats.
- **Uneven load after scale-out:** existing connections stay on old nodes; new nodes get
  only new connections. Need periodic reconnect or connection-count-aware balancing.
- **Deploys:** every pod restart disconnects thousands of clients at once ->
  reconnect storm. Use jittered client reconnect with backoff, and roll slowly.
- State: who is connected where? Use pub/sub (Redis, NATS) to fan out messages to
  whichever node holds the connection.
- File descriptor and memory limits per node; conntrack table size.

</details>

### Q8. One backend is getting 3x the traffic of the others. Why?

<details><summary>Show answer</summary>

- **Long-lived connections + L4:** HTTP/2 / gRPC / keep-alive clients pinned to one
  pod (the most common cause). Fix: L7 balancing or `max connection age`.
- **Cross-zone load balancing off** (NLB default) with unequal targets per AZ:
  each AZ gets an equal share regardless of how many targets it has.
- **Hash-based routing** with a hot key.
- **Sticky sessions** with a few heavy users.
- **externalTrafficPolicy: Local** with uneven pod spread across nodes.
- **DNS caching** clients that resolved once and stuck to one IP.
- A newly started pod getting a burst before it's warm (use slow-start mode).

</details>

### Q9. Gateway API vs Ingress: why are teams moving?

<details><summary>Show answer</summary>

- **Ingress** is one resource with a small common spec; everything else (rewrites,
  timeouts, canary weights) lives in controller-specific annotations, so configs
  aren't portable and app teams and platform teams edit the same object.
- **Gateway API** splits roles: `GatewayClass` (infra provider), `Gateway` (platform
  team: listeners, TLS, which namespaces may attach), `HTTPRoute`/`GRPCRoute` (app
  teams). Traffic splitting, header matching and cross-namespace references are in
  the spec.
- The ingress-nginx project has been retired, so many teams are migrating now.
  Migration approach: run both side by side, move hostnames one at a time with DNS
  weights, compare metrics, then cut over.

</details>
