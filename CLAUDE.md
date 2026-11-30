# CLAUDE.md — devops-platform

## What this project is
Public DevOps learning platform by **Liel Tavor**. One monorepo, one React app, one Cloudflare Pages deploy.

Three apps under one React Router (the old Excalidraw-based Architecture app was deleted on 2026-11-30; it is in git history before that date):
- `/knowledge/*` — Knowledge Base (`/` redirects here)
- `/quiz/*` — Quiz + Flashcards + Leaderboard
- `/interview/*` — Interview practice (reveal, self-rate, keyword feedback; includes a System Design category)

**Portfolio is separate** → `portfolio-site` repo → `ltavor.com`  
**This platform** → `devops-platform` repo → `devops.ltavor.com`

---

## Who Liel is
- DevOps engineer: Terraform, Terragrunt, Kubernetes (EKS), ArgoCD, AWS, Helm, Python, Bash
- Email: lieltavor25@gmail.com
- **Content constraint**: Never reference Akeyless or Fiverr anywhere.

---

## Tech Stack
| Concern | Choice |
|---|---|
| Frontend | React 19 + Vite 6 + React Router 7 |
| Styling | Zinc dark CSS design system (`src/apps/*/styles/index.css`) |
| Runtime | Node 26 LTS, pinned in `.nvmrc` (used by CI and Cloudflare Pages) |
| Backend | PocketBase v0.40.6 (SQLite) on k3s; official release binary fetched + sha256-verified by an init container (no third-party image) |
| Testing | Vitest + @testing-library/react; `src/content.test.js` validates all quiz/interview content |
| CI | PRs gated locally by the `devops-reviewer` agent; GitHub Actions re-checks `main` after merge (lint, test, build) |
| Deploy | Cloudflare Pages (frontend, headers in `public/_headers`) + Hetzner k3s via ArgoCD (PocketBase) |
| Icons | lucide-react — NO emojis anywhere in the codebase |

---

## Agent Model Strategy
| Model | Use for |
|---|---|
| **Haiku** | Updating CLAUDE.md, agent files, memory files, non-code writing, research tasks |
| **Sonnet** | Planning, QA review, design pass, content review |
| **Opus** | React/JSX/CSS code, backend logic, data schemas, full implementations |

---

## Project Structure
```
devops-platform/
  src/
    apps/
      knowledge/          ← migrated from devops-knowledge
        components/
        data/
        pages/
        styles/
      quiz/               ← migrated from devops-quiz
        components/
        data/
        hooks/
        pages/
        styles/
      interview/          ← interview practice (questions in data/questions.js)
        components/
        data/
        hooks/
        pages/
        styles/
    shared/               ← shared across apps
      components/         ← TopBar, NotFound
      hooks/              ← useScores
      styles/             ← shared CSS variables (design tokens)
    content.test.js       ← validates quiz + interview content
    App.jsx               ← root router
    main.jsx
  k8s/
    pocketbase/           ← kustomization: Deployment, Service, PVC, Ingress,
                            NetworkPolicy, Traefik rate-limit Middleware
      pb_hooks/           ← server-side validation of leaderboard submissions
      pb_migrations/      ← collection schema (scores)
  argocd/                 ← AppProject + Application syncing k8s/pocketbase/
  public/_headers         ← Cloudflare Pages security + cache headers
  docs/architecture-review/  ← review pack for architect / DevOps agents
  docs/interview-prep/       ← system design question bank
  docs/runbooks/             ← operational runbooks (PocketBase)
  agents/                 ← agent definition files
  .claude/agents/         ← devops-reviewer (PR gate), senior-architect, devops-auditor
  index.html
  package.json
  vite.config.js
```

---

## Routes
```
/                   → redirect to /knowledge
/knowledge/*        → Knowledge Base sections (pages lazy-loaded)
/quiz               → Quiz home (difficulty picker)
/quiz/session       → Active quiz session
/quiz/leaderboard   → Leaderboard
/interview          → Interview practice home (categories)
/interview/session  → Active interview session
/interview/summary  → Session summary
*                   → Not found page
```

---

## Design System (frozen — don't change)
- Dark zinc theme — feels like a developer tool
- Fonts: Inter (body) + JetBrains Mono (code)
- `--bg: #09090b` / `--surface: #111113` / `--surface-2: #18181b` / `--surface-3: #27272a`
- Accent: `--blue: #3b82f6`
- Difficulty colors: `--green` (easy) / `--blue` (normal) / `--yellow` (hard) / `--red` (expert)
- Cards: surface-2 bg, border, radius 12px, blue glow on hover
- Sidebar: 272px, active = blue-dim bg + blue text + 2px left border

---

## Local Dev
```bash
nvm use                        # Node version from .nvmrc
npm install && npm run dev     # http://localhost:5174
npm run build
npm run lint
npm run test
```

No `--legacy-peer-deps`: the peer conflicts it was hiding are fixed. If an
install fails on peers, fix the versions; don't bring the flag back.

