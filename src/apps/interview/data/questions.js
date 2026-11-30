// Senior DevOps interview questions — 59 total across 8 categories.
// Each question has model answer + keyPoints the interviewer listens for,
// an optional follow-up probing question, and links to relevant KB pages.

export const interviewCategories = [
  {
    id: 'kubernetes',
    label: 'Kubernetes',
    description: 'Scheduling, networking, control plane, day-2 ops',
    accent: 'blue',
  },
  {
    id: 'networking',
    label: 'Networking',
    description: 'VPC, ingress, service mesh, DNS, CNI',
    accent: 'teal',
  },
  {
    id: 'multi-region',
    label: 'Multi-Region',
    description: 'Failover, data replication, latency, blast radius',
    accent: 'purple',
  },
  {
    id: 'autoscaling',
    label: 'Autoscaling',
    description: 'HPA, VPA, Karpenter, right-sizing, cost control',
    accent: 'green',
  },
  {
    id: 'incident',
    label: 'Incident Response',
    description: 'Triage, comms, postmortems, blameless culture',
    accent: 'orange',
  },
  {
    id: 'gitops',
    label: 'GitOps',
    description: 'ArgoCD, sync policies, drift, secrets, promotion',
    accent: 'yellow',
  },
  {
    id: 'security',
    label: 'Security',
    description: 'IAM, secrets, supply chain, network policy, RBAC',
    accent: 'red',
  },
  {
    id: 'system-design',
    label: 'System Design',
    description: 'Caching, load balancing, queues, network flow, global traffic',
    accent: 'teal',
  },
];

