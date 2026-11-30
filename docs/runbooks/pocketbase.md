# Runbook — PocketBase (leaderboard backend)

Lives in `k8s/pocketbase/` (kustomization), synced by ArgoCD
(`argocd/pocketbase.yaml`, project `argocd/project.yaml`) to the Hetzner k3s
cluster. Public endpoint: `https://api.devops.ltavor.com`.

## How it runs

- Base image: `alpine:3.24.4`, pinned by digest. No third-party PocketBase image.
- Init container `fetch-pocketbase` downloads the official release zip from
  github.com/pocketbase/pocketbase and **refuses to start** unless the sha256
  matches the value pinned in `deployment.yaml`.
- Init container `fix-data-ownership` chowns `/pb_data` to uid 10001 (local-path
  volumes ignore `fsGroup`). It is the only root container, with only `CHOWN`.
- Main container: non-root, read-only root filesystem, all capabilities dropped.
- `strategy: Recreate`: never two processes on one SQLite file. Deploys cause a
  few seconds of downtime.
- Schema: `pb_migrations/` (runs automatically on start).
  Validation: `pb_hooks/scores.pb.js` (recomputes `pct`, bounds `score`/`total`,
  cleans `nickname`). Both are mounted from hash-suffixed ConfigMaps, so editing
  them rolls the pod.
- Traefik `Middleware` rate-limits per client IP. `NetworkPolicy` admits only Traefik.
- The admin UI (`/_/`) and superuser auth are **not public**: `ingress-admin.yaml`
  denies them at Traefik. Use the admin UI via
  `kubectl -n devops-platform port-forward svc/pocketbase 8090:8090` and
  `http://localhost:8090/_/`.
- `--automigrate=false`: the schema is managed in Git (`pb_migrations/`), not by
  editing collections in the admin UI. To change it, add a migration file.

## First rollout of this version (2026-11-30 change set)

The previous Deployment mounted the PVC at `/pb/pb_data` while the image wrote
to `/pb_data`, so **all earlier data lived in the container filesystem and was
lost on every restart**. There is nothing on the PVC to migrate. Expect an
empty leaderboard after this rollout.

1. Apply the two hand-managed objects once:
   `kubectl apply -f argocd/project.yaml` (the Application references it) and
   `kubectl apply -f k8s/cluster/traefik-helmchartconfig.yaml` (real client IPs
   for the rate limit; k3s re-deploys Traefik).
2. `kubectl apply -f argocd/pocketbase.yaml`, then let ArgoCD sync.
3. Check the things that couldn't be verified from the repo:
   - **Traefik pod labels** match the NetworkPolicy:
     `kubectl -n kube-system get pods -l app.kubernetes.io/name=traefik` returns the Traefik pod.
     If not, fix the selector or the API is unreachable.
   - **Middleware CRD group:** `kubectl get crd middlewares.traefik.io`. Older
     Traefik uses `traefik.containo.us`.
   - **Client IP reaches Traefik** (otherwise the rate limit treats everyone as
     one client): `kubectl -n kube-system get svc traefik -o jsonpath='{.spec.externalTrafficPolicy}'`
     prints `Local`, and Traefik access logs show real client IPs. If the host is
     proxied by Cloudflare, see the note in `k8s/cluster/traefik-helmchartconfig.yaml`.
   - **Traefik version:** `ingress-admin.yaml` uses the v3 `ipAllowList`
     middleware (`ipWhiteList` on v2).
   - **Admin is blocked:** `curl -s -o /dev/null -w '%{http_code}\n' https://api.devops.ltavor.com/_/` returns 403.
   - **DNS:** `dig +short api.devops.ltavor.com` resolves to the node.
   - **Init logs:** `kubectl -n devops-platform logs deploy/pocketbase -c fetch-pocketbase`
     shows `OK` from `sha256sum -c`.
4. Create the superuser (v0.23+ has no default admin). Read the password inside
   the container so it never lands in shell history or the exec arguments:
   ```bash
   kubectl -n devops-platform exec -it deploy/pocketbase -- \
     sh -c 'read -rs P && /opt/pb/pocketbase superuser upsert you@example.com "$P" --dir=/pb_data'
   ```
   Keep the password in a password manager.
5. Smoke test:
   ```bash
   curl -s https://api.devops.ltavor.com/api/health
   # valid: returns 200 with pct recomputed by the server
   curl -s -X POST https://api.devops.ltavor.com/api/collections/scores/records \
     -H 'Content-Type: application/json' \
     -d '{"category":"kubernetes","difficulty":"easy","score":3,"total":4,"pct":100,"nickname":"smoke"}'
   # invalid: score > total must be rejected (400)
   curl -s -o /dev/null -w '%{http_code}\n' -X POST https://api.devops.ltavor.com/api/collections/scores/records \
     -H 'Content-Type: application/json' -d '{"category":"kubernetes","difficulty":"easy","score":9,"total":4}'
   ```
   Then delete the smoke record in the admin UI.

## If the migration stops the pod

`pb_migrations/1764460800_create_scores.js` replaces an empty pre-existing
`scores` collection, but refuses to touch one that holds records (old 0.22
schema). The pod then crash-loops with that message. Export the records from
the admin UI (port-forward), delete the collection, restart the pod, and
re-import if worth keeping.

## Backups (not yet enabled)

The PVC is `local-path`: one node's disk. Node loss = data loss.
To enable: create an S3-compatible bucket (Hetzner Object Storage works), then in
the admin UI under **Settings → Backups** set a cron (e.g. `0 3 * * *`), retention,
and the S3 storage. Keep the S3 credentials in PocketBase settings, never in git.

**Restore:** admin UI → Backups → pick a backup → Restore (PocketBase restarts).
Do a test restore after enabling, and record how long it took.

## Upgrading PocketBase

1. Pick the version from the upstream GitHub releases. Confirm it is the latest
   patch, at least ~2 weeks old, and check the repo's security advisories.
2. Read the release notes for breaking changes (hooks and migrations API).
3. Update `PB_VERSION` and both `PB_SHA256_*` in `deployment.yaml` from that
   release's `checksums.txt`, in one commit.
4. Take a backup, merge, watch the rollout, run the smoke test.

## Known limits

- The hook bounds values but can't prove someone really took the quiz; a
  determined user can still post a perfect score. Real fixes would be
  server-side grading or signed sessions.
- Pod startup depends on github.com being reachable (init download).