## Local backend (optional)
Without a backend the leaderboard falls back to localStorage. To run one,
download the official PocketBase v0.40.6 binary for your OS from its GitHub
release, verify it against the release's `checksums.txt`, then:
```bash
./pocketbase serve --dir=.pb_data \
  --hooksDir=k8s/pocketbase/pb_hooks \
  --migrationsDir=k8s/pocketbase/pb_migrations
```
(`.pb_data/` is gitignored.) Ops details: `docs/runbooks/pocketbase.md`.

## Version policy
Never pick versions from memory. Before pinning Node, a package, an image or
a binary, confirm from the official source that it is a supported line, the
latest patched release, and at least ~2 weeks old. Pin exact versions (and
digests / checksums for images and binaries).

---

## Build Phases

### Phase 0 — Monorepo Scaffold ✅ DONE
**Agent: DevOps (Haiku)**
| # | Task | Status |
|---|------|--------|
| P0-1 | Create repo structure (`src/apps/`, `src/shared/`, `agents/`) | ✅ |
| P0-2 | Merge `package.json` deps from all 3 apps | ✅ |
| P0-3 | Create root `vite.config.js`, `index.html`, `main.jsx` | ✅ |
| P0-4 | Copy `src/` from devops-knowledge → `src/apps/knowledge/` | ✅ |
| P0-5 | Copy `src/` from devops-quiz → `src/apps/quiz/` | ✅ |
| P0-6 | Copy `src/` from devops-architecture → `src/apps/architecture/` | ✅ |
| P0-7 | Wire root `App.jsx` with React Router (3 app sections) | ✅ |
| P0-8 | Fix all import paths after migration | ✅ |
| P0-9 | `npm run build` passes with zero errors | ✅ |

---

### Phase CI — GitHub Actions CI/CD ✅ DONE
| # | Task | Status |
|---|------|--------|
| CI-1 | `ci.yml` — lint + test + build on push to main (PRs gated by local `devops-reviewer` agent) | ✅ |
| CI-2 | ESLint configured, 0 errors on all PRs | ✅ |

---

### Phase 1 — Shared Navigation + Design Unification ✅ DONE
| # | Task | Status |
|---|------|--------|
| P1-1 | Zinc dark CSS design system across all 3 apps | ✅ |
| P1-2 | Global TopBar with nav tabs (Knowledge / Quiz) | ✅ |
| P1-3 | Mobile responsive: hamburger sidebar, single-column | ✅ |
| P1-4 | lucide-react icons throughout — no emojis | ✅ |

---

### Phase 2 — Quiz Backend (Scores + Difficulty) ✅ DONE
| # | Task | Status |
|---|------|--------|
| P2-1 | 90 MCQ questions across 6 categories, tagged easy/normal/hard/expert | ✅ |
| P2-2 | Difficulty picker UI on Quiz home | ✅ |
| P2-3 | `useScores` hook — submit score to PocketBase + localStorage fallback | ✅ |
| P2-4 | Leaderboard page — per-difficulty top scores | ✅ |
| P2-5 | Personal best tracking via localStorage | ✅ |
| P2-6 | Anti-gaming: device fingerprint in score submission | ✅ |

---

### Phase 3 — KB Redesign + Quiz MCQ ✅ DONE
| # | Task | Status |
|---|------|--------|
| P3-1 | MCQ format for all 90 quiz questions (options[] + correctIndex) | ✅ |
| P3-2 | KB home redesigned — grouped sections, lucide icons, no emojis | ✅ |
| P3-3 | KB sidebar — lucide icons, collapsible groups, search | ✅ |
| P3-4 | Architecture quiz questions — real system design scenarios | ✅ |
| P3-5 | KB topic pages — all 25 pages rewritten: richer content, lucide icons, no emojis, CodeBlock/CompareTable/HighlightBox throughout | ✅ |

---

### Phase 4 — Knowledge Base Content + Auto-Updates
**Agent: Research (Haiku) + Developer (Opus for scripts)**
| # | Task | Status |
|---|------|--------|
| P4-1 | Research: confirm reliable RSS/API feeds (K8s, ArgoCD, AWS, CNCF) | ⬜ |
| P4-2 | Write `scripts/fetch_updates.py` — RSS + GitHub API → MDX | ⬜ |
| P4-3 | GitHub Actions cron workflow (daily 06:00 UTC) → auto PR | ⬜ |
| P4-4 | "Updated" badge component — shows on KB cards modified in last 7 days | ⬜ |
| P4-5 | Changelog sidebar card in Knowledge Base | ⬜ |
| P4-6 | QA pass — script runs clean, PRs created correctly | ⬜ |

---