export const interviewQuestions = [
  // ───────────── Kubernetes (4) ─────────────
  {
    id: 'k8s-001',
    category: 'kubernetes',
    level: 'senior',
    question:
      'Walk me through what happens when you run `kubectl apply -f deployment.yaml` — from API call to running pod.',
    answer:
      'kubectl validates the manifest client-side, then POSTs to the API server, which authenticates (mTLS or OIDC token), authorizes via RBAC, and runs admission controllers (mutating first — e.g. a sidecar injector, then validating — e.g. OPA/Kyverno). The Deployment is persisted to etcd. The Deployment controller sees the new object and creates a ReplicaSet; the ReplicaSet controller creates Pod objects. The scheduler picks a node using predicates (resources, taints, affinity) and priorities, then writes `nodeName` on the pod. The kubelet on that node watches for pods assigned to it, pulls the image via containerd/CRI, calls the CNI to set up the pod network namespace, and starts the containers. kube-proxy or the CNI programs iptables/IPVS/eBPF so the Service endpoint reaches the new pod.',
    keyPoints: [
      'API server: authn, authz (RBAC), admission (mutating then validating)',
      'etcd is the source of truth',
      'Deployment controller creates ReplicaSet; ReplicaSet creates Pods',
      'Scheduler binds pod to node (predicates + priorities)',
      'kubelet + CRI + CNI actually run the containers',
      'kube-proxy / CNI updates data plane so Service routes to the new pod',
    ],
    followUp:
      'Where could you add a policy that blocks pods without resource limits?',
    kbLinks: [
      { path: '/knowledge/k8s-core', label: 'Kubernetes Core' },
      { path: '/knowledge/eks-internals', label: 'EKS Internals' },
    ],
  },
  {
    id: 'k8s-002',
    category: 'kubernetes',
    level: 'senior',
    question:
      'A pod is stuck in `Pending`. Give me the checklist you work through, in order.',
    answer:
      'First `kubectl describe pod` and read the Events. The usual causes: (1) insufficient cluster capacity — node CPU/memory requests can\'t fit the pod, triggers cluster autoscaler or Karpenter if present; (2) taints/tolerations mismatch; (3) node affinity / nodeSelector that nothing matches; (4) PVC unbound — no storage class or provisioner failing; (5) image pull secrets missing so the pod can\'t even be scheduled if it references a private registry pre-pull; (6) pod has too-strict topology spread constraints. Then check `kubectl get events --sort-by=.lastTimestamp` at the namespace level, the scheduler logs, and node conditions (MemoryPressure, DiskPressure). If autoscaler should have added nodes, check the ASG / Karpenter NodePool for quota, subnet capacity, or failing launch templates.',
    keyPoints: [
      'kubectl describe pod + Events first',
      'Capacity / resource requests vs node allocatable',
      'Taints & tolerations, nodeSelector, affinity',
      'PVC binding / CSI / storage class',
      'Autoscaler behaviour (CA or Karpenter) and quota',
      'Node conditions and scheduler logs',
    ],
    followUp:
      'Same pod runs fine in a different cluster. What changes your hypothesis?',
    kbLinks: [
      { path: '/knowledge/k8s-core', label: 'Kubernetes Core' },
      { path: '/knowledge/karpenter', label: 'Karpenter' },
    ],
  },
  {
    id: 'k8s-003',
    category: 'kubernetes',
    level: 'senior',
    question:
      'Design a rolling upgrade of a 200-node EKS cluster with zero downtime for stateful services.',
    answer:
      'Pre-work: make sure every workload has PodDisruptionBudgets with `minAvailable` or `maxUnavailable`, readiness probes that are honest about warmup, and graceful termination (preStop hook + terminationGracePeriod). For stateful services, confirm the StorageClass allows dynamic reattach across AZs or use topology-aware volume provisioning. Run the control plane upgrade first (EKS handles it), then node groups one AZ at a time: cordon + drain respecting PDBs, let the scheduler recreate pods on new nodes, wait for readiness. For stateful sets, use `OnDelete` or `RollingUpdate` with `partition` to go pod by pod and validate leader election/replication lag before proceeding. Have a rollback plan: keep the old node group warm until the new one has run prod traffic for at least one business cycle.',
    keyPoints: [
      'PDBs, readiness probes, graceful termination / preStop',
      'Control plane upgrade before data plane',
      'Node group rotation (blue/green or per-AZ)',
      'Stateful workloads: volumes, leader election, replication lag',
      'Validation gates + keep old nodes for rollback',
    ],
    followUp:
      'Halfway through, etcd latency spikes. What do you do?',
    kbLinks: [
      { path: '/knowledge/aws-eks', label: 'AWS EKS' },
      { path: '/knowledge/k8s-patterns', label: 'K8s Patterns' },
    ],
  },
  {
    id: 'k8s-004',
    category: 'kubernetes',
    level: 'mid',
    question:
      'Explain the difference between a Deployment, a StatefulSet, and a DaemonSet and when you pick each.',
    answer:
      'Deployment: stateless, pods are fungible, rolling update replaces pods in any order, backed by a ReplicaSet. Use for web/API tier. StatefulSet: pods have stable identity (ordinal name, stable network identity via headless Service, stable PVC per pod) and are started/stopped in order. Use for databases, brokers, consensus systems. DaemonSet: one pod per matching node. Use for node-level agents (log shippers, CNI, CSI, monitoring, kube-proxy replacements). Pick based on: does each instance need a persistent identity and storage? Does it need to run on every node? Otherwise Deployment is the default.',
    keyPoints: [
      'Deployment = stateless, fungible pods, ReplicaSet',
      'StatefulSet = stable identity, ordered, per-pod PVC',
      'DaemonSet = one per node, for node agents',
      'Decision driver is identity + storage + placement',
    ],
    followUp:
      'Could you run Kafka on a Deployment? Why not?',
    kbLinks: [{ path: '/knowledge/k8s-core', label: 'Kubernetes Core' }],
  },

  // ───────────── Networking (3) ─────────────
  {
    id: 'net-001',
    category: 'networking',
    level: 'senior',
    question:
      'A client in VPC-A cannot reach an internal ALB in VPC-B via a peering connection. Walk me through the debug.',
    answer:
      'Verify layer by layer. (1) Routing: route tables in both VPCs must have a route for the other VPC\'s CIDR pointing to the peering connection. (2) Security groups: the ALB SG must allow the client SG or CIDR on the target port; the client SG must allow egress. (3) NACLs: stateless, check both directions on both subnets. (4) ALB: is it `internal` scheme and are the target subnets reachable? Cross-zone load balancing on? (5) DNS: is the client resolving the private hostname? If Route 53 private hosted zone, it must be associated with the client\'s VPC. (6) Overlapping CIDRs break peering silently — confirm CIDRs don\'t overlap. Use Reachability Analyzer or VPC Flow Logs to confirm where the packet dies.',
    keyPoints: [
      'Route tables on both sides of the peering',
      'Security groups (stateful) + NACLs (stateless)',
      'ALB scheme = internal, subnets, cross-zone',
      'Private hosted zone association with client VPC',
      'No overlapping CIDRs on peering',
      'Reachability Analyzer / Flow Logs for evidence',
    ],
    followUp:
      'Transit Gateway vs VPC peering — when do you pick which?',
    kbLinks: [
      { path: '/knowledge/aws-networking', label: 'AWS Networking' },
      { path: '/knowledge/networking', label: 'Networking Fundamentals' },
    ],
  },
  {
    id: 'net-002',
    category: 'networking',
    level: 'senior',
    question:
      'Design the ingress path for a multi-tenant SaaS running on EKS. Each tenant needs a custom domain and TLS.',
    answer:
      'One ALB Ingress Controller (AWS LBC) fronted by Route 53. For custom domains, each tenant adds a CNAME to a platform-owned hostname; we use ACM for TLS. Two good patterns: (a) one ALB, many listeners/certs via SNI — the LBC supports multiple certs per listener up to 25, beyond that you shard across ALBs; (b) per-tenant Ingress with `alb.ingress.kubernetes.io/group.name` so several Ingresses share one ALB. For cert automation, use ACM with DNS validation if the platform owns the zone, or cert-manager + ACME DNS-01 with delegated subdomains for BYO-domains. Add WAF at the ALB for rate limiting and bot controls, and use target-type=ip so pods are direct targets (no extra node hop).',
    keyPoints: [
      'ALB + AWS Load Balancer Controller',
      'IngressGroup to share one ALB across many Ingresses',
      'ACM for platform domains, cert-manager for BYO domains',
      'SNI for multi-cert, shard ALBs beyond limits',
      'WAF at the edge, target-type=ip for direct pod targets',
    ],
    followUp:
      'Tenant gets DDoSed. Blast radius?',
    kbLinks: [
      { path: '/knowledge/aws-networking', label: 'AWS Networking' },
      { path: '/knowledge/request-flow', label: 'Request Flow' },
    ],
  },
  {
    id: 'net-003',
    category: 'networking',
    level: 'mid',
    question:
      'Explain how a pod in one node talks to a pod on another node in a typical CNI (e.g. VPC CNI).',
    answer:
      'With AWS VPC CNI, each pod gets a real VPC ENI-backed IP from the subnet, so pod-to-pod is just native VPC routing — no overlay. The CNI assigns an IP from a warm pool on the node, attaches a secondary ENI if needed, and programs iptables/route rules inside the node for pod-veth routing. Cross-node traffic leaves the source ENI, goes through the VPC fabric, and arrives at the destination pod\'s ENI. Security groups can be attached per-pod (SGP). Compared to overlay CNIs like Calico VXLAN or Cilium with tunneling, there\'s no encapsulation overhead but you consume real VPC IPs, so capacity planning matters (IP prefix mode gives /28 per ENI for density).',
    keyPoints: [
      'VPC CNI = real VPC IPs per pod, no overlay',
      'Warm pool of IPs per node, secondary ENIs for capacity',
      'Cross-node routed by VPC itself',
      'SecurityGroupsForPods for per-pod SGs',
      'IP prefix delegation for density',
    ],
    followUp:
      'What changes if you switched to Cilium in tunneling mode?',
    kbLinks: [{ path: '/knowledge/aws-networking', label: 'AWS Networking' }],
  },

  // ───────────── Multi-Region (3) ─────────────
  {
    id: 'mr-001',
    category: 'multi-region',
    level: 'senior',
    question:
      'Design an active-active multi-region deployment for a payments API. Walk me through data, traffic, and failure modes.',
    answer:
      'Traffic: Route 53 latency-based or geo routing to regional ALBs, health checks on `/healthz` with shallow and deep variants. Each region runs its own EKS cluster behind its own ALB. Data: the hard part. Options — (a) Aurora Global Database with writer in one region, readers everywhere, promote on failover (RPO seconds, RTO ~1 min, but not truly active-active for writes); (b) DynamoDB Global Tables for true active-active, accept last-writer-wins and design for idempotent writes; (c) event sourcing with Kafka MirrorMaker / MSK replication and regional materialized views. For payments specifically you need idempotency keys end-to-end so retries after a region flip don\'t double-charge. Secrets: regional KMS keys, replicate secrets via Secrets Manager multi-region. Failure modes: region isolation (shed traffic via Route 53 health check), split-brain (prefer one writer for ledger entries), cross-region latency spikes (circuit breakers, bulkheads).',
    keyPoints: [
      'Route 53 latency/geo + ALB per region',
      'Data tier drives the design: Aurora Global vs DynamoDB Global vs event-sourced',
      'Idempotency keys are non-negotiable for payments',
      'Regional KMS + multi-region secrets',
      'Failover plan: health checks, circuit breakers, split-brain handling',
      'Test the failover — gameday drill',
    ],
    followUp:
      'What\'s your RTO/RPO target and how do you actually measure it?',
    kbLinks: [
      { path: '/knowledge/multi-region', label: 'Multi-Region' },
      { path: '/knowledge/aws-networking', label: 'AWS Networking' },
    ],
  },
  {
    id: 'mr-002',
    category: 'multi-region',
    level: 'senior',
    question:
      'You\'re migrating from single-region to multi-region. What order do you do the work in and why?',
    answer:
      'Data first. Stand up read replicas in the second region and validate replication lag under real load before anything else — the app tier is portable, data isn\'t. Then build the second region\'s cluster, network, and observability in parallel with prod, idle. Deploy the app to region-B taking traffic only from internal testers. Shift 1% of real traffic via Route 53 weighted routing, watch error rates and latency. Ramp to 10%, then 50/50. Only after steady-state at 50/50 do you promote any region to "primary write" or flip to active-active if the data model supports it. Keep runbooks for failback and test a controlled region-out drill before declaring done.',
    keyPoints: [
      'Data tier is the gating item — replication first',
      'Stand up region-B in parallel, idle',
      'Incremental traffic shift (1% → 10% → 50%)',
      'Observability parity before cutover',
      'Failback plan + gameday',
    ],
    followUp:
      'When would you refuse multi-region and push back on the requirement?',
    kbLinks: [{ path: '/knowledge/multi-region', label: 'Multi-Region' }],
  },
  {
    id: 'mr-003',
    category: 'multi-region',
    level: 'mid',
    question:
      'What\'s the difference between multi-AZ and multi-region, and when is multi-AZ enough?',
    answer:
      'Multi-AZ = multiple data centers within one region, typically <2ms apart, connected by dedicated fiber. Protects you from a single AZ outage (power, network, cooling). Multi-region = geographically separate regions, tens to hundreds of ms apart, independent control planes. Protects you from a regional outage, regional service failure, or geographic disaster. Multi-AZ is enough when your SLO tolerates a full-region outage (rare, usually hours) and you don\'t have data-residency needs pulling you into multiple regions. Multi-region is necessary when you need <99.99% region-independent availability, compliance (data sovereignty), or latency close to users globally. Multi-region adds real cost and complexity — don\'t default to it.',
    keyPoints: [
      'Multi-AZ protects against AZ-level failure, low latency',
      'Multi-region protects against region failure, high latency',
      'SLO and data residency drive the choice',
      'Multi-region adds cost + complexity — justify it',
    ],
    followUp:
      'What AWS services are regional vs global? Why does that matter?',
    kbLinks: [{ path: '/knowledge/aws-networking', label: 'AWS Networking' }],
  },

  // ───────────── Autoscaling (3) ─────────────
  {
    id: 'as-001',
    category: 'autoscaling',
    level: 'senior',
    question:
      'Compare Cluster Autoscaler and Karpenter. Why did the industry largely move to Karpenter?',
    answer:
      'Cluster Autoscaler works at the ASG / node-group level: you pre-define instance types per ASG, and it scales the ASG up/down when there are unschedulable pods or idle nodes. Slow (minutes), bin-packing is limited to what\'s in the ASG, and you end up managing many ASGs for different workload shapes. Karpenter is a scheduler-integrated provisioner: it looks at pending pods directly, picks the cheapest instance type(s) from a wide pool that fits the pods\' requirements (including spot diversification), and launches nodes in seconds. It also consolidates underutilized nodes by rescheduling pods onto fewer/smaller instances. Net: faster scale-up, better bin-packing, lower cost, much less config. The trade-off is Karpenter owns more of the scheduling decision, so you need NodePool constraints (instance families, AZs, OS) and disruption budgets to keep it well-behaved.',
    keyPoints: [
      'CA scales ASGs, Karpenter provisions nodes directly',
      'Karpenter: faster, better bin-pack, wider instance pool, consolidation',
      'CA: predictable, per-ASG config overhead',
      'Karpenter needs NodePool + disruption controls',
      'Cost + speed are the main wins',
    ],
    followUp:
      'How does Karpenter handle spot interruptions without breaking SLOs?',
    kbLinks: [{ path: '/knowledge/karpenter', label: 'Karpenter' }],
  },
  {
    id: 'as-002',
    category: 'autoscaling',
    level: 'senior',
    question:
      'HPA scales your API on CPU but during traffic spikes you still see errors. What\'s going on and how do you fix it?',
    answer:
      'CPU is a lagging indicator. By the time CPU crosses the threshold the queue is already backing up. Fixes: (1) scale on a leading metric — request rate, queue depth, p95 latency — via the external-metrics API (KEDA is the common choice, using CloudWatch/Prometheus/SQS). (2) Tune HPA behavior: lower stabilization window for scale-up, higher for scale-down, and allow larger step sizes. (3) Pre-scale before known peaks with a scheduled scaler. (4) Don\'t ignore cold start — pods take seconds to become ready; add readiness gate + keep a warm baseline. (5) Check that the cluster has nodes to schedule onto — HPA scaling the replica count is useless if Karpenter / CA can\'t add capacity fast enough.',
    keyPoints: [
      'CPU is lagging — use request rate / queue depth / latency via KEDA',
      'HPA behavior tuning: stabilization, step size',
      'Scheduled pre-scale for known peaks',
      'Warm pool + readiness to absorb cold starts',
      'Pod autoscaling is useless without node capacity',
    ],
    followUp:
      'When would you use VPA alongside HPA? What breaks if you do it naively?',
    kbLinks: [
      { path: '/knowledge/k8s-core', label: 'Kubernetes Core' },
      { path: '/knowledge/karpenter', label: 'Karpenter' },
    ],
  },
  {
    id: 'as-003',
    category: 'autoscaling',
    level: 'mid',
    question:
      'Explain requests vs limits. What happens if you set limit but no request, or vice versa?',
    answer:
      'Requests = what the scheduler reserves for the pod; decides placement and is the basis for HPA and cluster autoscaler decisions. Limits = the upper bound the kernel will enforce (CPU throttled, memory OOM-killed when exceeded). If you set a limit but no request, Kubernetes sets request = limit (Guaranteed QoS) — fine but wasteful. If you set a request but no limit, the pod can burst freely above request (Burstable QoS) — good for latency-sensitive work but risks noisy-neighbor CPU and uncapped memory that can OOM the node. Best practice: set realistic CPU requests, usually no CPU limit (to avoid throttling), and set memory request = memory limit so the pod either fits or gets rescheduled. Use VPA recommendations as a starting point.',
    keyPoints: [
      'Request = scheduling + autoscaling baseline',
      'Limit = kernel-enforced ceiling (CPU throttle, memory OOM)',
      'QoS classes: Guaranteed / Burstable / BestEffort',
      'Common pattern: CPU request only, memory request==limit',
      'VPA for data-driven sizing',
    ],
    followUp:
      'Why do people say "don\'t set CPU limits"? Always true?',
    kbLinks: [{ path: '/knowledge/k8s-core', label: 'Kubernetes Core' }],
  },

  // ───────────── Incident Response (3) ─────────────
  {
    id: 'ir-001',
    category: 'incident',
    level: 'senior',
    question:
      'Production is down. Walk me through your first 15 minutes as the on-call.',
    answer:
      'Minute 0-2: acknowledge the page so the team knows someone has it. Open the incident channel (Slack/Zoom), declare severity based on user impact not guesswork. Minute 2-5: triage — what changed? Check the deploy timeline first, then dashboards (error rate, latency, saturation, traffic — the RED and USE signals). Minute 5-10: stop the bleeding — roll back the latest deploy, disable the feature flag, shed traffic, scale up, whatever restores service fastest. Don\'t debug root cause yet. Minute 10-15: communicate — status page update, stakeholder summary ("we see X, we\'re doing Y, next update in 15m"). Pull in whoever owns the subsystem. Keep a running timeline in the channel; it\'s the postmortem later.',
    keyPoints: [
      'Ack the page fast, declare severity',
      'First question: what changed? Deploy timeline',
      'Stop the bleeding before debugging',
      'Rollback / flag flip / traffic shed are all valid tools',
      'Communicate early, often, with a next-update ETA',
      'Timeline in the channel doubles as postmortem input',
    ],
    followUp:
      'Rollback didn\'t fix it. What\'s your next move?',
    kbLinks: [
      { path: '/knowledge/incident', label: 'Incident Response' },
      { path: '/knowledge/sre', label: 'SRE' },
    ],
  },
  {
    id: 'ir-002',
    category: 'incident',
    level: 'senior',
    question:
      'Tell me about a time you ran a postmortem that actually changed how your team worked.',
    answer:
      '[Candidate-specific.] The interviewer is listening for: blameless framing (systems and processes, not people), a timeline anchored in evidence (metrics, logs, chat screenshots), root cause via "5 whys" or similar — not just the trigger, clear distinction between contributing factors and root cause, and concrete follow-up actions with owners and due dates. Bonus: tracking the follow-ups to completion, and measuring whether the change actually reduced recurrence. Good answer includes one thing the team kept doing wrong before the incident that the postmortem surfaced as systemic.',
    keyPoints: [
      'Blameless — systems, not people',
      'Evidence-anchored timeline',
      'Root cause vs contributing factors',
      'Action items with owners + due dates',
      'Follow-through and measurement of change',
    ],
    followUp:
      'Ever had a postmortem that didn\'t lead to any action? What happened?',
    kbLinks: [{ path: '/knowledge/incident', label: 'Incident Response' }],
  },
  {
    id: 'ir-003',
    category: 'incident',
    level: 'mid',
    question:
      'Define SLO, SLI, and error budget. How do you use them in practice?',
    answer:
      'SLI = a measured metric (e.g. % of requests that return 2xx/3xx in <300ms). SLO = a target on that SLI (e.g. 99.9% over 28 days). Error budget = 100% - SLO = the allowed failure (e.g. 0.1% = ~40 min/month). In practice: if you\'re inside the budget, feature velocity is prioritized. If you\'re burning budget, you freeze risky deploys and invest in reliability. Error budget policy is an agreement between product and platform teams — it turns "is this reliable enough?" from a feeling into a number. The SLI must measure user-visible behavior (not just CPU), and the SLO must be achievable and meaningful — over-aggressive SLOs become noise.',
    keyPoints: [
      'SLI = measurement, SLO = target, budget = allowed failure',
      'User-visible SLIs, not infra-metric SLIs',
      'Budget drives the deploy-freeze / invest-in-reliability decision',
      'It\'s a product-engineering contract',
      'Over-aggressive SLOs are worse than none',
    ],
    followUp:
      'Your SLO is 99.9% but latency p99 is creeping up. Is that an SLO miss?',
    kbLinks: [
      { path: '/knowledge/sre', label: 'SRE' },
      { path: '/knowledge/observability', label: 'Observability' },
    ],
  },

  // ───────────── GitOps (3) ─────────────
  {
    id: 'go-001',
    category: 'gitops',
    level: 'senior',
    question:
      'You inherit an ArgoCD setup with constant drift. How do you diagnose and fix it?',
    answer:
      'First, separate benign drift (controllers mutating fields ArgoCD doesn\'t know to ignore — HPA replicas, defaults) from real drift (someone kubectl-applying changes out of band). Tools: `argocd app diff`, `argocd app get`, and the UI. For benign drift: add `ignoreDifferences` (JSON pointers or jq) per app or globally, or use `ServerSideApply=true` so Argo and the controller co-own fields cleanly. For out-of-band changes: enable `selfHeal=true` on automated sync policy so Argo reverts them; enforce RBAC that prevents direct cluster write access outside the Argo service account. Longer term, make Git the only write path: read-only kubectl for humans, break-glass only. Also check sync waves / hooks — misordered resources can look like drift when really it\'s a race.',
    keyPoints: [
      'Distinguish benign drift from real drift',
      'ignoreDifferences + ServerSideApply for benign',
      'selfHeal + RBAC for real drift',
      'Git as the only write path; break-glass only',
      'Sync waves / hooks can masquerade as drift',
    ],
    followUp:
      'How do you do progressive rollout with ArgoCD? Rollbacks?',
    kbLinks: [
      { path: '/knowledge/argocd', label: 'ArgoCD' },
      { path: '/knowledge/argo-rollouts', label: 'Argo Rollouts' },
    ],
  },
  {
    id: 'go-002',
    category: 'gitops',
    level: 'senior',
    question:
      'Design a GitOps promotion flow from dev → staging → prod across multiple clusters.',
    answer:
      'Repo layout: one "apps" repo per team (Helm/Kustomize overlays), one "platform" repo with ArgoCD ApplicationSets generating apps per-cluster from a matrix (env × cluster × app). Promotion = a PR that bumps an image tag or chart version in the next environment\'s values file. Dev auto-syncs on every commit. Staging auto-syncs but requires the image to pass CI + e2e. Prod is manual sync or requires a PR-merge + approval. For multi-cluster: ApplicationSet with cluster generator pulls from the ArgoCD cluster registry; each cluster has its own overlay. Use Argo Rollouts in prod for canary/blue-green. Keep secrets out of Git — sealed-secrets, SOPS, or External Secrets Operator pulling from a secrets manager.',
    keyPoints: [
      'Separate app repo and platform/config repo',
      'ApplicationSet for multi-cluster/env fan-out',
      'Promotion = PR that bumps version in next env',
      'Manual gate + rollouts for prod',
      'Secrets via SOPS / sealed-secrets / ESO — never in Git',
    ],
    followUp:
      'How do you roll back a bad promotion without losing audit trail?',
    kbLinks: [
      { path: '/knowledge/argocd', label: 'ArgoCD' },
      { path: '/knowledge/cicd', label: 'CI/CD' },
    ],
  },
  {
    id: 'go-003',
    category: 'gitops',
    level: 'mid',
    question:
      'Explain GitOps in one minute to a backend engineer who\'s never used it.',
    answer:
      'Git is the source of truth for "what should be running." A controller in the cluster (ArgoCD or Flux) continuously compares the live state to Git and reconciles any difference. You don\'t `kubectl apply` — you open a PR. Benefits: every change is reviewed, audited, and reversible (git revert = rollback); onboarding a new environment = point the controller at a folder; drift is detected automatically. The shift in mindset: "deploying" is no longer a command you run, it\'s a commit that merges.',
    keyPoints: [
      'Git = source of truth for desired state',
      'Controller reconciles live → desired continuously',
      'PR-based change = review + audit + easy rollback',
      'No more kubectl apply from laptops',
      'Drift detection is automatic',
    ],
    followUp:
      'When is GitOps the wrong answer?',
    kbLinks: [{ path: '/knowledge/argocd', label: 'ArgoCD' }],
  },

  // ───────────── Security (3) ─────────────
  {
    id: 'sec-001',
    category: 'security',
    level: 'senior',
    question:
      'A pod in your EKS cluster needs to read from an S3 bucket. Walk me from "no access" to "least-privilege production setup."',
    answer:
      'The right answer is IRSA (IAM Roles for Service Accounts) — or EKS Pod Identity on newer clusters. Steps: (1) create an IAM role with a trust policy that trusts the cluster\'s OIDC provider AND scopes the trust to a specific namespace/ServiceAccount via the `sub` claim. (2) attach a tightly-scoped IAM policy — only the specific bucket ARN, only the actions needed (`s3:GetObject` not `s3:*`), with resource-level conditions (key prefix, aws:SourceVpc) where possible. (3) annotate the ServiceAccount with the role ARN. (4) reference that ServiceAccount from the pod spec. The pod automatically gets temporary credentials via STS — no long-lived keys, rotated hourly, audited in CloudTrail. Never use instance profiles for app credentials (the whole node gets them). Never put keys in env vars or Secrets.',
    keyPoints: [
      'IRSA (OIDC) or EKS Pod Identity — never node instance profile',
      'Trust policy scoped to specific SA via OIDC sub claim',
      'IAM policy: specific bucket ARN, specific actions, conditions',
      'Annotate SA with role ARN, reference SA from pod',
      'STS-issued short-lived creds, audited in CloudTrail',
    ],
    followUp:
      'How is EKS Pod Identity different from IRSA?',
    kbLinks: [
      { path: '/knowledge/aws-iam', label: 'AWS IAM' },
      { path: '/knowledge/secrets', label: 'Secrets' },
    ],
  },
  {
    id: 'sec-002',
    category: 'security',
    level: 'senior',
    question:
      'How do you prevent a compromised pod from exfiltrating data or attacking other pods?',
    answer:
      'Defense in depth. (1) Pod security: runAsNonRoot, readOnlyRootFilesystem, drop ALL capabilities, no host namespaces, seccompProfile=RuntimeDefault. Enforce via Pod Security admission or Kyverno/OPA. (2) Network: default-deny NetworkPolicy per namespace, then explicit allow lists for required traffic. In-cluster east-west + egress policies. For stronger L7 policy, Cilium network policies or a service mesh with mTLS. (3) Image supply chain: signed images (cosign + sigstore), admission policy that only allows signed images from approved registries, SBOM scanning. (4) Runtime: Falco or similar to detect shell-in-container, kernel syscalls outside baseline. (5) IAM: scoped IRSA role per workload so compromise doesn\'t grant the whole account. (6) Secrets: short-lived, never in env vars where they leak into crash dumps.',
    keyPoints: [
      'Pod security context: non-root, no caps, RO rootfs',
      'Default-deny NetworkPolicy + explicit allow',
      'Signed images + admission policy (cosign)',
      'Runtime detection (Falco)',
      'Per-workload IRSA, short-lived secrets',
      'Defense in depth — no single control',
    ],
    followUp:
      'You find `curl | sh` in a Dockerfile during a PR review. What do you say?',
    kbLinks: [
      { path: '/knowledge/secrets', label: 'Secrets' },
      { path: '/knowledge/k8s-patterns', label: 'K8s Patterns' },
    ],
  },
  {
    id: 'sec-003',
    category: 'security',
    level: 'mid',
    question:
      'Compare Kubernetes Secrets, AWS Secrets Manager, and HashiCorp Vault. When do you pick each?',
    answer:
      'Kubernetes Secrets: base64 — not encrypted by default (unless you enable encryption-at-rest with KMS), anyone with get/list RBAC on the namespace sees them. Fine for low-sensitivity values or as a delivery mechanism. AWS Secrets Manager: managed, encrypted, audited via CloudTrail, supports automatic rotation for RDS/RedShift, IAM-controlled. Best for AWS-native apps. Vault: provider-agnostic, advanced features (dynamic secrets that are generated on-demand and expire, PKI engine, transit encryption-as-a-service, fine-grained policy). Best for multi-cloud, stricter compliance, or when you need dynamic DB creds. In practice on EKS: External Secrets Operator pulls from Secrets Manager/Vault and projects as K8s Secrets, so pods use the K8s API but the source of truth is the manager.',
    keyPoints: [
      'K8s Secret = base64, needs encryption-at-rest + RBAC',
      'Secrets Manager = AWS-native, rotation, CloudTrail',
      'Vault = multi-cloud, dynamic secrets, fine-grained',
      'External Secrets Operator bridges external → K8s',
      'Pick based on cloud footprint + rotation needs',
    ],
    followUp:
      'What\'s a dynamic secret and why is it better than a rotated static one?',
    kbLinks: [
      { path: '/knowledge/secrets', label: 'Secrets' },
      { path: '/knowledge/aws-iam', label: 'AWS IAM' },
    ],
  },

  // ───────────── Remaining 3 to reach 25 ─────────────
  {
    id: 'k8s-005',
    category: 'kubernetes',
    level: 'senior',
    question:
      'A Service\'s endpoints list is empty even though the pods are Running. What could be wrong?',
    answer:
      'Endpoints are populated by the endpoints controller based on the Service\'s selector matching pod labels AND the pods passing readiness. Likely causes: (1) selector/label mismatch — `kubectl get pods -l <selector>` returns nothing; (2) pods are Running but not Ready — readiness probe failing; (3) using EndpointSlices and the controller isn\'t publishing — rare but possible; (4) named target port on Service doesn\'t match any container port name; (5) dual-stack mismatch — Service is IPv4 only but pods only have IPv6. Verify with `kubectl get endpoints <svc>` and `kubectl describe svc`. If endpoints are populated but traffic still fails, move down to kube-proxy / CNI / NetworkPolicy.',
    keyPoints: [
      'Endpoints = selector match × readiness',
      'Check label selector alignment',
      'Readiness probe state',
      'Named port mismatch',
      'IP family / dual-stack',
      'kubectl get endpoints / describe svc',
    ],
    followUp:
      'Endpoints populate but traffic times out. Now where do you look?',
    kbLinks: [{ path: '/knowledge/k8s-core', label: 'Kubernetes Core' }],
  },
  {
    id: 'as-004',
    category: 'autoscaling',
    level: 'senior',
    question:
      'Your monthly EKS bill is 40% over forecast. Walk me through how you\'d bring it down without a feature freeze.',
    answer:
      'Instrument first — Kubecost or OpenCost breaking cost down per namespace/workload, Cost and Usage Report for node/EBS/LB spend. Typical wins: (1) right-size workloads — most requests are over-provisioned 2-3x; apply VPA in recommendation mode, then tune. (2) Spot — for stateless and batch, 60-90% discount. Karpenter with diversified instance pools absorbs interruptions. (3) Consolidation — Karpenter\'s consolidation packs underutilized nodes, huge win if you\'re on CA. (4) Graviton where the workload is ARM-compatible — 20% cheaper. (5) Reserved Instances / Savings Plans for the always-on baseline. (6) Kill zombie resources: idle LBs, unattached EBS, orphaned snapshots, old AMIs, dev clusters running 24/7. (7) Ingress/NAT/egress — cross-AZ traffic is a hidden cost; VPC endpoints for S3/DDB kill NAT charges. Prioritize by $ impact, not by ease.',
    keyPoints: [
      'Measure before cutting: Kubecost/OpenCost + CUR',
      'Right-size (VPA), Spot, Graviton, consolidation',
      'SP/RI for baseline',
      'Zombie cleanup: LBs, EBS, snapshots',
      'Cross-AZ / NAT egress is a silent cost sink',
      'Prioritize by $ not ease',
    ],
    followUp:
      'Which of these would you do first if you had only one week?',
    kbLinks: [
      { path: '/knowledge/cost', label: 'Cost Optimization' },
      { path: '/knowledge/karpenter', label: 'Karpenter' },
    ],
  },
  {
    id: 'sec-004',
    category: 'security',
    level: 'senior',
    question:
      'Describe how you\'d secure the CI/CD pipeline that deploys to prod.',
    answer:
      'Threat model: compromised CI runner, malicious PR, stolen long-lived credentials, supply-chain attack via dependency. Controls: (1) ephemeral, isolated runners per job — no shared state, no persistent creds. (2) OIDC federation from GitHub Actions / GitLab to AWS/cloud — no long-lived access keys; role-per-repo with scoped trust. (3) Branch protection + required reviews + signed commits for the repo that drives prod. (4) Build provenance: SLSA level 3 target — signed build attestations, verifiable in admission. (5) Dependency pinning + SBOM + vulnerability scanning (trivy/grype) gate on critical CVEs. (6) Secrets in the pipeline: short-lived, pulled from a secrets manager at job start, scrubbed from logs. (7) Separate "build" from "deploy" — build artifacts once, deploy via GitOps (Argo pulls, pipeline doesn\'t push). (8) Audit trail — every prod change tied to a signed commit + approved PR.',
    keyPoints: [
      'Ephemeral runners, no shared state',
      'OIDC federation, no long-lived keys',
      'Branch protection + signed commits + reviews',
      'Signed build artifacts (cosign, SLSA)',
      'SBOM + CVE scan gating',
      'Pull-based deploy (GitOps) separates build from deploy',
      'Audit every prod change to a commit',
    ],
    followUp:
      'A runner is compromised. What\'s the blast radius in your design?',
    kbLinks: [
      { path: '/knowledge/cicd', label: 'CI/CD' },
      { path: '/knowledge/secrets', label: 'Secrets' },
    ],
  },

  // ───────────── System Design (34) ─────────────

  // Network flow
  {
    id: 'sd-001',
    category: 'system-design',
    level: 'mid',
    question:
      'Walk me through what happens when a user types `https://shop.example.com` and hits enter, all the way to the pod and back.',
    answer:
      'DNS first: browser and OS cache, then the recursive resolver, which on a miss walks root -> `.com` TLD -> the authoritative server (e.g. Route 53); the answer is often a CNAME to a CDN that resolves to an edge IP near the user, and TTLs control caching at every step. Then a TCP three-way handshake to that IP, then TLS: the Client Hello carries SNI so the edge picks the right certificate, TLS 1.3 costs one round trip, and ALPN negotiates HTTP/2 or HTTP/3. At the CDN edge a cacheable hit is served immediately; a miss goes to origin over a reused connection. The WAF filters bad requests, the regional ALB/NLB terminates TLS (or passes through), picks a healthy target and adds `X-Forwarded-For`. The ingress controller or Gateway routes by host and path to a Service, and kube-proxy (iptables/IPVS) or an eBPF CNI translates the virtual IP to a pod IP; with the AWS LB Controller in IP mode the ALB sends straight to pod IPs. The app hits cache, DB, other services or a queue and the response returns the same way. What breaks in production: mismatched timeouts between layers, TLS terminated in places nobody tracks for certificate rotation, the client IP lost at a proxy, and DNS inside the cluster (ndots:5, conntrack races) adding seconds to calls. First visits pay DNS + TCP + TLS; repeat visits mostly reuse connections.',
    keyPoints: [
      'DNS resolution: recursive resolver, authoritative, TTL',
      'TCP handshake then TLS with SNI',
      'CDN edge cache hit or miss to origin',
      'WAF then regional load balancer',
      'Ingress or Gateway routes to Service',
      'kube-proxy or eBPF to pod IP',
      'Timeouts and TLS termination points per hop',
    ],
    followUp:
      'Where exactly is TLS terminated in your design, and is traffic re-encrypted after that point?',
    kbLinks: [
      { path: '/knowledge/request-flow', label: 'Request Flow' },
      { path: '/knowledge/networking', label: 'Networking Fundamentals' },
    ],
  },
  {
    id: 'sd-002',
    category: 'system-design',
    level: 'mid',
    question:
      'A user reports "the site is slow". How do you find which hop is slow?',
    answer:
      'Split the request into phases first: `curl -w` with `time_namelookup` (DNS), `time_connect` (TCP), `time_appconnect` (TLS), `time_starttransfer` (TTFB) and `time_total` tells you whether it is network setup or server time. Then scope it: one user, one ISP, one region, or everyone? RUM and synthetic checks from several regions answer that. Check the CDN cache hit ratio (`x-cache` / `cf-cache-status` headers) since a drop sends load to origin. At the load balancer compare `TargetResponseTime` against total latency and split 5xx into LB-generated vs target-generated. Inside the app, distributed traces (OpenTelemetry) show which span is slow: DB, cache, or a downstream call. Common infra causes: CPU throttling from tight limits, GC pauses, connection pool exhaustion, and in-cluster DNS (ndots:5 causing several lookups per call, the conntrack race causing 5 s delays). The production lesson: slow is usually one dependency at p99, not the average, so always look at percentiles, not means.',
    keyPoints: [
      'curl timing breakdown: DNS, connect, TLS, TTFB',
      'Scope: one user, region, or everyone',
      'RUM and synthetic checks',
      'CDN cache hit ratio',
      'LB target response time vs 5xx source',
      'Distributed tracing to find the slow span',
      'p99 percentiles, not averages',
    ],
    followUp:
      'Traces show the time is spent before the request reaches the app. Where do you look next?',
    kbLinks: [
      { path: '/knowledge/observability', label: 'Observability' },
      { path: '/knowledge/request-flow', label: 'Request Flow' },
    ],
  },
  {
    id: 'sd-003',
    category: 'system-design',
    level: 'senior',
    question:
      'Explain the timeouts along client -> CDN -> LB -> ingress -> app -> DB. How should they relate, and what is the classic random 502 bug?',
    answer:
      'Request timeouts should get shorter as you go inward, so the inner layer fails first with a clear error instead of an outer layer cutting the connection mid-flight: e.g. DB query 2 s < app request 5 s < ingress 10 s < ALB idle 60 s (the ALB idle timeout default). Keep-alive idle timeouts go the other way: the backend keep-alive timeout must be longer than the load balancer idle timeout. If the backend (Node.js defaults to 5 s, Gunicorn to 2 s; NGINX only if keepalive_timeout was lowered below 60 s, its default is 75 s) closes an idle connection first, the LB can send a request down a connection that was just closed and the user gets a random 502 that never shows up in app logs. Long-running work (uploads, reports) should become async jobs rather than ever-longer timeouts. Deadlines should propagate: if the user gave up at 5 s, downstream work after that is waste, so pass gRPC deadlines or a deadline header. What breaks in production: retries layered on top of mismatched timeouts multiply load, and a timeout longer than the client wait means you do work nobody will read.',
    keyPoints: [
      'Inner timeouts shorter than outer',
      'Backend keep-alive longer than LB idle timeout',
      'ALB idle timeout default 60 seconds',
      'Random 502 from closed keep-alive connections',
      'Long work becomes async jobs',
      'Propagate deadlines downstream',
    ],
    followUp:
      'You see sporadic ALB 502s with no matching errors in the app logs. What do you check first?',
    kbLinks: [
      { path: '/knowledge/request-flow', label: 'Request Flow' },
      { path: '/knowledge/aws-networking', label: 'AWS Networking' },
    ],
  },
  {
    id: 'sd-004',
    category: 'system-design',
    level: 'mid',
    question:
      'Where does the client\'s real IP get lost on the way to your pod, and how do you preserve it?',
    answer:
      'Every proxy that terminates the TCP connection replaces the source IP with its own. At L7 (CDN, ALB, ingress) the proxy appends to `X-Forwarded-For`; the app must trust only entries added by its own proxies (take the right-most untrusted entry), otherwise clients can spoof their IP. At L4 an NLB can preserve the client IP for many target configurations, or you enable PROXY protocol v2 so the backend reads it from a header the LB prepends; the backend must be configured to expect PROXY protocol or every connection breaks. In Kubernetes, `externalTrafficPolicy: Cluster` (the default) SNATs traffic forwarded between nodes so the pod sees a node IP; `Local` keeps the client IP but only sends to nodes with a local pod, which causes uneven load and requires health checks to reflect it. CDNs add their own headers (Cloudflare `CF-Connecting-IP`, CloudFront `CloudFront-Viewer-Address`). It matters for rate limiting, geo rules, audit logs and fraud detection: rate limiting on a node or LB IP throttles everyone at once.',
    keyPoints: [
      'X-Forwarded-For appended at each L7 hop',
      'Trust only your own proxies, spoofing risk',
      'PROXY protocol v2 for L4',
      'externalTrafficPolicy Local vs Cluster SNAT',
      'Needed for rate limiting, geo rules, audit logs',
    ],
    followUp:
      'Your rate limiter suddenly throttles all users at once after a networking change. What happened?',
    kbLinks: [
      { path: '/knowledge/networking', label: 'Networking Fundamentals' },
      { path: '/knowledge/advanced-networking', label: 'Advanced Networking' },
    ],
  },

  // Load balancing
  {
    id: 'sd-005',
    category: 'system-design',
    level: 'mid',
    question:
      'ALB vs NLB: when do you pick each, and what limitations bite you with each one?',
    answer:
      'ALB is L7: routes by host, path, headers, query and method; supports HTTP/1.1, HTTP/2, gRPC and WebSocket; integrates with WAF, OIDC/Cognito auth, redirects and fixed responses; passes the client IP via `X-Forwarded-For`. NLB is L4: routes by IP and port for TCP, UDP and TLS, gives a static IP per AZ (or Elastic IPs), preserves the client IP or uses PROXY protocol v2, handles sudden spikes with very low latency, supports TLS passthrough, and is required for PrivateLink endpoint services. Pick ALB for web and APIs where you want path routing and WAF; pick NLB for non-HTTP protocols (databases, MQTT, game servers), static IPs for partner allow-listing, PrivateLink, or extreme connection counts. What bites in production: ALB has no static IP (put Global Accelerator in front if partners need one) and scales gradually, so an extreme sudden spike can need pre-warming; NLB has cross-zone load balancing off by default, so unequal target counts per AZ give uneven load; and an NLB in front of gRPC or HTTP/2 pins each long-lived connection to one backend.',
    keyPoints: [
      'ALB L7: host, path, header routing, WAF',
      'NLB L4: TCP, UDP, static IP per AZ',
      'NLB for PrivateLink and allow-listing',
      'ALB no static IP, Global Accelerator in front',
      'NLB cross-zone off by default',
    ],
    followUp:
      'A partner requires a fixed IP to allow-list, but you need path-based routing. What do you build?',
    kbLinks: [{ path: '/knowledge/aws-networking', label: 'AWS Networking' }],
  },
  {
    id: 'sd-006',
    category: 'system-design',
    level: 'senior',
    question:
      'Compare load balancing algorithms. When is each one the wrong choice?',
    answer:
      'Round robin is simple but wrong when request cost varies a lot or backends differ in size. Least outstanding requests / least connections sends to the least busy target and handles uneven request cost well (ALB supports least outstanding requests), but it can pile traffic onto a fast-failing server because a server that errors instantly looks idle; this is a classic way one broken pod eats most of the traffic. Weighted balancing handles mixed instance sizes and canaries (90/10). Hash-based / consistent hashing sends the same key to the same backend, good for caches and affinity; adding or removing a node moves only about 1/N of keys, but a hot key still overloads one node. Power of two choices (P2C: pick two random backends, send to the less loaded) is used by Envoy and is near-optimal with little coordination. In production also turn on slow start for new targets, since a cold pod (JIT, empty caches) receiving a full share of traffic immediately can fall over and flap.',
    keyPoints: [
      'Round robin: bad with uneven request cost',
      'Least connections: fast-failing server attracts traffic',
      'Weighted for canaries and mixed sizes',
      'Consistent hashing moves 1/N keys, hot key risk',
      'Power of two choices (P2C) in Envoy',
      'Slow start for cold targets',
    ],
    followUp:
      'One pod starts returning 500s in 2 ms and suddenly gets most of the traffic. Explain why and fix it.',
    kbLinks: [
      { path: '/knowledge/service-mesh', label: 'Service Mesh' },
      { path: '/knowledge/networking', label: 'Networking Fundamentals' },
    ],
  },
  {
    id: 'sd-007',
    category: 'system-design',
    level: 'mid',
    question:
      'How do load balancer health checks go wrong, and how should liveness and readiness differ?',
    answer:
      'The LB probes each target (e.g. `GET /healthz` every 10 s, healthy after N passes, unhealthy after M failures). Too shallow: the endpoint returns 200 while the app cannot reach its DB, so traffic keeps going to broken pods. Too deep: the check calls the DB, the DB has a blip, every target fails at the same moment and the LB has no healthy targets (many LBs then fail open and send to all, which may or may not save you). Rule: liveness answers "is this process stuck?" with no dependencies, because a failing liveness probe restarts the container; readiness answers "can I serve right now?" and may check critical local dependencies carefully. Kubernetes and the LB can disagree: the pod is Ready but the ALB target is still in `initial`, or the reverse during shutdown, so use readiness gates with the AWS LB Controller. Thresholds that are too slow (3 failures x 30 s) mean 90 seconds of errors before removal. The worst production pattern is a liveness probe that checks the DB: a DB slowdown restarts every pod in the fleet at once.',
    keyPoints: [
      'Shallow check hides broken dependencies',
      'Deep check fails all targets at once',
      'Liveness no dependencies, readiness can serve',
      'Fail open when no healthy targets',
      'Readiness gates to sync k8s and ALB',
      'Threshold times interval equals detection time',
    ],
    followUp:
      'Your DB had a 20-second blip and every pod in the cluster restarted. What was misconfigured?',
    kbLinks: [
      { path: '/knowledge/k8s-failures', label: 'K8s Failures' },
      { path: '/knowledge/sre', label: 'SRE' },
    ],
  },
  {
    id: 'sd-008',
    category: 'system-design',
    level: 'senior',
    question:
      'Every rolling deploy produces a small burst of 502/503 errors. Why, and how do you deploy without dropping requests?',
    answer:
      'The race: Kubernetes sends SIGTERM to the pod at the same time as it removes the pod from endpoints, and kube-proxy, the ingress controller and the ALB all learn about the removal asynchronously, so they keep sending traffic for a few seconds to a process that is already shutting down. Fix it in layers: a `preStop` hook with a short sleep (5-15 s) so the pod keeps serving while endpoints propagate; the app handles SIGTERM by stopping new connections, finishing in-flight requests, then exiting; `terminationGracePeriodSeconds` longer than preStop plus drain time; the ALB deregistration delay (default 300 s, often lowered to 30-60 s) so the LB stops new requests but lets in-flight ones finish; pod readiness gates with the AWS LB Controller so new pods are not marked Ready until the ALB sees them healthy; and PodDisruptionBudgets so node drains do not take too many replicas at once. What breaks in production: apps that exit immediately on SIGTERM, a grace period shorter than the preStop sleep, and a 300 s deregistration delay making deploys and scale-down painfully slow.',
    keyPoints: [
      'SIGTERM and endpoint removal race',
      'preStop sleep while endpoints propagate',
      'Graceful shutdown: finish in-flight requests',
      'terminationGracePeriodSeconds longer than drain',
      'ALB deregistration delay default 300 seconds',
      'Readiness gates and PodDisruptionBudgets',
    ],
    followUp:
      'How would you prove in CI or staging that a deploy drops zero requests?',
    kbLinks: [
      { path: '/knowledge/k8s-core', label: 'Kubernetes Core' },
      { path: '/knowledge/k8s-failures', label: 'K8s Failures' },
    ],
  },
  {
    id: 'sd-009',
    category: 'system-design',
    level: 'senior',
    question:
      'One backend pod is getting 3x the traffic of the others. What are the likely causes?',
    answer:
      'The most common cause is long-lived connections behind L4 balancing: HTTP/2, gRPC or keep-alive clients open one connection and every request rides it, so an L4 balancer (NLB, a plain Kubernetes Service) pins that client to one pod; fix with L7 per-request balancing (Envoy, a mesh, ALB with gRPC), client-side balancing, or a max connection age so clients reconnect. Other causes: NLB cross-zone load balancing off (the default) with unequal targets per AZ, so each AZ gets an equal share regardless of how many pods it has; hash-based routing with a hot key; sticky sessions with a few heavy users; `externalTrafficPolicy: Local` with uneven pod spread across nodes; clients that resolved DNS once and stuck to one IP; and after a scale-out, existing connections stay on old pods while new pods only get new connections. A freshly started pod receiving a burst before it is warm points to missing slow start. In production this shows up as one pod hitting CPU limits and getting throttled while HPA sees a moderate average and does not scale.',
    keyPoints: [
      'gRPC / HTTP/2 long-lived connections pinned at L4',
      'L7 or client-side balancing, max connection age',
      'Cross-zone load balancing off with uneven AZs',
      'Hot key with hash routing',
      'Sticky sessions or externalTrafficPolicy Local',
      'Scale-out does not rebalance existing connections',
    ],
    followUp:
      'You moved a service to gRPC and HPA stopped helping. Explain.',
    kbLinks: [
      { path: '/knowledge/service-mesh', label: 'Service Mesh' },
      { path: '/knowledge/advanced-networking', label: 'Advanced Networking' },
    ],
  },

  // Caching
  {
    id: 'sd-010',
    category: 'system-design',
    level: 'mid',
    question:
      'When should you add a cache, and how does cache-aside work? Why delete the key on write instead of updating it?',
    answer:
      'Add a cache when reads greatly outnumber writes, the same data is read repeatedly, the source is slow or expensive, and slightly stale data is acceptable. Do not when data must be exact at read time (balance at payment), every request is unique (low hit ratio), or the DB is fine and a missing index is the real problem. Cache-aside (lazy loading) is the default: the app checks the cache, on a miss reads the DB and writes the value with a TTL; on write it updates the DB then deletes the key. Read-through puts that logic in the cache layer; write-through writes cache and DB synchronously (fresh but slower writes); write-behind flushes to the DB asynchronously and risks data loss if the cache dies. Delete instead of update because two concurrent writers can update the cache in the opposite order to the DB and leave it permanently wrong; a delete forces the next read to load the current value. In production a cache is a new dependency that can fail and a second copy of the truth that can be wrong, and teams often discover their DB can no longer survive without it.',
    keyPoints: [
      'Read-heavy, repeated reads, stale acceptable',
      'Cache-aside: miss loads DB, set with TTL',
      'Delete key on write, not update',
      'Concurrent writer race leaves stale value',
      'Write-behind risks data loss',
      'Cache is a new failure point',
    ],
    followUp:
      'What hit ratio would make you remove a cache, and how would you measure the impact first?',
    kbLinks: [{ path: '/knowledge/database-scaling', label: 'Database Scaling' }],
  },
  {
    id: 'sd-011',
    category: 'system-design',
    level: 'senior',
    question:
      'How do you invalidate a cache, and what race condition still serves stale data after a delete?',
    answer:
      'Options from simplest: TTL only (bounded staleness, choose by how stale is acceptable: seconds for prices, hours for descriptions); explicit delete on write; event-driven invalidation where CDC (Debezium) or domain events publish "product 42 changed" and consumers delete keys, which decouples writers from cache knowledge; versioned keys (`product:42:v17`, or hashed asset filenames on a CDN that can be cached forever); and CDN purge APIs for HTML and API responses, which take seconds to propagate and are usually rate-limited, so a design that needs thousands of purges per second is wrong. The classic race: a reader misses, loads the old value from the DB, a writer updates the DB and deletes the key, then the slow reader writes the old value back, and it stays stale until the TTL expires. Mitigations: always keep a TTL as a safety net, delayed double-delete, or versioning. In production the struggle is that invalidation logic spreads across every writer, and one forgotten code path (a batch job, an admin tool writing directly to the DB) leaves stale data with no error anywhere.',
    keyPoints: [
      'TTL as bounded staleness and safety net',
      'Explicit delete on write',
      'Event-driven invalidation via CDC',
      'Versioned keys and hashed asset names',
      'CDN purge propagation and rate limits',
      'Stale read-back race after delete',
    ],
    followUp:
      'A batch job updates prices directly in the DB at night. How do you keep the cache correct?',
    kbLinks: [{ path: '/knowledge/database-scaling', label: 'Database Scaling' }],
  },
  {
    id: 'sd-012',
    category: 'system-design',
    level: 'senior',
    question:
      'What is a cache stampede (thundering herd) and how do you prevent it?',
    answer:
      'A popular key expires and thousands of concurrent requests miss at the same moment; all of them query the DB for the same value, the DB slows or falls over, and the cache never gets refilled because the rebuild queries keep timing out. Prevention: request coalescing / single-flight so only one request rebuilds the key while others wait or get the stale value (a Redis lock with `SET key value NX PX`); serve stale while revalidating in the background (`stale-while-revalidate` on CDNs); jittered TTLs (`300 + random(0, 60)`) so keys loaded together do not expire together; probabilistic early refresh before expiry; and warming the cache before sending traffic after a deploy or a cache cluster restart. The same thing happens at a larger scale when a whole cache node or cluster restarts empty, and at deploy time when a cache key format changes and every key misses at once. In production the stampede is often triggered by something unrelated, like a key format change shipped in an ordinary release.',
    keyPoints: [
      'Popular key expires, mass misses hit DB',
      'Request coalescing / single-flight lock',
      'Stale-while-revalidate',
      'Jittered TTLs',
      'Probabilistic early refresh',
      'Warm cache after restart or deploy',
    ],
    followUp:
      'You change the cache key format in a release. What happens at deploy time and how do you roll it out safely?',
    kbLinks: [
      { path: '/knowledge/database-scaling', label: 'Database Scaling' },
      { path: '/knowledge/sre', label: 'SRE' },
    ],
  },
  {
    id: 'sd-013',
    category: 'system-design',
    level: 'senior',
    question:
      'Your Redis cache cluster goes down. What happens to the system, and how should you have designed for it?',
    answer:
      'If the cache is holding up the DB, losing it sends the full read load to the DB: at a 95% hit ratio the DB suddenly sees 20x its usual reads and may not survive, which turns a cache outage into a full outage. Design for it: know your DB headroom without the cache and load-test that scenario; wrap cache calls in a circuit breaker with short timeouts, fall through to the DB with a concurrency limit, and shed or degrade the rest (serve defaults, hide non-critical widgets); run replicas with automatic failover (ElastiCache Multi-AZ, Redis Sentinel, Redis Cluster); and bring it back gradually, because an empty cache after recovery is another stampede. Never keep the only copy of important data in a cache unless it is configured and operated as a database with persistence and backups. Production struggles: client libraries with long default timeouts that make every request hang instead of failing fast, failovers that change the primary endpoint while clients cache the old DNS, and session data stored only in Redis logging every user out.',
    keyPoints: [
      'Full read load falls on the DB',
      'Know DB headroom without cache, load-test it',
      'Circuit breaker, short timeouts, fail fast',
      'Concurrency limit and graceful degradation',
      'Replicas with automatic failover',
      'Recover gradually, empty cache stampede',
    ],
    followUp:
      'How would you test this failure safely before it happens for real?',
    kbLinks: [
      { path: '/knowledge/database-scaling', label: 'Database Scaling' },
      { path: '/knowledge/incident', label: 'Incident Response' },
    ],
  },
  {
    id: 'sd-014',
    category: 'system-design',
    level: 'senior',
    question:
      'What are hot keys and cache penetration, and how do you handle each?',
    answer:
      'A hot key is one key getting a huge share of traffic (a flash-sale product, a celebrity profile). In a sharded cache it lives on one node, which saturates its CPU or network while the other nodes idle, so adding nodes does not help. Fixes: a local in-process cache in front of Redis for a few seconds, which absorbs most reads; replicating the key under suffixes (`product:42#1`..`#N`) and reading a random one; read replicas for that shard; and detection via `redis-cli --hotkeys` with an LFU eviction policy or per-key client metrics. Cache penetration is requests for keys that do not exist: they always miss and always hit the DB, so a bug or an attacker iterating random IDs bypasses the cache entirely. Fixes: negative caching (cache "not found" with a short TTL), a Bloom filter of existing IDs in front of the DB, input validation and per-client rate limiting. Related Redis struggles in production: big keys (multi-MB values) and commands like `KEYS *` block everyone because Redis executes commands on a single thread, so use `SCAN`.',
    keyPoints: [
      'Hot key saturates one shard',
      'Local in-process cache in front',
      'Replicate key with random suffix',
      'Penetration: missing keys always hit DB',
      'Negative caching with short TTL',
      'Bloom filter of existing IDs',
    ],
    followUp:
      'A flash sale starts in 10 minutes for a single product. What do you change right now?',
    kbLinks: [{ path: '/knowledge/database-scaling', label: 'Database Scaling' }],
  },
  {
    id: 'sd-015',
    category: 'system-design',
    level: 'senior',
    question:
      'How do you cache API responses and a dynamic site at the CDN, and what is the biggest risk?',
    answer:
      'Static assets get hashed filenames and `Cache-Control: public, max-age=31536000, immutable`, so they can be cached forever and new deploys get new names. `index.html` gets `no-cache` (revalidate every time) so a deploy shows up immediately. Public API data can use `Cache-Control: public, s-maxage=60, stale-while-revalidate=30`; anything user-specific gets `private` or `no-store`. Cache key design is the core skill: include only what changes the response (path, specific query params, `Accept-Language` if localized). Including all headers and cookies drops the hit ratio to near zero; forgetting one that matters serves the wrong variant. The biggest risk is caching a personalized or authenticated response publicly, so one user sees another user\'s account page; default to never caching responses to requests with an `Authorization` header or session cookie. Other production struggles: purges that propagate slowly or are rate-limited, an origin sending `Set-Cookie` on every response which blocks caching, and a misconfigured cache that sends everything to origin and quietly multiplies origin load.',
    keyPoints: [
      'Hashed assets with long max-age immutable',
      'index.html no-cache',
      's-maxage and stale-while-revalidate for APIs',
      'Cache key includes only varying inputs',
      'Never cache authenticated or personalized responses',
      'Private or no-store for user data',
    ],
    followUp:
      'Users report seeing someone else\'s name in the header after a CDN change. What do you do in the first 10 minutes?',
    kbLinks: [
      { path: '/knowledge/request-flow', label: 'Request Flow' },
      { path: '/knowledge/incident', label: 'Incident Response' },
    ],
  },

  // Message brokers and queues
  {
    id: 'sd-016',
    category: 'system-design',
    level: 'mid',
    question:
      'When do you need a message broker, and how do you choose between SQS, SNS, Kafka and RabbitMQ?',
    answer:
      'Use a broker for decoupling (the order service publishes `OrderPlaced` and does not wait for email, analytics and inventory), load leveling (a 10x burst lands in the queue and workers drain at a rate the DB can handle), slow or unreliable work (respond `202 Accepted`, process in the background), fan-out, and replayable event streams. It is the wrong choice when the caller needs the result now, when volume is low with one consumer (a DB table with `SELECT ... FOR UPDATE SKIP LOCKED` works), or when the team cannot operate and debug an async system. SQS Standard is a queue with competing consumers and best-effort ordering, retained until consumed (up to 14 days), no replay; SQS FIFO gives strict ordering per message group at lower throughput. SNS and EventBridge are push pub/sub for fan-out and rule-based routing; the common AWS pattern is SNS -> multiple SQS queues so each consumer gets its own buffer. RabbitMQ is a broker with exchanges for complex routing and per-message acks. Kafka and Kinesis are partitioned append-only logs: strict ordering per partition, time or size retention, consumers track offsets and can replay, built for high-throughput streams and CDC. In production, async systems move failures out of sight: a request "succeeds" and the work fails silently later.',
    keyPoints: [
      'Decoupling, load leveling, fan-out',
      'Wrong when caller needs result now',
      'SQS queue, competing consumers, no replay',
      'SNS fan-out to multiple SQS queues',
      'Kafka partitioned log, replay, offsets',
      'Ordering per partition or message group',
    ],
    followUp:
      'Three teams want to consume the same order events at different speeds. Which design, and why?',
    kbLinks: [{ path: '/knowledge/k8s-patterns', label: 'K8s Patterns' }],
  },
  {
    id: 'sd-017',
    category: 'system-design',
    level: 'senior',
    question:
      'Explain at-most-once, at-least-once and exactly-once delivery. How do you make a consumer idempotent?',
    answer:
      'At-most-once acks before processing, so a crash loses the message; acceptable only for data you can lose. At-least-once acks after processing, so a crash after processing but before the ack redelivers the message; this is the default for almost every system. Exactly-once end to end is really at-least-once delivery plus idempotent processing: Kafka provides exactly-once semantics within Kafka (idempotent producer plus transactions for read-process-write between topics), but the moment you write to an external DB or call an API you need idempotency yourself. So assume duplicates. Idempotent consumers: store processed message ids in a table with a unique constraint and insert the id in the same DB transaction as the business change, skipping on conflict; prefer naturally idempotent operations (`SET status = \'shipped\'` is, `balance = balance - 10` is not); apply upserts only when `event.version > row.version`; and pass an idempotency key to external providers such as payment APIs. Production struggle: dedup stored in a different place than the business write (e.g. Redis) leaves a crash window where the side effect happened but the id was never recorded.',
    keyPoints: [
      'At-least-once is the default',
      'Exactly-once is at-least-once plus idempotency',
      'Kafka exactly-once only within Kafka',
      'Processed id with unique constraint, same transaction',
      'Version checks on upserts',
      'Idempotency key to external APIs',
    ],
    followUp:
      'A customer was emailed the same receipt four times. Walk through the likely causes.',
    kbLinks: [{ path: '/knowledge/k8s-patterns', label: 'K8s Patterns' }],
  },
  {
    id: 'sd-018',
    category: 'system-design',
    level: 'senior',
    question:
      'Your service inserts an order into the DB and then publishes `OrderPlaced`. What is wrong with that, and how do you fix it?',
    answer:
      'This is the dual-write problem: if the process crashes, or the broker is unavailable, between the DB commit and the publish, the order exists but no event was ever sent, so inventory and email never happen; publishing first has the reverse problem (event for an order that rolled back). You cannot make two systems commit atomically without a distributed transaction. The standard fix is the transactional outbox: in the same DB transaction, insert the order and a row into an `outbox` table; a separate relay (a poller or CDC such as Debezium reading the DB log) publishes outbox rows and marks them sent. Delivery is at-least-once, so consumers must be idempotent. An alternative is CDC directly on the business tables, with no outbox table, but the events then mirror table structure instead of being designed domain events. Production struggles: the relay becomes a critical component that needs monitoring (outbox row age), the outbox table grows unless cleaned up, and relay failover can republish a batch, which is fine only if consumers really are idempotent.',
    keyPoints: [
      'Dual-write problem: crash between commit and publish',
      'Transactional outbox in same DB transaction',
      'Relay via poller or CDC (Debezium)',
      'At-least-once, idempotent consumers',
      'Monitor outbox age, clean up table',
    ],
    followUp:
      'How would you alert if the outbox relay silently stopped publishing?',
    kbLinks: [{ path: '/knowledge/database-scaling', label: 'Database Scaling' }],
  },
  {
    id: 'sd-019',
    category: 'system-design',
    level: 'senior',
    question:
      'How do you guarantee messages for the same entity are processed in order, and what breaks that ordering?',
    answer:
      'Kafka orders messages per partition only: partition by key (`order_id`) so all events for one order land on the same partition, which one consumer in the group reads at a time. Global ordering across all keys means one partition and no parallelism. In SQS FIFO, set `MessageGroupId = order_id` to get ordering within the group and parallelism across groups. Things that break ordering in production: retries that re-queue a failed message behind newer ones; increasing the partition count, which remaps keys to different partitions so old and new events for one key sit in different partitions for a while; producer retries without idempotence (set `enable.idempotence=true`); multiple producers writing the same key; and consumers that process a batch in parallel threads. Often the more robust design is to make consumers tolerate disorder: carry a version or sequence number in each event and ignore events older than the state already applied.',
    keyPoints: [
      'Kafka ordering per partition only',
      'Partition key per entity (order_id)',
      'SQS FIFO MessageGroupId',
      'Adding partitions remaps keys',
      'Retries and producer idempotence',
      'Version numbers to tolerate disorder',
    ],
    followUp:
      'You need to double the partition count of a busy topic. How do you do it without breaking consumers?',
    kbLinks: [{ path: '/knowledge/k8s-patterns', label: 'K8s Patterns' }],
  },
  {
    id: 'sd-020',
    category: 'system-design',
    level: 'mid',
    question:
      'Explain the SQS visibility timeout and its classic bug, and how a dead-letter queue should be operated.',
    answer:
      'When a consumer receives an SQS message it becomes invisible to other consumers for the visibility timeout (default 30 seconds). If the consumer deletes it in time, it is done; if not, it becomes visible again and another consumer receives it. Classic bug: processing takes 45 s with a 30 s timeout, so a second consumer picks it up while the first is still working, producing duplicates, and the receive count climbs until the message lands in the DLQ even though nothing was really wrong. Fix: set the timeout above worst-case processing time, or extend it with `ChangeMessageVisibility` as a heartbeat; use long polling (`WaitTimeSeconds` up to 20) to cut empty receives and cost. A DLQ catches messages after `maxReceiveCount` failed attempts (the redrive policy) so a poison message does not loop forever. Operating it: alert on DLQ depth above zero, since a DLQ nobody watches is just a slower way to lose data; keep error context; have redrive tooling to replay after fixing the bug (consumers must be idempotent); and send permanent errors such as validation failures straight to the DLQ instead of wasting retries.',
    keyPoints: [
      'Visibility timeout default 30 seconds',
      'Processing longer than timeout causes duplicates',
      'ChangeMessageVisibility heartbeat',
      'DLQ after maxReceiveCount',
      'Alert on DLQ depth above zero',
      'Redrive after fix, idempotent consumers',
    ],
    followUp:
      'The DLQ has 40,000 messages after a bad deploy. How do you recover safely?',
    kbLinks: [{ path: '/knowledge/observability', label: 'Observability' }],
  },
  {
    id: 'sd-021',
    category: 'system-design',
    level: 'senior',
    question:
      'What goes wrong when running Kafka in production, and how do you handle consumers falling behind?',
    answer:
      'Consumer group rebalances: a consumer exceeds `max.poll.interval.ms` between polls, gets kicked, the group rebalances and processing pauses for everyone, the slow consumer rejoins and it repeats; fix with smaller batches, faster processing, the cooperative sticky assignor and static membership. Partition count caps parallelism (at most one consumer per partition per group, so extra consumers sit idle), cannot be reduced, and increasing it remaps keys. Durability needs `acks=all`, `min.insync.replicas=2` and replication factor 3, or acknowledged writes can be lost when a broker dies. Skewed keys create hot partitions; disks must be sized for retention x throughput, and a full broker disk is an outage. For backpressure, monitor consumer lag per partition and the age of the oldest unprocessed message, which says more than depth; autoscale consumers on lag (KEDA), but only up to the partition count and only as far as the downstream DB can take. The nastiest failure: if consumers fall behind for longer than retention, data is deleted before it is ever read. Managed Kafka (MSK, Confluent) is usually worth it.',
    keyPoints: [
      'Consumer group rebalance storms',
      'max.poll.interval.ms, cooperative sticky assignor',
      'Partitions cap consumer parallelism',
      'acks=all, min.insync.replicas, replication factor 3',
      'Monitor consumer lag per partition',
      'Lag beyond retention deletes unread data',
    ],
    followUp:
      'Lag on one partition keeps growing while the others are near zero. What is going on?',
    kbLinks: [
      { path: '/knowledge/observability', label: 'Observability' },
      { path: '/knowledge/autoscaling', label: 'Autoscaling' },
    ],
  },

  // Databases and consistency
  {
    id: 'sd-022',
    category: 'system-design',
    level: 'senior',
    question:
      'Your Postgres primary is at 90% CPU. What are your options, in order, and what are the struggles with read replicas?',
    answer:
      'Cheapest and safest first: find the queries (`pg_stat_statements`, Performance Insights), since a few usually dominate, then add an index, fix an N+1, or stop selecting wide rows; add connection pooling if the CPU goes to connection churn; cache hot reads; add read replicas for reads that tolerate lag; scale vertically, which is minutes of work and often the right call; move workloads out (analytics to a warehouse, search to OpenSearch, queues out of the DB); partition big tables, often by time; and shard only when one primary truly cannot hold the writes, because sharding is a one-way door. Replica struggles in production: replication lag means a user writes then reads from a replica and does not see their own write, so route reads to the primary for a short window after a write or per session; lag spikes under heavy writes or long queries on the replica; replicas do nothing for write throughput; and failover with async replication can lose the last transactions, while apps that cache DNS (JVM defaults are a classic) keep connecting to the old endpoint.',
    keyPoints: [
      'Find queries first: pg_stat_statements, indexes',
      'Connection pooling',
      'Read replicas for lag-tolerant reads',
      'Vertical scale before sharding',
      'Replication lag and read-your-writes',
      'Sharding is a one-way door',
    ],
    followUp:
      'Users say their profile change "did not save" but it is in the DB. What is happening?',
    kbLinks: [{ path: '/knowledge/database-scaling', label: 'Database Scaling' }],
  },
  {
    id: 'sd-023',
    category: 'system-design',
    level: 'senior',
    question:
      'The DB went down during a traffic spike, but query load looked normal. Why can\'t Postgres handle 10,000 connections, and what do you do?',
    answer:
      'Postgres uses a process per connection: each costs memory and adds context switching and lock contention, and throughput usually peaks at a few hundred active connections. Connection count is a product: 200 pods x a pool of 20 = 4,000 connections, even if most are idle. That is why many "DB outages" are really an HPA scale-out: autoscaling pods silently multiplies DB connections until the DB hits `max_connections` or runs out of memory. Fixes: put PgBouncer or RDS Proxy in transaction pooling mode so thousands of client connections are multiplexed onto tens of real DB connections; right-size app pools and calculate the total as max replicas x pool size; cap HPA max replicas with the DB in mind; and alert on DB connection count. Caveat with transaction pooling: session-level features (`SET`, advisory locks, prepared statements in older setups) behave differently, so test the app against the pooler, not just the DB.',
    keyPoints: [
      'Process per connection in Postgres',
      'Pods x pool size = total connections',
      'HPA scale-out multiplies DB connections',
      'PgBouncer or RDS Proxy transaction pooling',
      'Session features break with transaction pooling',
      'Alert on connection count, cap max replicas',
    ],
    followUp:
      'How would you size the pool per pod for a service that scales from 10 to 150 replicas?',
    kbLinks: [
      { path: '/knowledge/database-scaling', label: 'Database Scaling' },
      { path: '/knowledge/autoscaling', label: 'Autoscaling' },
    ],
  },
  {
    id: 'sd-024',
    category: 'system-design',
    level: 'senior',
    question:
      'How do you run a zero-downtime schema migration, for example renaming a column on a large, busy table?',
    answer:
      'Use expand / contract (parallel change). Expand: add the new column or table, nullable, unused by code, fully backward compatible. Deploy code that writes to both old and new. Backfill existing rows in small batches to avoid long locks and replication lag spikes. Deploy code that reads from the new column. Stop writing the old one. Contract: drop the old column in a later release. Each step must work with both the old and the new app version, because during a rolling deploy both run side by side, and a rollback must also be safe. What breaks in production: `ALTER TABLE` operations that rewrite the table or take an exclusive lock (changing a column type, adding a column with a volatile default, creating an index without `CONCURRENTLY`); a migration waiting on a lock behind a long-running query, which then blocks every other query queued behind it (set a `lock_timeout`); and backfills that saturate replicas and cause replication lag that read-your-writes logic does not expect.',
    keyPoints: [
      'Expand / contract (parallel change)',
      'Write both, backfill in batches, read new',
      'Old and new app versions run side by side',
      'Avoid table rewrites and exclusive locks',
      'CREATE INDEX CONCURRENTLY',
      'lock_timeout to avoid lock queues',
    ],
    followUp:
      'A migration has been "running" for 10 minutes and the API is timing out. What do you check?',
    kbLinks: [
      { path: '/knowledge/database-scaling', label: 'Database Scaling' },
      { path: '/knowledge/cicd', label: 'CI/CD' },
    ],
  },

  // Multi-region and global traffic
  {
    id: 'sd-025',
    category: 'system-design',
    level: 'senior',
    question:
      'How do you route users around the world to the nearest healthy region? Compare DNS-based routing with anycast.',
    answer:
      'DNS-based routing with Route 53: latency-based records answer with the region that has the lowest measured latency from the user\'s resolver; geolocation routes by country or continent (needed for compliance); geoproximity routes by distance with a bias; weighted records shift traffic gradually or canary a region; failover records pair primary and secondary with health checks; and you combine them, latency routing on top with a health check on each regional record. DNS limits: resolvers and clients cache answers and some ignore TTLs; the decision is based on the resolver\'s location, not the user\'s (EDNS Client Subnet helps with public resolvers); and failover takes TTL plus health check time. Anycast (AWS Global Accelerator, Cloudflare, GCP global load balancing) announces the same static IPs from many edges via BGP; users enter the provider backbone at the nearest edge and are sent to the nearest healthy regional endpoint, with failover in seconds, no DNS caching problem, and static IPs for allow-listing. CloudFront picks an edge via DNS by default; its anycast static IPs are an opt-in feature (for allow-listing or zero-rating), so the AWS anycast front door for regional endpoints is still Global Accelerator. In production the struggle with DNS failover is clients still hitting the dead region for minutes after you flipped the record.',
    keyPoints: [
      'Route 53 latency, geolocation, weighted, failover',
      'Health check per regional record',
      'DNS caching and TTLs delay failover',
      'Resolver location, not user location',
      'Anycast static IPs via BGP (Global Accelerator)',
      'CloudFront routes by DNS by default (anycast static IPs are opt-in)',
    ],
    followUp:
      'You fail over a region with Route 53 and 15% of traffic still hits the dead region 10 minutes later. Why?',
    kbLinks: [
      { path: '/knowledge/multi-region', label: 'Multi-Region' },
      { path: '/knowledge/aws-networking', label: 'AWS Networking' },
    ],
  },
  {
    id: 'sd-026',
    category: 'system-design',
    level: 'senior',
    question:
      'What are your options for replicating data across regions, and how does PACELC explain the trade-off?',
    answer:
      'CAP says that during a network partition you either refuse some requests to stay consistent or keep answering and risk stale or conflicting data. PACELC adds the everyday case: else, without a partition, you trade latency against consistency; synchronous replication to another region makes every write wait a cross-region round trip, async is fast but a failover can lose recent writes. Options: a single writer with async replicas (Aurora Global Database, cross-region RDS replicas) gives local reads, writes paying the trip to one region, typical lag around a second, and failover by promoting a secondary; multi-writer with conflict resolution (DynamoDB Global Tables with last-writer-wins, Cassandra) gives local writes everywhere, but concurrent updates to the same item conflict and one silently wins; partitioning data by home region gives local, conflict-free writes but requires the routing layer to know each user\'s home; globally consistent databases (Spanner, CockroachDB) use consensus and pay cross-region latency per write. You cannot have local-latency writes everywhere and strong consistency, so choose per data type: catalog single-writer, cart multi-writer, payments single-writer strongly consistent. In production, last-writer-wins on skewed clocks loses data silently.',
    keyPoints: [
      'CAP: consistency vs availability under partition',
      'PACELC: latency vs consistency otherwise',
      'Single writer + async replicas (Aurora Global)',
      'Multi-writer last-writer-wins conflicts',
      'Partition by home region',
      'Choose per data type',
    ],
    followUp:
      'Which of your services could tolerate last-writer-wins, and which absolutely cannot?',
    kbLinks: [
      { path: '/knowledge/multi-region', label: 'Multi-Region' },
      { path: '/knowledge/database-scaling', label: 'Database Scaling' },
    ],
  },
  {
    id: 'sd-027',
    category: 'system-design',
    level: 'senior',
    question:
      'Walk me through a regional failover step by step. What actually goes wrong when teams do it for real?',
    answer:
      'Detect with synthetic checks from several external locations, regional endpoint health checks and error-rate SLO alerts, requiring several consecutive failures to avoid flapping. Decide: traffic shifting for stateless tiers can be automated, but promoting the database is often a manual approval because of data loss and split-brain risk. Shift traffic by marking the region unhealthy in Route 53 or Global Accelerator, or changing weights, while watching the surviving region\'s capacity. Promote the secondary database and repoint apps. Communicate on the status page and incident channel. Fail back later, carefully: resync data, then shift gradually. What goes wrong: the standby cannot take the load (autoscaling too slow, vCPU, IP or NAT quotas too low in the passive region); hidden dependencies on the failed region (CI, the container registry, a secrets store, DNS zone management, a control plane that only lives there); split brain, where both regions accept writes, so fence the old primary first; DNS caching keeps clients on the dead region; data in the replication lag window is lost and must be reconciled; and the runbook was never tested. Run game days regularly.',
    keyPoints: [
      'Detect with external synthetics, avoid flapping',
      'Manual approval for DB promotion',
      'Standby capacity and quotas',
      'Hidden dependencies on the failed region',
      'Split brain: fence the old primary',
      'Game days to test failover',
    ],
    followUp:
      'Name three dependencies in your current stack that would silently live in only one region.',
    kbLinks: [
      { path: '/knowledge/multi-region', label: 'Multi-Region' },
      { path: '/knowledge/incident', label: 'Incident Response' },
    ],
  },
  {
    id: 'sd-028',
    category: 'system-design',
    level: 'senior',
    question:
      'What is a cell-based architecture, and how do cells and shuffle sharding reduce blast radius?',
    answer:
      'Split the system into many identical, independent cells, each a full stack of services plus its own data, each serving a subset of customers, with a thin routing layer that maps customer -> cell. A bad deploy, a poison request or a noisy tenant then affects only one cell\'s customers. Scaling means adding cells rather than growing one giant cluster, and each cell has a known maximum size you have load-tested. Deploys go cell by cell, so a bad release is caught at a small blast radius. Shuffle sharding goes further: each customer is mapped to a random subset of nodes, so a poison customer only hurts the few customers that share its exact subset. Regions are a coarse form of cell, and cells usually exist within regions too. What breaks in production: the router becomes the most critical component and must stay very simple and highly available; migrating customers between cells is hard; cross-cell features (global search, analytics, admin views) need separate paths; and a single giant tenant can outgrow a cell.',
    keyPoints: [
      'Independent cells, each a full stack with data',
      'Thin routing layer maps customer to cell',
      'Blast radius limited to one cell',
      'Deploy cell by cell',
      'Shuffle sharding',
      'Router is critical, cross-cell features hard',
    ],
    followUp:
      'How would you decide the maximum size of a cell?',
    kbLinks: [
      { path: '/knowledge/multi-region', label: 'Multi-Region' },
      { path: '/knowledge/sre', label: 'SRE' },
    ],
  },

  // Resilience and rate limiting
  {
    id: 'sd-029',
    category: 'system-design',
    level: 'senior',
    question:
      'How can retries turn a small slowdown into an outage, and how do you retry safely?',
    answer:
      'A dependency slows down, callers time out and retry, load on the dependency doubles or triples, it gets slower, and more retries follow. With retries at every layer (client 3x, gateway 3x, service 3x) one user request becomes 27 calls to the struggling dependency: a retry storm. Safe retries: exponential backoff with jitter so clients do not retry in sync; a retry budget (e.g. retries capped at 10% of requests, beyond that fail fast); retry at one layer only, usually closest to the caller; retry only idempotent operations (GET, or POST with an idempotency key); never retry errors that will not change (400, 401, 404); and a circuit breaker that, after N failures, stops calling for a cool-down, then lets a few test requests through (half-open). Production struggle: retries are configured in many places nobody sees together (SDK defaults, the mesh, the ingress, the app), so the real amplification factor is unknown until an incident reveals it.',
    keyPoints: [
      'Retry storm multiplies load across layers',
      'Exponential backoff with jitter',
      'Retry budget',
      'Retry at one layer only',
      'Only idempotent operations',
      'Circuit breaker with half-open state',
    ],
    followUp:
      'How do you find every place in your stack that currently retries a call to the payments-api?',
    kbLinks: [
      { path: '/knowledge/sre', label: 'SRE' },
      { path: '/knowledge/service-mesh', label: 'Service Mesh' },
    ],
  },
  {
    id: 'sd-030',
    category: 'system-design',
    level: 'senior',
    question:
      'Where do you put rate limiting, which algorithm do you use, and how do you do it across many instances?',
    answer:
      'Layers: the edge / WAF limits per IP (crude, protects everything); the API gateway or ingress limits per API key or user; the service limits per tenant or per expensive operation; and outbound limits keep you under a third party\'s quota. Algorithms: token bucket (tokens refill at rate R up to burst B, each request takes one; allows bursts with a smooth average, the most common); leaky bucket (constant outflow, smooths bursts); fixed window (count per minute, simple, but allows 2x bursts at window edges); sliding window (fixes the edge problem with a bit more state). Distributed: a shared counter in Redis (atomic `INCR` with expiry, or a Lua script for token bucket), or local limits per instance (limit / N instances), which is approximate but has no dependency. Return 429 with `Retry-After`. Production struggles: the Redis limiter becomes a dependency on the hot path, so decide whether it fails open or closed; per-IP limits punish users behind a shared NAT or corporate proxy; and local limits drift when the instance count changes with autoscaling.',
    keyPoints: [
      'Edge per IP, gateway per API key, service per tenant',
      'Token bucket allows bursts',
      'Fixed window edge burst problem',
      'Sliding window',
      'Shared counter in Redis vs local per instance',
      '429 with Retry-After, fail open or closed',
    ],
    followUp:
      'Your Redis-backed rate limiter goes down. Should requests be allowed or rejected?',
    kbLinks: [
      { path: '/knowledge/sre', label: 'SRE' },
      { path: '/knowledge/request-flow', label: 'Request Flow' },
    ],
  },
  {
    id: 'sd-031',
    category: 'system-design',
    level: 'senior',
    question:
      'Your public API gets a sudden 10x traffic spike. What breaks, in order, and what is the difference between load shedding, rate limiting and autoscaling?',
    answer:
      'What breaks, roughly in order: pods saturate CPU, latency rises, connection pools exhaust, DB connections max out, requests time out, retries add more load, and errors cascade to dependent services. Rate limiting gives per-client fairness ("you have used your quota"). Load shedding protects the service as a whole regardless of who is asking: reject early (503) when concurrency, queue time or CPU passes a threshold so the requests you do accept still finish in time, and shed low-priority traffic (background sync, analytics) before checkout. Autoscaling adds capacity but takes minutes (HPA sync, node provisioning, image pull, warmup); shedding covers the gap, and without it the service can collapse before new capacity arrives. Without shedding you get goodput collapse: servers are 100% busy but every response arrives after the client already gave up. What you want in place: CDN absorbing cacheable traffic, WAF and per-IP limits for bots, per-key rate limits, HPA on a leading metric (RPS or concurrency) with headroom, Karpenter for fast nodes, queues for non-urgent work, a DB connection pooler and graceful degradation (turn off recommendations, serve cached results).',
    keyPoints: [
      'Cascade: CPU, latency, pools, DB connections, retries',
      'Rate limiting is per-client fairness',
      'Load shedding protects the whole service',
      'Autoscaling takes minutes',
      'Goodput collapse',
      'Graceful degradation, shed low priority first',
    ],
    followUp:
      'How would you decide which endpoints get shed first, and where does that decision live?',
    kbLinks: [
      { path: '/knowledge/autoscaling', label: 'Autoscaling' },
      { path: '/knowledge/sre', label: 'SRE' },
    ],
  },

  // Full design scenarios
  {
    id: 'sd-032',
    category: 'system-design',
    level: 'senior',
    question:
      'Design the backend for a global e-commerce checkout with users in the US, EU and APAC.',
    answer:
      'Requirements first: checkout must never double-charge or lose an order, catalog browsing must be fast everywhere, EU personal data stays in the EU. Routing: CDN plus Route 53 latency routing (or Global Accelerator) to the nearest region, and after login the user\'s home region for personal data. Data per type: the catalog has a single writer replicated read-only to all regions and is heavily cached at the CDN; the cart is regional and can tolerate merges; orders and payments are strongly consistent in the user\'s home region, with an idempotency key per checkout attempt passed to the payment provider. Async: `OrderPlaced` via a transactional outbox to Kafka or SNS + SQS, consumed by inventory, email and fulfillment; consumers are idempotent and DLQs alert. Inventory is reserved at checkout with a TTL, with a saga that releases it if payment fails. Failure modes: a region outage mid-checkout means failing over the orders DB with RPO above zero, so reconcile against the payment provider using idempotency keys; a flash sale on one item needs queued purchases, capped concurrency and shedding; a slow payment provider needs timeouts, a circuit breaker and a "we will email you" path.',
    keyPoints: [
      'Idempotency key per checkout attempt',
      'Data model per type: catalog, cart, orders',
      'Home region for personal data, residency',
      'Transactional outbox and idempotent consumers',
      'Inventory reservation with saga compensation',
      'Reconcile with payment provider after failover',
      'Flash sale: queue, cap concurrency, shed',
    ],
    followUp:
      'The payments-api region fails mid-checkout. How do you guarantee no customer was charged twice?',
    kbLinks: [
      { path: '/knowledge/multi-region', label: 'Multi-Region' },
      { path: '/knowledge/database-scaling', label: 'Database Scaling' },
    ],
  },
  {
    id: 'sd-033',
    category: 'system-design',
    level: 'senior',
    question:
      'Design a notification system that sends 50 million push, email and SMS messages per day.',
    answer:
      'Estimate: about 600 per second on average, with big spikes from campaigns, so it is bursty and queue-based by design. The API accepts a request, validates it, checks user preferences and opt-outs, and enqueues per channel, with separate queues so a slow SMS provider cannot block push. Workers per channel call the providers (APNs, FCM, an email provider, an SMS provider) with per-provider rate limits and retries with backoff and jitter. Priority queues keep password resets and 2FA codes from waiting behind a marketing blast. Dedup and idempotency keys stop retries from sending twice. A DLQ plus per-notification status tracking (sent, delivered, failed, bounced) closes the loop, and workers autoscale on queue depth or age (KEDA). What breaks in production: a provider outage (fail over to a second provider); provider rate limits throttling you mid-campaign; a backlog making 2FA codes arrive after they expire, so alert on age of oldest message per priority, not just depth; duplicate sends after worker restarts; and email deliverability damage from sending too fast or to bounced addresses.',
    keyPoints: [
      'Queue-based, bursty campaigns',
      'Separate queue per channel',
      'Priority queue for 2FA and password reset',
      'Per-provider rate limits and backoff',
      'Dedup with idempotency keys',
      'Alert on age of oldest message',
      'Fail over to a second provider',
    ],
    followUp:
      'A marketing campaign of 20 million emails starts and 2FA codes are delayed. What do you change?',
    kbLinks: [
      { path: '/knowledge/autoscaling', label: 'Autoscaling' },
      { path: '/knowledge/observability', label: 'Observability' },
    ],
  },
  {
    id: 'sd-034',
    category: 'system-design',
    level: 'mid',
    question:
      'Design a URL shortener for 100 million new links and 10 billion redirects per month.',
    answer:
      'Estimate: 100M writes per month is about 40 per second; 10B redirects per month is about 4,000 per second on average, so plan for roughly 20,000 per second at peak; read:write is 100:1; storage is about 100M x 500 bytes x 5 years, roughly 3 TB. Write path: API -> generate an ID (a counter range allocated per instance and base62-encoded, or random with a collision check) -> store in DynamoDB or Postgres. Read path: CDN / edge -> redirect service -> Redis for hot links -> DB. Return 301 (cached by browsers, so you lose click analytics and cannot change the target) or 302 (every click reaches you). Analytics: never write a row per click synchronously; publish click events to Kafka or Kinesis and aggregate. What breaks in production: a viral link becomes a hot key (edge caching and a local in-process cache absorb it); abuse such as spam and phishing links (rate limits per account, URL scanning, takedown tooling); ID generation becoming a bottleneck or a collision source; and a cache outage pushing the full redirect load onto the DB.',
    keyPoints: [
      'Capacity estimate: writes, reads, storage',
      'ID generation: counter ranges, base62',
      'Read path: CDN, Redis cache, DB',
      '301 vs 302 trade-off',
      'Click analytics via async stream',
      'Viral link hot key, abuse controls',
    ],
    followUp:
      'How would you make this multi-region, and is it worth it for this product?',
    kbLinks: [
      { path: '/knowledge/database-scaling', label: 'Database Scaling' },
      { path: '/knowledge/request-flow', label: 'Request Flow' },
    ],
  },
];
