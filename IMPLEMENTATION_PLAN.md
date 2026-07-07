# Syncore Research Console — Implementation Plan

End-to-end roadmap to act on the codebase review. We execute **one phase at a time**, in order. Each phase is self-contained, ends green (lint + types + smoke test), and never breaks existing features.

---

## Hard guardrails (apply to every phase)

These never change:

- Local-only. No database. No auth. No cloud deployment. No OpenAI/cloud AI API. No billing.
- Command execution stays **whitelisted templates only**, run through `src/lib/commandRunner.ts`.
- File reads/writes stay inside `C:\research` (project work under `C:\research\<projectId>\…`; app-level config under `C:\research\.syncore\`).
- **No delete functionality.**
- Every phase finishes with `npm run lint` and `npx tsc --noEmit` passing, plus a smoke test of the touched feature.
- Don't rebuild from scratch; prefer additive, low-risk changes. Each phase notes how to roll back.

## Execution protocol

1. We do phases in order. I'll implement a phase, run lint + tsc + a live smoke test, then summarize.
2. If a phase needs something only you can do (install a tool, approve a dependency), I'll stop and give you **exact commands and where to run them** before continuing.
3. You confirm before we move to the next phase.

## Manual input summary (what you'll need to do, and when)

| Phase | What you do | Where |
|---|---|---|
| 5 — Local LLM | Install Ollama + pull a model | PowerShell (commands in Phase 5) |
| 14 — Tests | Approve adding `vitest` as a dev dependency | I run `npm i -D vitest` after your OK |

Everything else is fully automated. (Phases 3, 9, 13 may ask you to *try things in the UI*, but require no setup.)

---

## Progress tracker

| # | Phase | Type | Status |
|---|---|---|---|
| 1 | Shared foundations (helpers, types, api client) | Refactor | ✅ (apiClient deferred to P2/hooks) |
| 2 | Split `page.tsx` into components + hooks | Refactor | ✅ (coarse split; finer panels/hooks optional follow-up) |
| 3 | App config + Settings page | Feature | ✅ |
| 4 | Parallel channel execution + live progress (SSE) | Feature | ✅ |
| 5 | Local LLM analysis via Ollama | Feature | ✅ (Ollama installed; model llama3.1:8b) |
| 6 | Source Pack signal-to-noise | Enhancement | ✅ |
| 7 | Workspace layout + project route + tabs + stepper | UX | ✅ (sidebar shell + routes: `/`, `/projects`, `/projects/[id]` tabs+stepper, `/settings`, `/diagnostics`) |
| 8 | UX polish (toasts, persistence, shortcuts, health pill) | UX | ✅ |
| 9 | Re-run / duplicate + export bundle + open folder | Feature | ✅ |
| 10 | Cross-project search & tags | Feature | ✅ (search + tag editor on project, tag chips/filter on Projects list) |
| 11 | Prospect mode | Feature | ✅ (`/prospect`: domain → run + auto source pack) |
| 12 | More channels (HN, Product Hunt, news) | Feature | ✅ (Hacker News + Google News via curl; Product Hunt/GBP skipped — no keyless path) |
| 13 | Compare view | Feature | ✅ (`/compare`: pick 2 projects, side-by-side metadata + report, copy combined) |
| 14 | Tests + architecture docs | Quality | ✅ (vitest: 47 tests across 8 files; docs/ARCHITECTURE.md) |
| 15 | Autopilot brief (run → source pack → local AI → final report) | Feature | ✅ (`Run Autopilot ✨` on New Research; `/api/research/autopilot` SSE) |
| 16 | Batch prospect mode | Feature | ✅ (`/prospect` Batch tab; `/api/prospect/batch` SSE, optional autopilot/domain) |

---

## Phase 1 — Shared foundations

**Goal:** Remove duplication and create a clean base so the refactor and new features are easy. No behavior change.

**Why:** `isInside()` and `metaString()` are re-defined in `sourcePack.ts`, `analysisOutputs.ts`, and `reportLibrary.ts`; `isValidProjectId` / `isValidOutputId` / `isValidReportId` are near-identical; channel/service/mode labels are redefined inside `page.tsx`.

**Create**
- `src/lib/pathSafety.ts` — `isValidSegment(id)`, `resolveProjectPath(id)`, `isInside(root, target)`. (Move logic out of `projectHistory.ts`; keep `isValidProjectId`/`isValidOutputId`/`isValidReportId` as thin wrappers re-exported from their current modules for back-compat.)
- `src/lib/labels.ts` — pure, client-safe label maps: channel labels, report-type labels, output-type labels (re-export `modeLabel`/`serviceLabel` from `researchModes.ts`).
- `src/lib/text.ts` — shared `metaString`, `escapeHtml` (used by reportLibrary), small string helpers.
- `src/lib/apiTypes.ts` — single source of truth for API response shapes (`ProjectSummary`, `ReportMeta`, `AnalysisOutputMeta`, etc.), imported by both server libs and the client.
- `src/lib/apiClient.ts` — typed fetch wrappers (`getProjects()`, `getProject(id)`, `saveAnalysisOutput(...)`, …) returning typed results.

**Change**
- `sourcePack.ts`, `analysisOutputs.ts`, `reportLibrary.ts`, `projectHistory.ts` → import shared helpers instead of local copies.
- `page.tsx` → import label maps/types instead of redefining them (full UI extraction happens in Phase 2; here just the shared imports).

**Validation:** lint + tsc; click through an existing project (open, source pack, save output, report library) to confirm zero behavior change.

**Acceptance:** No duplicated `isInside`/`metaString`/label maps remain; all features behave identically.

**Risk/rollback:** Low. Pure extraction. Revert the new files + import changes if anything drifts.

---

## Phase 2 — Split `page.tsx` into components + hooks

**Goal:** Turn the 2,121-line single component into a maintainable component tree. No behavior change.

**Create (`src/components/`)**
- `HealthCheck.tsx`, `ResearchSetup.tsx`, `ServiceFocus.tsx`, `ChannelCard.tsx`, `channels/` (ExaCard, RedditCard, TwitterCard, YouTubeCard, GitHubCard, WebpageCard), `RunResults.tsx`, `CopyablePrompt.tsx`, `PresetChips.tsx`
- `ProjectHistory.tsx`, `ProjectDetail.tsx`, `SourcePackPanel.tsx`, `AnalysisOutputsPanel.tsx`, `FinalReportPanel.tsx`, `ReportLibraryPanel.tsx`

**Create (`src/hooks/`)**
- `useHealth.ts`, `useResearchForm.ts`, `useResearchRun.ts`, `useProjects.ts`, `useProjectDetail.ts`, `useSourcePack.ts`, `useAnalysisOutputs.ts`, `useFinalReport.ts`, `useReportLibrary.ts`

**Change**
- `page.tsx` → thin composition (header + the top-level sections) under ~150 lines.

**Validation:** lint + tsc; full manual pass of *every* feature (research run, history, source pack, analysis outputs, final report, report library, print HTML).

**Acceptance:** `page.tsx` < ~150 lines; each panel is its own file; behavior identical.

**Risk/rollback:** Medium (lots of moved code, zero logic change). Do it in sub-steps (extract one panel at a time, lint between each). Git commit before starting so rollback is trivial.

---

## Phase 3 — App config + Settings page

**Goal:** Stop hardcoding tool paths/endpoints/defaults; let them be configured in the UI.

**Why:** `yt-dlp` path, Jina endpoint (`https://r.jina.ai/`), default result limit, and tool names are hardcoded in `researchCommands.ts`.

**Create**
- `src/lib/appConfig.ts` — read/write `C:\research\.syncore\config.json` (fixed app-level path, inside `C:\research`). Schema: `{ ytDlpPath, jinaBase, defaultLimit, defaultSubLangs, ollamaModel, toolOverrides }`. Safe defaults when file is absent.
- `src/app/api/settings/route.ts` — `GET` (current config) + `POST` (update, zod-validated).
- `src/components/SettingsPanel.tsx` (or a `/settings` route in Phase 7's layout).

**Change**
- `researchCommands.ts` / `commandRunner.ts` → read overrides from `appConfig` (fall back to current behavior).
- Health/env endpoints → reflect configured paths.

**Validation:** lint + tsc; change the default limit + Jina base in UI, run a webpage read, confirm it uses the new values; delete config file → defaults still work.

**Acceptance:** No hardcoded tool path/endpoint that can't be overridden via Settings.

**Manual input:** none.

---

## Phase 4 — Parallel channel execution + live progress (SSE)

**Goal:** Big speedup + real-time per-channel status.

**Why:** `run/route.ts` runs everything sequentially; yt-dlp's ~26s startup makes multi-channel runs slow and the UI shows only one spinner.

**Change**
- `run/route.ts` → run independent channel tasks with a concurrency limit (e.g. 3–4) via a small `pLimit`-style helper (write it, no dependency). Keep per-query ordering within a channel; keep file naming stable.
- Add a streaming variant: `src/app/api/research/run/stream/route.ts` using Server-Sent Events to emit `{channel, status, file}` events as each task finishes. Keep the existing JSON route for back-compat.

**Create**
- `src/lib/concurrency.ts` — minimal concurrency limiter.

**UI**
- `useResearchRun` consumes the SSE stream; results area shows live per-channel chips (queued → running → done/failed).

**Validation:** lint + tsc; run a multi-channel project (e.g. Exa + Reddit + Webpage) and confirm (a) it's faster, (b) chips update live, (c) saved files identical to before.

**Acceptance:** Multi-channel run is materially faster; live progress visible; output files unchanged.

**Risk/rollback:** Medium. Keep the old sequential JSON route intact as fallback.

---

## Phase 5 — Local LLM analysis via Ollama  ⚠️ needs your input

**Goal:** Close the AI loop locally — generate analysis inside the app, no cloud, no API key.

### 🔧 What YOU need to do (before I wire this up)

Run these in **PowerShell**:

1. Install Ollama: download from **https://ollama.com/download** (Windows installer) and run it. (Or `winget install Ollama.Ollama`.)
2. Pull a model (pick one):
   ```powershell
   ollama pull llama3.1:8b      # good default, ~5 GB
   # or a smaller/faster one:
   ollama pull llama3.2:3b
   ```
3. Verify it works:
   ```powershell
   ollama run llama3.1:8b "Say hello in one sentence."
   ```
4. Tell me which model name you pulled — I'll set it as the default in Settings (Phase 3).

> If you'd rather not install Ollama, we skip this phase; the manual copy→ChatGPT/Claude→paste-back flow keeps working.

**Change**
- `commandRunner.ts` → add an optional `input` field on `CommandSpec`/`RunOptions` that writes to the child's **stdin** (needed because analysis prompts are too large for Windows command-line args). This is the one justified runner change.

**Create**
- `researchCommands.ts` → `buildOllama(model)` returning `{ command: "ollama", args: ["run", model] }`, with the prompt sent via stdin.
- `src/app/api/projects/[projectId]/local-analysis/route.ts` — `POST { promptType }`: builds the Source Pack, pipes it to `ollama run <model>`, then saves the response straight into Analysis Outputs (reuse `saveAnalysisOutput`).
- Health/env: add an `ollama` check (available + which model).

**UI**
- In the Source Pack / Analysis area: an **"Analyze locally (Ollama)"** button that runs the above and refreshes the outputs list. Clear "Ollama not detected — install it or use copy/paste" state when unavailable.

**Validation:** lint + tsc; with Ollama installed, click Analyze locally on a project with research files → an analysis output appears, saved to `reports/analysis-outputs/`.

**Acceptance:** One click produces a saved local AI analysis; gracefully degrades when Ollama is absent.

---

## Phase 6 — Source Pack signal-to-noise

**Goal:** Fit more *useful* research into the same character budget.

**Why:** `sourcePack.ts` dumps raw `.yaml`/`.txt` verbatim; Reddit/Twitter YAML and Exa output carry lots of boilerplate.

**Change**
- `sourcePack.ts` → per-channel "extractors" that pull the high-value fields before trimming:
  - Reddit/Twitter YAML → titles, scores, top snippets/comments.
  - Exa → title + url + snippet per result.
  - Webpage `.md` → already clean; keep.
  - YouTube `.txt` → keep (already cleaned).
- Keep a "raw mode" toggle so nothing is lost (extracted view by default, raw available).

**Create**
- `src/lib/extractors.ts` — pure functions, well-tested (ties into Phase 14).

**Validation:** lint + tsc; generate a source pack on a real multi-channel project and confirm it's denser and still accurate; raw mode still works.

**Acceptance:** Noticeably higher signal per character; raw fallback intact.

---

## Phase 7 — Workspace layout + project route + tabs + stepper

**Goal:** Replace the single long scroll + accordion-in-accordion with a real workspace.

**Why:** Project detail nests Source Pack → Analysis → Final Report → Report Library; hard to navigate.

**Create**
- App shell with a left sidebar: **New Research · Projects · Settings · Diagnostics**.
- Route `src/app/projects/[projectId]/page.tsx` — dedicated project workspace with **tabs**: Overview · Run · Source Pack · Analysis · Reports.
- `src/components/WorkflowStepper.tsx` — Research → Source Pack → AI Analysis → Final Report → Export, showing current state.
- `src/components/AppShell.tsx`, `Sidebar.tsx`.

**Change**
- `page.tsx` becomes the "New Research" + dashboard landing; Project History links to `/projects/[id]` instead of expanding inline.

**Validation:** lint + tsc; navigate New Research → run → open project → move across tabs → generate pack/analysis/report/print, all from the new layout.

**Acceptance:** No more deep inline accordions; each concern has its own tab/route; deep links to a project work.

**Risk/rollback:** Medium-high (navigation change). Depends on Phase 2 being done. Keep the old single-page flow reachable until the new one is verified.

---

## Phase 8 — UX polish

**Goal:** Make daily use smooth.

**Change / Create**
- Toast system (`src/components/Toast.tsx` + a small provider) for save/copy/generate feedback (replaces scattered inline text).
- Persist the research form to `localStorage` (restore on reload); "Clear form" button.
- Keyboard: **Ctrl/Cmd+Enter** to run research; `Esc` to close panels.
- Health as a **header status pill** that auto-checks on load (green/amber) and links to Diagnostics.
- Per-channel result **chips** with quick copy/open actions; collapse long previews by default.

**Validation:** lint + tsc; reload mid-edit (form restored), copy something (toast shows), Ctrl+Enter runs, health pill reflects tool state.

**Acceptance:** No inline "Copied!" hacks; form survives reload; primary actions have shortcuts.

---

## Phase 9 — Re-run / duplicate + export bundle + open folder

**Goal:** Faster iteration and one-click deliverables.

**Create**
- `src/app/api/projects/[projectId]/duplicate/route.ts` (or a client-side "seed New Research from this project's `metadata.json`") — **re-run** a niche with the same inputs.
- `src/app/api/projects/[projectId]/export/route.ts` — zip the project via PowerShell `Compress-Archive` through `commandRunner` (no dependency), saved under the project folder; return the path.
- "Open folder" / "Open report" — `explorer.exe "<path>"` via `commandRunner` (whitelisted, fixed verb, path validated inside `C:\research`).

**UI**
- Buttons on Project History / project workspace: **Run again**, **Export (.zip)**, **Open folder**.

**Validation:** lint + tsc; duplicate a project (form pre-filled), export a zip (file appears), open folder (Explorer opens the right path).

**Acceptance:** Re-run, export, and open-folder all work and stay inside `C:\research`.

**Note:** "Open folder" launches Explorer — still local-only and path-validated, but flag it as the one action that touches the OS shell.

---

## Phase 10 — Cross-project search & tags

**Goal:** Find past research fast.

**Create**
- `src/lib/projectSearch.ts` — scan `C:\research`, full-text search across `metadata.json` + report/output files (read-bounded; respects size caps).
- `src/app/api/search/route.ts` — `GET ?q=` returns matching projects + file hits.
- Tags: store in each project's `metadata.json` (additive field); `src/app/api/projects/[projectId]/tags/route.ts` to update.
- `src/components/ProjectSearch.tsx` + tag chips/filter on the Projects list.

**Validation:** lint + tsc; search a known term → correct projects/files; add a tag → persists and filters.

**Acceptance:** Search returns relevant projects/files; tags persist and filter.

---

## Phase 11 — Prospect mode

**Goal:** One-click client brief from a single domain (your cold-email workflow).

**Create**
- `src/lib/prospectMode.ts` — given a domain: webpage-read home/about/pricing/services + Exa "company news"/"competitors" + Reddit/Twitter mentions, into a new project.
- `src/app/api/prospect/route.ts` — `POST { domain }` → runs the above (reusing existing channel builders) → returns a project + auto-built source pack.
- `src/components/ProspectMode.tsx` — a focused input ("Paste a prospect domain") + run.

**Validation:** lint + tsc; enter a domain → a project is created with the prospect's pages + mentions + a ready source pack.

**Acceptance:** Domain in → usable client brief out, in one action.

---

## Phase 12 — More channels

**Goal:** Broaden sources.

**Add (whitelisted builders + UI cards), as available via CLI/HTTP-through-curl:**
- Hacker News (Algolia API via `curl.exe`), Product Hunt, news via Exa, optional GBP/Maps if a safe CLI exists.

**Change**
- `researchCommands.ts` (builders), `researchModes.ts` (presets/guides), channel cards, run route wiring.

**Validation:** lint + tsc; run each new channel; outputs saved with consistent naming.

**Acceptance:** New channels behave like existing ones (same safety, file conventions, error hints).

---

## Phase 13 — Compare view

**Goal:** Evaluate two niches/competitors side by side.

**Create**
- `src/app/compare/page.tsx` — pick 2 projects; show metadata + key report sections side by side; copyable combined comparison.
- Optional `src/app/api/compare/route.ts` if server assembly helps.

**Validation:** lint + tsc; select two projects → side-by-side renders; combined copy works.

**Acceptance:** Two projects compared in one view.

---

## Phase 14 — Tests + architecture docs  ⚠️ needs your approval

**Goal:** Lock down the bug-prone pure logic and document conventions.

### 🔧 What YOU need to do

Approve adding a dev-only test runner. On your OK I'll run:
```powershell
npm i -D vitest
```
(Dev dependency only; nothing ships to runtime, stays local.)

**Create**
- `vitest.config.ts` + `test` script in `package.json`.
- Unit tests for pure libs: `vttToText`, `markdownToHtml`, `slugify`/`sanitizeFilename`/`timestamp`, `generateChannelInputs`, `extractors` (Phase 6), and the path-safety guards (traversal rejection).
- `CLAUDE.md` (or `docs/ARCHITECTURE.md`) — the guardrails above, folder conventions, the safety model, and the research → report workflow, for future maintainers.

**Validation:** `npm test` green; lint + tsc.

**Acceptance:** Core pure functions covered by tests; architecture written down.

---

## Phase 15 — Autopilot brief (post-plan feature)

**Goal:** One click from research inputs to a finished brief — no manual paste.

**Create**
- `src/lib/localAnalysis.ts` — `generateLocalAnalysis` extracted from the
  local-analysis route (source pack → Ollama → save), now shared.
- `src/lib/autopilot.ts` — `runAutopilot(input)` chains
  `runResearchProject` → `generateLocalAnalysis` → `buildFinalReport`. Degrades
  gracefully (warns) if the local model is unavailable.
- `src/app/api/research/autopilot/route.ts` — SSE stream (stage + channel events).
- `src/lib/sse.ts` — shared client SSE reader.

**Change**
- `ResearchConsole` → `buildRunPayload()` shared by Run + Autopilot; `Run
  Autopilot ✨` button, live stages, and a final-report result panel.

**Acceptance:** One click produces research + source pack + local analysis +
final report. ✅ (smoke: llama3.1:8b, final report generated)

---

## Phase 16 — Batch prospect mode (post-plan feature)

**Goal:** Many prospect domains → a brief each, queued.

**Create**
- `src/app/api/prospect/batch/route.ts` — SSE, one domain at a time (≤25); each
  runs the prospect brief, or the full autopilot when `autopilot: true`. A failed
  domain is skipped, not fatal.

**Change**
- `ProspectMode` → Single / Batch toggle; batch textarea + per-domain progress
  list with project links; optional "Auto-analyze (Ollama)" per domain.

**Acceptance:** A domain list in → a project per valid domain out; failures
isolated. ✅ (smoke: 1 valid + 1 invalid → 1/2 succeeded)

---

## Notes / decisions to confirm as we go

- **Default Ollama model** (Phase 5): tell me which you pulled.
- **Concurrency limit** (Phase 4): start at 3; tune if your machine handles more.
- **Old single-page UI** (Phase 7): we keep it working until the new workspace is verified, then retire it.
- Anytime a phase reveals a better sub-ordering, I'll flag it before changing course.
