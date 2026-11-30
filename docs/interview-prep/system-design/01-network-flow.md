# 01 — Network Flow

The single most common DevOps system question is some version of "what happens
when a user opens our site?". Know this path cold.

```
Browser
  -> DNS: stub resolver -> recursive resolver -> root -> TLD -> authoritative (Route 53)
  -> TCP handshake (SYN, SYN-ACK, ACK) to the edge IP
  -> TLS handshake (SNI says which hostname; cert validated)
  -> CDN / edge (CloudFront, Cloudflare): cache hit? return. Miss? continue.
  -> WAF (rules, bot control, rate limits)
  -> Load balancer (ALB / NLB) in the region
  -> Ingress controller / Gateway (in the cluster) or target group directly to pods
  -> Kubernetes Service -> kube-proxy / eBPF -> Pod
  -> App -> cache / DB / other services / queue
  <- response back the same way (LB keeps the connection mapping)
```

---

### Q1. Walk me through what happens when a user types `https://shop.example.com` and hits enter.

<details><summary>Show answer</summary>

1. **DNS.** Browser and OS cache first. Then the configured recursive resolver
   (ISP, 1.1.1.1, or the VPC resolver). On a miss it asks a root server -> `.com`
   TLD server -> the authoritative server for `example.com` (e.g. Route 53). The
   answer could be a CNAME to a CDN, which resolves to an edge IP near the user.
   TTLs control how long each step is cached.
2. **TCP.** Three-way handshake to that IP: 1 round trip.
3. **TLS.** Client Hello includes SNI (the hostname) so the edge picks the right
   certificate. TLS 1.3 is 1 round trip. The browser validates the cert chain.
   HTTP/2 or HTTP/3 is negotiated via ALPN.
4. **Edge / CDN.** If the response is cacheable and cached, served from the edge.
   Otherwise the edge opens (or reuses) a connection to the origin.
5. **WAF** inspects and blocks bad requests.
6. **Load balancer** in the region terminates TLS (or passes through), picks a
   healthy target, adds `X-Forwarded-For` / `X-Forwarded-Proto`.
7. **Ingress / Gateway** routes by host and path to a Kubernetes Service.
8. **Service** is a virtual IP; kube-proxy (iptables/nftables/IPVS) or an eBPF CNI
   translates it to a pod IP. With AWS LB Controller in IP mode, the ALB can send
   straight to pod IPs, skipping this hop.
9. **The app** handles it: maybe a cache lookup, a DB query, a call to another
   service, or publishing an event.
10. **Response** goes back through the same connections. Browser parses HTML,
    fetches JS/CSS/images (mostly from CDN cache).

**Senior add-ons:** mention timeouts at each layer, where TLS is terminated (and
re-encrypted?), where client IP is preserved, connection reuse (keep-alive,
HTTP/2 multiplexing), and that the first visit pays DNS + TCP + TLS but repeat
visits mostly don't.

</details>

### Q2. A user says "the site is slow". How do you figure out which hop is slow?

<details><summary>Show answer</summary>

- `curl -w` timing breakdown: `time_namelookup` (DNS), `time_connect` (TCP),
  `time_appconnect` (TLS), `time_starttransfer` (TTFB = server time + network),
  `time_total`.
  ```
  curl -o /dev/null -s -w 'dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total}\n' https://shop.example.com/
  ```
- Is it one user / region / ISP, or everyone? Check RUM (real user monitoring) and
  synthetic checks from several regions.
- CDN: cache hit ratio dropped? `x-cache` / `cf-cache-status` headers.
- LB metrics: `TargetResponseTime` vs. total; 5xx from the LB vs. from targets;
  surge queue / rejected connections.
- App: traces (OpenTelemetry) show which span is slow: DB, cache, downstream call.
- Infra: CPU throttling (limits too low), GC pauses, connection pool exhaustion,
  DNS (conntrack race, ndots:5 causing several lookups per call).

**Where it hurts:** "slow" is often one dependency at p99, not the average.
Always look at percentiles, not means.

</details>