### Phase 5 — Deployment
**Agent: DevOps (Opus)**
| # | Task | Status |
|---|------|--------|
| P5-1 | Cloudflare Pages setup — connect repo, build command, env vars | ⬜ (Liel doing manually) |
| P5-2 | ~~Dockerfile~~ — removed 2026-11-30 (unused; prod is Cloudflare Pages) | — |
| P5-3 | Security + cache headers via `public/_headers` (replaced nginx.conf) | ✅ |
| P5-4 | CI: `ci.yml` runs lint + test + build on push to main | ✅ |
| P5-5 | PocketBase on k3s — `k8s/pocketbase/` kustomization (hardened, Recreate, NetworkPolicy, rate limit) | ✅ |
| P5-6 | ArgoCD AppProject + Application — `argocd/` syncs `k8s/pocketbase/` to k3s | ✅ |
| P5-9 | PocketBase backups to off-node storage (see `docs/runbooks/pocketbase.md`) | ⬜ (needs a bucket) |
| P5-7 | Custom domain: `devops.ltavor.com` DNS → Cloudflare Pages | ⬜ (Liel doing manually) |
| P5-8 | Smoke test production deploy | ⬜ |

---

### Phase 6 — Portfolio ↔ Platform Integration
**Goal**: When a visitor lands on `ltavor.com` (portfolio), they can click through to `devops.ltavor.com` (platform) and vice versa. Both sites must know each other's live URLs via env vars.

**Required steps to make it work end-to-end:**

| # | Where | What | Notes |
|---|-------|------|-------|
| P6-1 | DNS (Cloudflare) | Add CNAME record: `devops.ltavor.com → <cloudflare-pages-subdomain>.pages.dev` | Done as part of P5-7; prerequisite for everything else |
| P6-2 | Cloudflare Pages — platform project | Set env var `VITE_PORTFOLIO_URL=https://ltavor.com` | Already consumed by `src/config.js`; TopBar "← ltavor.com" link uses it |
| P6-3 | Portfolio deploy (Cloudflare Pages or Vercel) | Set env var `VITE_PLATFORM_URL=https://devops.ltavor.com` | Portfolio site reads this to build the "DevOps Platform" link |
| P6-4 | `portfolio-site` repo | Add a "DevOps Platform" project card or nav link pointing to `VITE_PLATFORM_URL` | Code change in the portfolio repo — card with title, short description, and CTA button |
| P6-5 | `devops-platform` repo | Verify `src/config.js` `URLS.portfolio` resolves correctly in prod | Already coded; just needs the env var from P6-2 |
| P6-6 | Both sites | Smoke test cross-links in production — click portfolio → platform → back | Confirm no redirect loops, correct domains |

**Why each step is required:**
- **P6-1** is a hard blocker — without the DNS record `devops.ltavor.com` doesn't exist in the public internet.
- **P6-2 + P6-3** are needed so hardcoded localhost URLs don't survive into production builds (the config already has `|| 'http://localhost:...'` fallbacks that would silently break prod links).
- **P6-4** is the user-visible change — without adding a link in the portfolio there is nothing to click.
- **P6-5 + P6-6** are verification — env vars are easy to forget and hard to debug after deploy.

| # | Task | Status |
|---|------|--------|
| P6-1 | DNS: CNAME `devops.ltavor.com` → Cloudflare Pages (done in P5-7) | ⬜ |
| P6-2 | Platform env vars in Cloudflare Pages dashboard → Settings → Environment Variables: `VITE_PORTFOLIO_URL`, `VITE_PLATFORM_URL`, `VITE_POCKETBASE_URL` | ⬜ |
| P6-3 | Portfolio env var: `VITE_PLATFORM_URL=https://devops.ltavor.com` in portfolio's Cloudflare Pages env vars | ⬜ |
| P6-4 | Add "DevOps Platform" card/link in portfolio-site repo | ⬜ |
| P6-5 | Verify `src/config.js` URLS resolve correctly in prod build | ⬜ |
| P6-6 | Smoke test: portfolio → platform → back, no broken links | ⬜ |

---

## Known Gotchas

### JSX escaping in KB pages
KB pages embed code samples as JSX. Two patterns that break ESLint parsing if not escaped:

**Helm/Go template syntax `{{-` in JSX text content:**
```jsx
// ❌ ESLint parse error — { opens a JSX expression, {- is invalid JS
<code>{{-</code>

// ✅ correct
<code>{'{{-'}</code>
<code>{'-}}'}</code>
```

**GitHub Actions `${{ }}` inside template literals:**
```jsx
// ❌ ESLint parse error — ${ opens a template interpolation
{`aws-region: ${{ env.AWS_REGION }}`}

// ✅ correct — \$ escapes the interpolation, renders as ${{ }} in browser
{`aws-region: \${{ env.AWS_REGION }}`}
```

### SSH in the Claude Code container
The Claude Code Docker container mounts `~/.ssh/id_ed25519` (and `.pub`) read-only from the host. The `known_hosts` file is **not** mounted — it lives inside the container layer and may not persist across container rebuilds. If SSH push fails with "Host key verification failed", run:
```bash
ssh-keyscan -t ed25519 github.com >> ~/.ssh/known_hosts
```

---

## Content Constraint
Never reference specific companies Liel has interviewed at (Akeyless, Fiverr, etc.).
All architecture examples use generic service names (payments-api, auth-service, etc.).
