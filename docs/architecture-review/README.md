# Architecture & DevOps Review Pack

Briefing for senior architect and DevOps reviewers (human or agent) who need to
understand the whole devops-platform project and propose improvements.

Written 2026-11-30 against commit `d914641` (main).

## Read in this order

| # | File | What it gives you |
|---|------|-------------------|
| 1 | [01-system-overview.md](01-system-overview.md) | What exists today: apps, routes, data flow, deploy topology, and where docs have drifted from the code |
| 2 | [02-findings.md](02-findings.md) | Verified issues with file references, severity and the proposed fix |
| 3 | [03-review-playbook.md](03-review-playbook.md) | Checklists for the architect pass and the DevOps pass, the open decisions, and the report format |
| 4 | `docs/superpowers/specs/2026-11-26-devops-platform-rebuild-design.md` | The owner's draft rebuild spec (local, not committed; skip if absent). Its Appendix C lists content errors already found |

## The one decision to settle first

A rebuild spec (2026-11-26, status: draft) proposes replacing the current Vite app
with Astro and **deleting PocketBase, the k8s manifests and the leaderboard**.

Many findings in `02-findings.md` (everything tagged `[backend]`) only matter if
the current architecture stays. A reviewer should:

1. Confirm with the owner whether the rebuild spec is approved.
2. If yes, treat `[backend]` findings as "delete, don't fix" and focus on what
   carries over: content correctness, the CI pipeline, headers/caching on
   Cloudflare Pages, and secret hygiene.
3. If no, work the findings in priority order.

## Agents that use this pack

- `.claude/agents/senior-architect.md` — whole-project architecture review
- `.claude/agents/devops-auditor.md` — whole-project DevOps / DevSecOps audit
- `.claude/agents/devops-reviewer.md` — existing per-PR gate (unchanged)

Both new agents are read-only: they report, they do not edit.

## Ground rules for any reviewer

- The repo and the site are public and read by hiring managers. Hold them to that bar.
- Follow the content constraint in CLAUDE.md (no named companies). Use generic service names (payments-api, auth-service).
- No emojis anywhere; icons are lucide-react.
- npm: exact versions only, releases at least about 2 weeks old.
- No new GitHub Actions workflows without the owner asking. The PR gate is the
  local `devops-reviewer` agent; CI only re-checks `main`.
- Every claim in a report needs a file and line, or a command and its output.