### Q3. Where does the client's real IP get lost, and how do you keep it?

<details><summary>Show answer</summary>

Every proxy that terminates the TCP connection replaces the source IP with its own.

- **L7 (ALB, CDN, ingress):** add `X-Forwarded-For`. Each hop appends. The app must
  trust only the entries added by your own proxies (take the right-most untrusted
  entry), or clients can spoof it.
- **L4 (NLB):** preserves client IP for instance/IP targets in many configs, or use
  **PROXY protocol** v2 so the backend reads it from a header the LB prepends.
  The backend must be configured to expect PROXY protocol or every connection breaks.
- **Kubernetes:** `externalTrafficPolicy: Cluster` (default) SNATs traffic forwarded
  between nodes, so the pod sees a node IP. `Local` keeps the client IP but only
  sends to nodes with a local pod (uneven load; health checks must reflect that).
- **CDN:** Cloudflare `CF-Connecting-IP`, CloudFront `CloudFront-Viewer-Address`.

**Why it matters:** rate limiting, geo rules, audit logs, fraud detection.

</details>

### Q4. Explain the timeouts along the path. How should they relate to each other?

<details><summary>Show answer</summary>

Typical chain: client -> CDN -> LB -> ingress -> app -> DB.

- **Outer timeouts should be longer than inner ones**, so the inner layer fails
  first and returns a clear error instead of the outer layer cutting the connection
  mid-flight. E.g. app's DB timeout 2 s < app request timeout 5 s < ingress 10 s <
  LB idle 60 s.
- **Keep-alive / idle timeouts go the other way:** the backend's keep-alive idle
  timeout must be **longer** than the LB's idle timeout. If the backend closes an
  idle connection first, the LB may send a request on a connection that's just been
  closed and you get random 502s. Classic ALB + Node.js / Gunicorn issue.
- ALB idle timeout default 60 s. Long-running requests (uploads, reports) should
  become async jobs, not longer timeouts.
- **Deadlines propagate:** if the user gave up at 5 s, downstream work after 5 s is
  waste. gRPC deadlines / a request-deadline header help.

</details>

### Q5. What's the difference between L4 and L7, and where does TLS terminate?

<details><summary>Show answer</summary>

- **L4** (TCP/UDP): sees IPs and ports. Fast, protocol-agnostic, no idea about
  HTTP. Examples: NLB, kube-proxy, HAProxy in TCP mode.
- **L7** (HTTP): sees host, path, headers, cookies. Can route by path, retry,
  rewrite, add headers, do auth, WAF. Examples: ALB, Envoy, NGINX, CDN.
- **TLS termination options:**
  - At the edge/LB, plain HTTP inside: simplest; internal traffic unencrypted.
  - At the LB, re-encrypt to the backend: common in regulated environments.
  - Passthrough (L4) to the pod: end-to-end, but the LB can't route by path.
  - mTLS between services via a mesh (Istio, Linkerd) or SPIFFE identities.

**Trade-off:** each termination point is a place that holds certificates and sees
plaintext, and a place that must be rotated.

</details>

### Q6. A pod can't reach another service by name. Walk through the debugging.

<details><summary>Show answer</summary>

1. From inside the pod (`kubectl exec` or an ephemeral debug container):
   `nslookup payments-api.payments.svc.cluster.local`. Fails? It's DNS.
   - CoreDNS pods healthy? `kubectl -n kube-system logs -l k8s-app=kube-dns`
   - `ndots:5` means short names are tried with every search domain first: slow but
     shouldn't fail.
   - NetworkPolicy blocking egress to kube-dns on port 53 UDP **and TCP**.
2. DNS works but connect fails: `curl -v payments-api.payments:8080`.
   - Service has endpoints? `kubectl get endpointslices -l kubernetes.io/service-name=payments-api`.
     Empty = selector doesn't match pod labels, or pods aren't Ready.
   - `targetPort` matches the container port?
   - NetworkPolicy on the destination namespace allowing ingress?
   - Security groups for pods (EKS) blocking?
3. Connect works but errors: it's the app (TLS mismatch, wrong path, auth).

