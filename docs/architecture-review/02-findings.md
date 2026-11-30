# 02 — Findings

## Status (branch `fix/project-review-findings`, 2026-11-30)

Owner decisions: keep PocketBase (fix it), delete the Docker/nginx/compose path.

| ID | Status | What changed |
|----|--------|--------------|
| H1 | Mitigated | `k8s/pocketbase/pb_hooks/scores.pb.js` recomputes `pct` and bounds the values; `select` enums for category/difficulty; Traefik rate limit; `device_fp` no longer sent. A perfect score can still be faked (no server-side grading). |
| H2 | Fixed | `strategy: Recreate` |
| H3 | Partly fixed | Prune/Delete guards on PVC and Namespace. **Backups still need an S3 bucket** (runbook). |
| H4 | Fixed (verify after deploy) | `public/_headers`: CSP, HSTS, nosniff, frame-deny, cache rules |
| H5 (new) | Fixed | The PVC was mounted at `/pb/pb_data`, but the image runs `--dir=/pb_data`, so data was never persisted. Mount corrected. |
| H6 (new) | Fixed | PocketBase 0.22.4 had 3 advisories (GHSA-84vh-m24q-wjjx high, GHSA-pq7p-mc74-g65w, GHSA-m93w-4fxv-r35v). The third-party image never shipped the patched 0.22 builds and carries tags (0.41.x/0.42.x) that don't exist upstream. Now runs the official v0.40.6 binary, sha256-verified, on digest-pinned alpine 3.24.4. |
| M1 | Fixed | Node 26.13.1 (Active LTS, Nov 2026 security release) in `.nvmrc`, `engines`, CI |
| M2 | Fixed | Ingress and agent docs use `ltavor.com`; leaderboard failures now log a warning |
| M3, M4 | Closed | Dockerfile, nginx.conf, docker-compose deleted |
| M5 | Fixed | Schema is now a v0.23+ migration; image pinned (digest + checksum) |
| M6 | Fixed | securityContext (non-root, read-only rootfs, drop ALL, seccomp), NetworkPolicy, startup probe, PSA labels |
| M7 | Fixed | KB pages lazy-loaded: 522 kB chunk is now a 26 kB shell plus one small chunk per page |
| M8 | Fixed | Owner approved deleting the Architecture app and Excalidraw. `--legacy-peer-deps` removed everywhere; eslint-plugin-react-hooks 7.1.1 (ESLint 10 peer). |
| M9 | Fixed | Side effects moved out of the state updater; covered by a StrictMode test |
| M10 | Fixed | `src/content.test.js` (ids, correctIndex, categories, kbLinks, migration enum sync) + hook tests: 14 tests. It caught 3 dead kbLinks, now fixed. |
| L1, L4 | Fixed | TopBar is `.jsx` (linted); unused DifficultyBadge deleted |
| L2, L3 | Fixed | `@types/react(-dom)` 19.3.0; `@interview` path alias |
| L5 | Fixed | Unused, mismatched Tailwind palette removed (CSS tokens are the source of truth) |
| L6 | Fixed | Not-found pages (global + KB) |
| L7 | Fixed | Leaderboard network failures logged |
| DEP (new) | Fixed | `npm audit` was 17 dev advisories on main; now **0** (vite 6.4.6, vitest 4.1.12, postcss 8.5.33, eslint 10.15.0, transitive fixes limited to releases before 2026-11-16) |
| L8 | Deferred | Newest caniuse-lite is under 2 weeks old; refresh later |
| L9 | Fixed | CLAUDE.md and agents/*.md updated |
| L10 | Open | `agents/product_agent.md` (untracked) describes a different product; owner to decide |
| L11 | Fixed | `.nvmrc` + `engines` |
| L12, L14 | Open | CF Pages config-as-code and uptime checks need owner setup |
| L13 | Fixed | `argocd/project.yaml` scopes repo, namespace and kinds |
| L15 | Fixed | System Design KB page routed (emojis replaced by lucide icons); MyNotes left unrouted (personal template) |

Verified by reading the code on 2026-11-30 (commit `d914641`). Content/factual
errors in the KB pages are tracked separately in the rebuild spec, Appendix C;
they are not repeated here.

Severity: **High** = data loss, security or broken prod. **Medium** = real defect
or risk that will bite. **Low** = hygiene, drift, portfolio polish.

Tag `[backend]` = moot if the rebuild spec (drop PocketBase) is approved.

---

## High

### H1 `[backend]` Leaderboard accepts any score from anyone
`backend/pb_schema.json:5-7` sets `listRule`, `viewRule` and `createRule` to `""`
(public). The only anti-gaming controls are client-side (`useScores.js:58-62`
rate limit in localStorage, fingerprint in localStorage). Nothing on the server
checks that `pct == round(score/total*100)` or that `total` matches a real quiz.

Failure: `curl -X POST .../api/collections/scores/records -d '{"category":"k8s","difficulty":"expert","score":1,"total":1,"pct":100,"nickname":"..."}'`
in a loop fills the public leaderboard. Nickname is free text shown to every
visitor (abuse vector on a portfolio site). `device_fp` is publicly listable.

Fix options: (a) drop the public leaderboard (rebuild spec's choice); (b) keep it
behind a PocketBase hook that recomputes `pct`, enforces enums for
`category`/`difficulty`, rate-limits per IP at Traefik, and hides `device_fp`
from list responses.

### H2 `[backend]` Rolling update can run two PocketBase processes on one SQLite file
`k8s/pocketbase/deployment.yaml` has no `strategy`, so it defaults to
`RollingUpdate` (maxSurge 25% -> 1 extra pod). The PV is `local-path` (node-pinned)
and `ReadWriteOnce`, which allows multiple pods **on the same node**. During a
rollout the new pod lands on the same node, mounts the same volume, and two
processes open the same SQLite database.

Fix: `strategy: { type: Recreate }`. Accept the seconds of downtime, or move to
a design that tolerates it.

### H3 `[backend]` No backup, and ArgoCD prune can delete the data
- SQLite on a `local-path` PV lives on one node's disk. Node loss = data loss.
  No backup job, no Litestream, no snapshot.
- `argocd/pocketbase.yaml:17` has `prune: true` and the namespace and PVC are
  managed from the same path. Removing or renaming `pvc.yaml` or `namespace.yaml`
  in a PR prunes the PVC (and with local-path's default `Delete` reclaim policy,
  the data).

Fix: annotate PVC and Namespace with
`argocd.argoproj.io/sync-options: Prune=false,Delete=false`; add Litestream
sidecar to S3-compatible storage or a nightly `sqlite3 .backup` CronJob; write
and test a restore runbook.

### H4 Production has no security headers
Prod is Cloudflare Pages, which ignores `nginx.conf`. There is no
`public/_headers` file (no `public/` directory at all), so prod serves no CSP,
no HSTS, no `X-Content-Type-Options`, no frame protection.

Fix: add `public/_headers` with CSP (`default-src 'self'; connect-src 'self' <pocketbase origin>`;
fonts origin if Google Fonts), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'` in CSP; plus
`Cache-Control: no-cache` for `/index.html` and `public, max-age=31536000, immutable`
for `/assets/*`. Verify with `curl -sI https://devops.ltavor.com`.

---

## Medium

### M1 Node 20 is end-of-life
`Dockerfile:2` and `.github/workflows/ci.yml` (`node-version: '20'`) pin Node 20,
EOL since 2026-04-30. Cloudflare Pages build image Node version is set in the
dashboard or `.nvmrc`/`NODE_VERSION` and is not pinned in the repo.

Fix: move to the current Node LTS everywhere and add `.nvmrc` so CF Pages, CI
and local builds use the same version.

### M2 Domain drift: `lieltavor.com` vs `ltavor.com`
`Dockerfile:10-12` and `k8s/pocketbase/ingress.yaml:12,24` use `lieltavor.com`;
`.env.production` uses `ltavor.com`. If the frontend calls
`api.devops.ltavor.com` while the ingress answers only `api.devops.lieltavor.com`,
every leaderboard call fails and silently falls back to localStorage (the hook
swallows errors). Same for TLS: the cert is issued for the wrong host.

Fix: one source of truth for domains; fail loudly (console warning, UI badge
"offline leaderboard") when the remote call fails.

### M3 nginx drops security headers on every static asset
`nginx.conf:41-43`: the asset `location` block has its own `add_header`, and nginx
does not inherit `add_header` from the server block when a location defines any.
All JS/CSS/images are served without the headers on lines 34-38. Also
`expires 1y` already emits `Cache-Control: max-age=...`, so the extra `add_header`
produces a second `Cache-Control` header. `index.html` has no `no-cache`, so a
browser can keep an old `index.html` that points at deleted hashed assets.
`X-XSS-Protection` is deprecated. Base image `nginx:1.25-alpine` is out of support.

Only matters for the Docker path (not prod), but it's a public repo showing
DevOps skill, so either fix it or delete the Docker path.

### M4 docker-compose sets a build-time variable at runtime
`docker-compose.yml:26` sets `VITE_POCKETBASE_URL` as a container `environment`
var. Vite inlines `VITE_*` at build time, so this does nothing; the image keeps the
Dockerfile default (`https://api.devops.lieltavor.com`). Even as a build arg,
`http://pocketbase:8090` would not resolve in the visitor's browser.
`docker-compose.yml:9` mounts `backend/pb_migrations`, which does not exist, and
the schema in `backend/pb_schema.json` is never applied automatically.

Fix: pass `args:` under `build:` with `http://localhost:8090`; turn the schema
into a PocketBase migration file under `backend/pb_migrations/`.

### M5 `[backend]` Schema file format likely matches no PocketBase version
`backend/pb_schema.json` uses the v0.23+ key `fields` but the v0.22 style nested
`options: {min,max}`; the deployed image is `0.22.4`, which expects `schema`.
Verify by importing it into a throwaway 0.22.4 container. Also pin the image by
digest and plan the 0.22 -> 0.23+ upgrade (breaking API changes).

### M6 `[backend]` Pod has no hardening
`deployment.yaml` has no `securityContext` (runAsNonRoot, readOnlyRootFilesystem,
drop ALL capabilities, seccomp RuntimeDefault), no `NetworkPolicy`, no
`PodDisruptionBudget` (fine for 1 replica, but document it), and liveness and
readiness share one endpoint.

### M7 Knowledge Base ships as one 522 kB chunk
`src/apps/knowledge/App.jsx` statically imports all 28 pages. First visit to any
KB page downloads every page. Fix: `lazy()` per page with a `Suspense` boundary
inside the KB layout, so the sidebar stays put while the page loads.

### M8 Dead Architecture app keeps the `--legacy-peer-deps` workaround alive
`src/apps/architecture/` is not routed, but it is still aliased
(`vite.config.js:15`, `tsconfig.json:25`), tested (`App.test.jsx`), and it is the
only consumer of `@excalidraw/excalidraw`, the dependency that forces
`--legacy-peer-deps` (`.npmrc`, Dockerfile, CI). Removing the app and the
dependency should let installs run without the flag, which in turn stops hiding
real peer-dependency conflicts. Confirm with `npm ci` without the flag after removal.

### M9 Side effect inside a React state updater
`src/apps/interview/hooks/useInterviewSession.js:135-155`: `next()` calls
`pushHistoryEntry` and `clearSessionStorage` inside the `setSession` updater.
StrictMode (on in `main.jsx`) double-invokes updaters in dev, so dev writes two
history entries per finished session. The returned `finishedEntry` is always
`null` because the updater has not run yet when `next()` returns. Fix: compute
"is last" from current state outside the updater (as `finish()` already does).

### M10 Test coverage is three smoke tests
One render test per app. No tests for the hooks that hold all the logic
(`useScores`, `useQuizStorage`, `useInterviewSession`), no content validation
(duplicate ids, `correctIndex` within `options`, `kbLinks` pointing at real
routes). A content schema check is the highest-value test for an interview-prep site.

---

## Low

| # | Finding | Where |
|---|---------|-------|
| L1 | ESLint only lints `*.js, *.jsx`; the two `.tsx` files are never linted and there is no `tsc --noEmit` step | `eslint.config.js:9` |
| L2 | `@types/react` 18 with React 19 | `package.json` |
| L3 | `tsconfig.json` paths lack `@interview` | `tsconfig.json:20-26` |
| L4 | `DifficultyBadge.tsx` is unused | `src/shared/components/` |
| L5 | Two styling systems (CSS tokens + Tailwind) with different palettes | `tailwind.config.js`, `src/shared/styles/tokens.css` |
| L6 | Catch-all route silently redirects unknown URLs to `/knowledge` instead of a 404 page; KB has a "Section coming soon" fallback | `src/App.jsx`, `src/apps/knowledge/App.jsx:200` |
| L7 | Errors swallowed everywhere (`catch {}`), no telemetry; a broken backend is invisible | `useScores.js`, `useQuizStorage.js` |
| L8 | `caniuse-lite` data 7 months old (build warning) | `package-lock.json` |
| L9 | CLAUDE.md and `agents/*.md` drift (see 01, "Where documentation has drifted") | `CLAUDE.md`, `agents/` |
| L10 | `agents/product_agent.md` is untracked and describes a different product (local-only, Kind/K3d) | `agents/product_agent.md` |
| L11 | No `.nvmrc` / `engines` field | repo root |
| L12 | Cloudflare Pages config (build command, output dir, env vars, Node version) lives only in the dashboard; not reproducible from the repo | — consider `wrangler.toml` with `pages_build_output_dir` |
| L13 | ArgoCD Application uses the `default` AppProject (no source/destination restrictions) | `argocd/pocketbase.yaml` |
| L14 | No uptime check or synthetic test for prod (`devops.ltavor.com`, the API host) | — |
| L15 | `SystemDesign.jsx` (interview framework, likely topics) and `MyNotes.jsx` exist but are not imported or routed, so that content is unreachable | `src/apps/knowledge/pages/`, `src/apps/knowledge/App.jsx` |

---

## Suggested order of work

If the rebuild spec is approved:
1. H4 (headers via `public/_headers`) and M1 (Node LTS + `.nvmrc`) — they carry over to Astro on CF Pages.
2. M10 content validation — the spec's Zod schemas cover this; build it first.
3. Delete PocketBase, `k8s/`, `argocd/`, Dockerfile/nginx/compose, the Architecture app and Excalidraw at cutover (closes H1-H3, M2-M6, M8).
4. Fix CLAUDE.md and `agents/*.md` drift in the cutover PR.

If the current architecture stays:
1. H2 (`Recreate`), H3 (prune guard + backup), H1 (server-side validation or remove the public write path).
2. H4, M1, M2.
3. M7, M8, M9, M10.
4. Low items as cleanup PRs.

---

## PR #14 review round (devops-reviewer + /code-review), 2026-11-30

| Finding | Source | Resolution |
|---|---|---|
| `tinyexec@1.4.0` in lockfile was 6 days old | devops-reviewer | Pinned to 1.3.1 (2026-09-03). All 69 changed lockfile entries re-checked: none published after 2026-11-16 |
| sd-025 / study doc: "CloudFront is not anycast" | devops-reviewer | Corrected: DNS by default, anycast static IPs opt-in |
| sd-003: "default NGINX upstream" closes before ALB 60 s | devops-reviewer | Corrected: NGINX default keepalive_timeout is 75 s |
| Rate limit shared by all clients (SNAT / proxy IP) | both | `k8s/cluster/traefik-helmchartconfig.yaml` (externalTrafficPolicy: Local), applied by hand; Cloudflare-proxy case documented |
| Admin UI and superuser auth public | devops-reviewer | `ingress-admin.yaml` denies `/_/` and `/api/collections/_superusers` at Traefik; admin via port-forward |
| Automigrate writes into read-only mount | /code-review | `--automigrate=false` |
| Migration silently kept an old `scores` collection | /code-review | Empty one replaced; one with records stops the migration with a clear error |
| Double press on last interview question | /code-review | Idempotent `next()` + functional index update; 2 new tests |
| Leaderboard filter injection via URL params (pre-existing) | /code-review | Slug validation before building the filter; 2 new tests |
| Old tabs fail to load lazy chunks after a deploy | devops-reviewer | `lazyWithReload` reloads once |
| Superuser password in shell history | devops-reviewer | Runbook reads it inside the container |
| Stale Docker docs / "architecture practice" description | devops-reviewer | Fixed |
| Root chown init container may be unnecessary | devops-reviewer | Deferred: check `ls -ld` on the node first (runbook) |
| Egress 443 to anywhere; AppProject applied by hand | both | Accepted trade-offs, documented |
