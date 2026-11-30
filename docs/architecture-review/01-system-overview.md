# 01 — System Overview (as of 2026-11-30, before the fixes on `fix/project-review-findings`)

> Describes the state the review started from. See the Status table at the top of `02-findings.md` for what has changed.

## What the product is

A public DevOps interview-prep and learning site at `devops.ltavor.com`. It is the
owner's own study tool first and a portfolio showcase second (linked from `ltavor.com`).

## Apps and routes

One Vite + React 19 SPA, React Router 7, each app lazy-loaded from `src/App.jsx`.

| Route | App | Source | Content |
|-------|-----|--------|---------|
| `/` | redirect | `src/App.jsx` | `Navigate` to `/knowledge` |
| `/knowledge/*` | Knowledge Base | `src/apps/knowledge/` | 28 topic pages written as JSX (`pages/*.jsx`), sidebar NAV in `App.jsx` |
| `/quiz/*` | Quiz, flashcards, leaderboard | `src/apps/quiz/` | MCQs in `data/quizData.js` (~1,500 lines) |
| `/interview/*` | Interview practice | `src/apps/interview/` | 25 open questions across 7 categories in `data/questions.js`, reveal + self-rate + keyword match |
| `*` | fallback | `src/App.jsx` | redirect to `/knowledge` |

Shared code: `src/shared/` (TopBar, DifficultyBadge (unused), `useScores`,
`fingerprint`, tokens). Config: `src/config.js` (`URLS` from `VITE_*` env vars
with localhost fallbacks).

## State and data

| Data | Where it lives | Notes |
|------|----------------|-------|
| Content (KB, MCQ, interview Qs) | Bundled JS | No CMS, no schema validation |
| Quiz progress, best scores, stats | `localStorage` (`quiz_*`) | `useQuizStorage.js` |
| Interview session | `sessionStorage` (`interview.session`) | `useInterviewSession.js` |
| Interview history (last 10) | `localStorage` (`interview.history`) | |
| Leaderboard | PocketBase `scores` collection, `localStorage` fallback (`lb_*`) | `useScores.js` |
| Device fingerprint | `localStorage` (`_dfp`) | djb2 of UA, screen, tz |

## Runtime topology

```
                    +--------------------------+
 Browser  --------> | Cloudflare Pages         |   devops.ltavor.com
   |                | static dist/ (SPA)       |   (prod frontend; built by CF from main)
   |                +--------------------------+
   |
   |  fetch  VITE_POCKETBASE_URL  (api.devops.ltavor.com per .env.production)
   v
 +-------------------------------------------------------------+
 | Hetzner k3s                                                 |
 |  Traefik Ingress (TLS via certresolver letsencrypt)         |
 |    host: api.devops.lieltavor.com   <-- domain mismatch     |
 |      -> Service pocketbase:8090                             |
 |        -> Deployment pocketbase (1 replica, SQLite)         |
 |          -> PVC pocketbase-data (local-path, RWO, 5Gi)      |
 |  ArgoCD Application syncs k8s/pocketbase from main          |
 |  (automated, prune + selfHeal)                              |
 +-------------------------------------------------------------+
```

Whether the Hetzner backend is actually live is unverified; the CLAUDE.md phase
table says P5-1, P5-7 and P5-8 (Pages setup, DNS, smoke test) are not done.

## Build and delivery

| Stage | Mechanism | File |
|-------|-----------|------|
| Pre-commit | gitleaks on staged changes (hook path set by `npm prepare`) | `.githooks/pre-commit`, `.gitleaks.toml` |
| PR gate | Local `devops-reviewer` agent: lint, test, build, gitleaks on diff and `dist/`, READY / NOT READY | `.claude/agents/devops-reviewer.md` |
| Post-merge | GitHub Actions on push to `main`: lint, test, build, absolute-asset-path guard | `.github/workflows/ci.yml` |
| Frontend deploy | Cloudflare Pages git integration builds `main` | configured in CF dashboard, not in repo |
| Backend deploy | ArgoCD pulls `k8s/pocketbase/` | `argocd/pocketbase.yaml` |
| Alternate path | Dockerfile (node build -> nginx) + docker-compose | not used by prod |

Baseline on 2026-11-30: `npm run lint` clean, `npm test` 3/3 pass (one smoke test
per app), `npm run build` passes, `npm audit --omit=dev` 0 vulnerabilities.

Build output: the Knowledge Base chunk is **522 kB minified / 166 kB gzip**
because `src/apps/knowledge/App.jsx` imports all 28 pages eagerly.

## Where documentation has drifted from the code

| Doc says | Code says |
|----------|-----------|
| CLAUDE.md: CI runs lint + build on every PR | `ci.yml` runs on push to `main` only (by design; PRs are gated by the local agent) |
| CLAUDE.md: `src/config.ts` | `src/config.js` |
| CLAUDE.md: dev on `:5173` | `package.json` dev script uses `:5174` |
| CLAUDE.md: `/` is KB home | `/` redirects to `/knowledge` |
| CLAUDE.md routes and phases | no mention of `/interview` (Phase 8) |
| CLAUDE.md: difficulty colors green/blue/yellow/red | `tailwind.config.js`: green/blue/orange/fuchsia |
| CLAUDE.md: Testing with MSW | MSW is not installed |
| `agents/devops-agent.md`: `VITE_PB_URL`, `pb.devops.lieltavor.com` | code uses `VITE_POCKETBASE_URL`, `.env.production` uses `ltavor.com` |
| `agents/product_agent.md`: "runs entirely locally, no cloud, Kind/K3d" | prod is Cloudflare Pages + Hetzner k3s |
| `Dockerfile`, `ingress.yaml`: `lieltavor.com` | `.env.production`, TopBar: `ltavor.com` |

## Styling

Two systems coexist: per-app CSS files (`src/apps/*/styles/index.css`,
`src/shared/styles/tokens.css`) and Tailwind (used by the shared TopBar).
Tailwind tokens do not match the CSS tokens.
