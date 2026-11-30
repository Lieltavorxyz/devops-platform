# 03 — Review Playbook

How a senior architect and a DevOps reviewer should go over this repo, and what
their reports must contain.

## Before you start

```bash
git log --oneline -15
git status
npm ci && npm run lint && npm test && npm run build
npm audit --omit=dev
gitleaks git . --config .gitleaks.toml --redact
gitleaks dir dist --config .gitleaks.toml --redact
```

Record the commit SHA and the output summary at the top of your report.
Read `01-system-overview.md` and `02-findings.md` first; don't re-report a known
finding, extend it (new evidence, a better fix, or "now fixed").

## Architect pass

Answer each with evidence.

**Product fit**
- Does the structure serve the stated purpose (owner's interview prep first, showcase second)?
- Read -> Check -> Practice: can a user go from a KB page to its MCQs and interview questions and back? (Today: interview questions link to KB pages; nothing links the other way, and quiz has no KB links.)
- Is the rebuild spec still the right call? Challenge it: Astro migration cost vs. lazy-loading + content files in the current Vite app.

**Content architecture**
- Content is code (JSX pages, JS arrays). Is there a schema? Can a wrong `correctIndex` or a dead `kbLink` ship?
- Is each fact traceable to a source and a "verified on" date?
- Topic taxonomy: is there one list of topics that KB, quiz and interview share? (Today: three separate category lists.)

**Frontend architecture**
- Code splitting (see M7), bundle budget, dead code (M8, L4).
- State: four localStorage namespaces with no versioning or migration. What happens when a shape changes?
- Error handling and empty states (L6, L7).
- Accessibility: keyboard nav (interview has shortcuts), focus management on route change, color contrast in the dark theme.

**Backend architecture** (skip if PocketBase is being dropped)
- Is a stateful backend justified for a leaderboard on a personal study site?
- Trust boundary: what does the server enforce vs. what the client claims (H1)?
- Single SQLite on one node: availability, backup, restore, upgrade path (H2, H3, M5).
- Cheaper alternatives: Cloudflare D1 + a Pages Function with validation; or no backend.

**Deliverable:** ranked list of architectural changes, each with problem, proposal,
trade-off, effort (S/M/L), and what it unblocks.

## DevOps pass

**Supply chain and build**
- Dependency pinning (exact versions, lockfile committed), age policy, `npm audit`.
- `--legacy-peer-deps`: why it is needed and whether it can go (M8).
- Node version consistency across local, CI, CF Pages (M1, L11).
- Actions pinned by SHA (they are), `permissions: contents: read` (it is).

**CI/CD**
- What runs before merge (local agent) vs. after (Actions). Gaps: no typecheck (L1), thin tests (M10).
- Is the CF Pages build reproducible from the repo (L12)?
- Preview deploys: are PR preview URLs used for smoke tests?

**Edge and hosting**
- `curl -sI` the prod URL: security headers, caching of `index.html` vs. `/assets/*` (H4).
- SPA routing on CF Pages: deep link to `/quiz/session` and a nonsense URL; confirm behaviour.
- DNS and TLS for both hosts; domain drift (M2).

**Kubernetes / GitOps** (skip if dropped)
- Deployment strategy vs. storage (H2), hardening (M6), image pinning (M5).
- ArgoCD: prune safety (H3), AppProject scoping (L13), sync waves for namespace -> PVC -> deployment.
- Backups and a tested restore.
- Observability: is there any? Uptime check (L14), PocketBase logs, alerting.

**Secrets**
- Nothing secret in `VITE_*` (gitleaks rule `vite-public-secret` enforces the name pattern).
- `.env.production` is tracked on purpose (public URLs only). Confirm it stays that way.
- Scan `dist/` after every build.

**Deliverable:** findings in the format below, plus a "quick wins" list that can
each ship as a single small PR.

## Finding format

```
### <ID> <one-line title>
Severity: High | Medium | Low      Area: <frontend|backend|ci|edge|k8s|content|docs>
Where: path/to/file:line
Evidence: <what you read or ran, and the output>
Impact: <concrete failure scenario>
Fix: <specific change; include a snippet if short>
Effort: S | M | L
```

## Open decisions for the owner

1. Approve or revise the rebuild spec (Astro, drop PocketBase)?
2. Keep a public leaderboard at all? If yes, D1 + Pages Function or keep PocketBase?
3. Keep the Docker/nginx/compose path as a portfolio demo, or delete it?
4. Is the Hetzner k3s cluster live today? If not, should the manifests stay as a showcase?
5. Add typecheck and content-validation to the local PR gate (no new Actions workflow needed)?