**Struggle in practice:** intermittent 5 s delays on DNS = the conntrack race with
parallel A/AAAA UDP queries; fix with NodeLocal DNSCache or `single-request-reopen`.

</details>

### Q7. How does traffic get from the internet to a private subnet in AWS, and back out?

<details><summary>Show answer</summary>

- **In:** Internet -> Internet Gateway -> public subnet where the ALB/NLB lives ->
  LB forwards to targets in private subnets (via the VPC route table's local route).
  Private instances have no public IP and are unreachable directly.
- **Out:** private subnet route `0.0.0.0/0 -> NAT Gateway` in a public subnet ->
  IGW. NAT GW is per-AZ: put one per AZ, or a single AZ failure kills egress for
  everyone (and cross-AZ NAT traffic costs money).
- **To AWS services** without the internet: VPC endpoints (gateway endpoints for
  S3/DynamoDB are free; interface endpoints via PrivateLink cost per hour + per GB).
- **Security:** security groups (stateful, per-ENI, allow-only) and NACLs
  (stateless, per-subnet, allow and deny, need ephemeral return ports).

**Struggles:** NAT Gateway cost (per-GB processing) at high egress; NAT port
exhaustion with many connections to a single destination; forgetting the S3
gateway endpoint and paying NAT fees on every image pull and backup.

</details>

### Q8. How would you connect 30 VPCs across accounts plus an on-prem data center?

<details><summary>Show answer</summary>

- **Transit Gateway** as the hub: VPC attachments, a Direct Connect gateway or
  site-to-site VPN to on-prem. Route tables on the TGW for segmentation (prod can't
  reach dev; shared services reachable from all).
- **IP planning first**: non-overlapping CIDRs via a central IPAM. Overlaps are the
  thing you can't fix later without NAT hacks or re-IPing.
- **VPC peering** is fine for a few VPCs but doesn't scale (no transitive routing, N^2).
- **PrivateLink** to expose a single service across accounts without network-level
  connectivity (great when CIDRs overlap or you want minimal trust).
- **Centralized egress / inspection** VPC with NAT + Network Firewall to save NAT
  costs and inspect traffic.
- **DNS:** Route 53 Resolver inbound/outbound endpoints so on-prem can resolve
  private zones and vice versa.
- **Resilience:** two Direct Connect links in different locations, or DX + VPN backup.

</details>

### Q9. HTTP/1.1 vs HTTP/2 vs HTTP/3: why should a DevOps engineer care?

<details><summary>Show answer</summary>

- **HTTP/1.1:** one request at a time per connection; browsers open ~6 connections per host.
- **HTTP/2:** multiplexes many streams on one TCP connection, header compression.
  But one lost packet stalls all streams (TCP head-of-line blocking).
- **HTTP/3:** over QUIC (UDP). Per-stream loss recovery, faster setup (0-1 RTT),
  connection migration when a phone switches networks.

**Operational impact:** gRPC uses HTTP/2 long-lived connections, so an **L4** load
balancer pins each client to one backend and load becomes uneven. You need L7
(per-request) balancing for gRPC: Envoy, a mesh, ALB with gRPC support, or
client-side balancing. HTTP/3 needs UDP 443 open through firewalls.

</details>

### Q10. What is anycast and where is it used?

<details><summary>Show answer</summary>

The same IP is announced via BGP from many locations; the internet's routing sends
each user to the "closest" (in BGP terms) one. Used by DNS root servers, Cloudflare,
AWS Global Accelerator, Google's load balancers.

- **Pros:** automatic nearest-edge routing, absorbs DDoS across many sites, failover
  in seconds when a site withdraws its route, no DNS TTL to wait for.
- **Cons:** "closest" is BGP path, not latency; routes can shift mid-connection
  (fine for UDP/DNS, needs care for long TCP connections).
- **CloudFront:** picks an edge via DNS-based routing by default. Anycast static
  IPs are an opt-in feature (for allow-listing or zero-rating). For anycast in
  front of your own regional endpoints, AWS's product is Global Accelerator.

</details>
