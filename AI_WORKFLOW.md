# AI_WORKFLOW.md - Acquira AI Development Workflow

Repo docs and pull requests are the source of truth. Chat history is not.

## Loop (no human step unless money is involved)

1. **Branch.** One agent per branch: `claude/<task>` or `codex/<task>`.
2. **Open a PR.** The PR description is the task spec and the handoff note
   (template in `.github/pull_request_template.md`). No separate `docs/tasks/` file
   or `docs/handoffs/current-state.md` update is needed.
3. **CI decides.** `.github/workflows/ci.yml` runs typecheck, lint on changed files and
   regression tests, then waits for the Vercel preview.
4. **Merge gate.**
   - No money paths touched → squash-merged automatically, branch deleted.
   - Money paths touched (`.github/money-paths.txt`: valuation, scoring, rescore,
     re-underwrite, pricing, billing, IC outputs, and the automation itself) → labelled
     `needs-yuan` with the file list; Yuan merges or closes.

## Scheduled jobs (Vercel Cron, `vercel.json`)

| Job | Schedule | What it does |
|---|---|---|
| `/api/cron/ccs-sync` | Weekly (Tue morning AEDT) | Loads the newest DoE Child Care Subsidy quarterly data tables (Tables 8.1, 9.1 by SA3) into `ccs_releases` / `ccs_sa3_quarterly`. Validates headers, row count and quarter-on-quarter drift; a failed load keeps the previous quarter live. |
| `/api/cron/maintenance` | Daily | Marks underwriting runs stuck in `running`/`queued` for over 2 hours as failed. |

## Rules that still apply

- `AGENTS.md` and `PRODUCT_BOUNDARIES.md` govern what a change may touch and how evidence is worded.
- Do not change backend scoring, valuation, recommendation, extraction, public market benchmark
  semantics, local_demand_supply behaviour, Evidence Ledger semantics, export, Memo mode,
  evidence basket, or re-underwrite unless the PR says so — and those paths are held by the gate.
- Report in the PR: files changed, tests run, and visual check for UI changes.

`docs/tasks/` and `docs/handoffs/` are kept as history; new work does not add to them.
