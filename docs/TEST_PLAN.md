# Syncore Research Console — Complete Test Plan

A real, end-to-end acceptance test of the whole tool. "Real" means you actually run
channels, build reports, and generate leads — then verify the output on disk and in the
UI, not just that pages load.

- **Quick smoke** (≈15 min): Phases 0, 1, 6, 11 — proves the core lead-gen path works.
- **Full test** (≈60–90 min): all phases.

For each check: **Steps → Expected → mark ✅/❌**. Projects are saved to
`C:\research\<project>\`; the tool **never deletes**, so test data is safe to leave.

---

## Phase 0 — Prerequisites (do first)

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 0.1 | App running | `npm run dev` | `http://localhost:3000` serves; terminal shows "Ready" | |
| 0.2 | Tools present | Open **/diagnostics** | mcporter, opencli, gh, curl.exe, yt-dlp, node, npm all **available** | |
| 0.3 | Browser bridge | /diagnostics → **Run doctor** | Daemon running + **Extension: connected** | |
| 0.4 | Social logins | Chrome open, logged in to LinkedIn, Instagram, Facebook, Reddit, X | Sessions active (doctor green) | |
| 0.5 | Local AI | **/settings** → set Ollama model (e.g. `llama3.1:8b`) → **Detect models** | Model listed + "Model set" | |
| 0.6 | (Optional) Telegram | /settings → bot token + chat id → Save | Saved | |

> If 0.3/0.4 fail, the **social channels** (Reddit deep-read, X, LinkedIn, IG, FB, YouTube
> search) will fail gracefully — that's expected, and covered in Phase 10.

---

## Phase 1 — Navigation & dashboard

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 1.1 | Home loads | Open **/** | Dashboard: quick actions, stat tiles, latest digest, recent projects | |
| 1.2 | All routes load | Click every nav item | Home, New Research, Prospect, Lead Pipeline, Leads, Projects, Watchlist, Compare, Settings, Diagnostics, Guide, Playbook — all render | |
| 1.3 | Active state | Navigate around | The current nav item is highlighted | |

---

## Phase 2 — Channels (the core — real gather)

Run **one big research run** that enables many channels, then inspect the output.

**Setup:** /research → Base topic `dental implants`, Market `Dubai`, Recency **Past month**,
Limit `5`. Switch channels to **Advanced** and enable: Exa, Reddit (add a subreddit e.g.
`PPC` + one post URL), Twitter/X (add one handle + one thread URL), LinkedIn (people query +
one profile URL), Instagram (query + one username), Facebook (query), Hacker News, News,
RSS (paste a feed e.g. `https://news.google.com/rss/search?q=dental`), GitHub, Webpage (paste
one site), YouTube (a search query + one video URL). **Run Research**.

| # | Check | Expected | ✅/❌ |
|---|---|---|---|
| 2.1 | Live progress | Channels stream ✓/✗ chips as they finish | |
| 2.2 | No-login channels succeed | Exa, News, RSS, Hacker News, GitHub, Webpage, YouTube transcript show **success** | |
| 2.3 | Social channels | With login (0.3/0.4) they succeed; without, they show an **amber hint** (not a crash) | |
| 2.4 | Files on disk | Open `C:\research\<project>\raw\` — each channel wrote a file (`exa-*`, `reddit-*`, `reddit-read-*`, `reddit-subreddit-*`, `twitter-*`, `twitter-user-*`, `twitter-thread-*`, `linkedin-people-*`, `linkedin-posts-*`, `instagram-search-*`, `instagram-user-*`, `facebook-search-*`, `hackernews-*`, `news-*`, `rss-*`, `github-*`, `webpage-*`, `youtube-search-*`) | |
| 2.5 | Real content | Open a couple of raw files — the `# ----- STDOUT -----` section has real results, not empty | |
| 2.6 | Recency applied | Open `news-*.xml` — query includes `when:30d`; `youtube-search-*` used an upload filter | |
| 2.7 | Prompts written | `reports/` has the 4 prompt files (analysis, strategy, cold-email, creative-hooks) | |

---

## Phase 3 — Pipeline (one project, manual)

Open the Phase-2 project (**/projects/<id>**).

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 3.1 | Stepper | Look at the 4-stage stepper | Research ✓; others not done; "Next step → Source Pack" | |
| 3.2 | Source pack | **Source Pack** tab → (optional template) → Generate Source Pack | A distilled pack renders; **Copy** works | |
| 3.3 | Manual AI | Copy the pack into Claude/ChatGPT, paste the reply into **Analysis** tab → Save Analysis Output | Output saved; stepper Analysis ✓ | |
| 3.4 | Local AI | Source Pack tab → **Analyze locally (Ollama)** | An analysis output is auto-saved (needs 0.5) | |
| 3.5 | Final report | **Analysis** tab → Final Report Builder → tick output(s) → Generate | `final-report-*.md` created; stepper Report ✓ | |
| 3.6 | Reports export | **Reports** tab → open report → Print-Friendly Export → open HTML → Ctrl+P → Save as PDF | Clean PDF | |
| 3.7 | Zip / folder | **Overview** → Export .zip; Open folder | `.zip` created; Explorer opens the folder | |
| 3.8 | Research quality | Overview → Research Quality panel | Lists per-channel coverage + any gaps | |
| 3.9 | Tags | Overview → add a tag | Tag persists after reload | |

---

## Phase 4 — Autopilot

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 4.1 | One-shot | /research → simple topic → **Run Autopilot ✨** | Streams research → analysis → report | |
| 4.2 | With Ollama | (0.5 set) | Result says "Local AI analysis saved"; opening the project shows all 4 stages done | |
| 4.3 | Without Ollama | Clear the model in Settings, re-run | Completes with a **warning** that the AI step was skipped (thin report) — no crash | |

---

## Phase 5 — Prospect

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 5.1 | Single | /prospect → a real domain + service + market → Run | A **Prospect Cold Email Brief** produced | |
| 5.2 | Auto-tags | Open the project | Tagged `cold-email` and `client-<brand>` | |
| 5.3 | Batch | /prospect batch → 2–3 domains | A brief project per domain | |
| 5.4 | Invalid input | Enter `not a domain` | Clear validation error (no crash) | |

---

## Phase 6 — Lead Pipeline (flagship automation)

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 6.1 | Run | /pipeline → `dental clinics` · `Dubai` · `Google Ads` · **max 2** → Run | Progress: discover → "Found N to prospect" → per-lead ✓ → digest | |
| 6.2 | Briefs built | Each prospect links to a brief; open one | Real cold-email brief for that domain | |
| 6.3 | Digest | Digest text lists new briefs + discovery project | Readable summary | |
| 6.4 | Auto-dedup | Run the **same niche again** | Previously-prospected domains show under "already prospected (skipped)" | |
| 6.5 | Save to watchlist | Click **Save to watchlist** | Toast "Saved…"; appears on /watchlist as a **lead-pipeline** entry | |

---

## Phase 7 — Watchlist, scheduling & distribution

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 7.1 | Save research watch | /research → configure → **Save to watchlist** | Entry appears on /watchlist | |
| 7.2 | Run all | /watchlist → **Run all now ✨** | Each entry runs (autopilot or lead-pipeline); a **digest** is written | |
| 7.3 | Digest visible | /watchlist digests list + **Home** latest digest | New digest shown | |
| 7.4 | Telegram (if 0.6) | Digest card → **Send to Telegram** | Message arrives in your chat | |
| 7.5 | Telegram (not set) | With no token | Toast "Telegram not configured — add… in Settings" (graceful) | |
| 7.6 | Schedule | `powershell -File scripts\register-nightly-task.ps1 -Time 07:00` | Task registered; `scripts\run-watchlist.ps1` triggers a run while app is up | |

---

## Phase 8 — Leads board

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 8.1 | Leads listed | Open **/leads** (after Phases 5/6) | Every cold-email brief appears as a lead | |
| 8.2 | Status toggle | Click **contacted**, then **won** on a lead | Badge changes; **reload** — status persists | |
| 8.3 | Filters | Click status tabs + type in the domain filter | List filters correctly; counts match | |
| 8.4 | Brief link | Click **Brief →** | Opens the project's source-pack tab | |

---

## Phase 9 — Compare, search, settings, docs

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 9.1 | Compare | /compare → pick 2 projects | Side-by-side comparison renders | |
| 9.2 | Project search | /projects → search box | Filters by name/topic/tag | |
| 9.3 | Settings persist | /settings → change model / add tool override → Save → reload | Values persist (written to `.syncore/config.json`) | |
| 9.4 | Diagnostics | /diagnostics → Re-check tools; Run doctor | Tool statuses + doctor output shown | |
| 9.5 | Guide & Playbook | /guide and /playbook | Both render; **/playbook → Save as PDF** works | |

---

## Phase 10 — Graceful failure (important)

| # | Check | Steps | Expected | ✅/❌ |
|---|---|---|---|---|
| 10.1 | Logged-out social | Disconnect OpenCLI / log out, run a LinkedIn or Instagram channel | Step fails with an **amber fix hint** ("make sure Chrome is open… `opencli doctor`"), run still completes | |
| 10.2 | Missing tool | (If any tool red on /diagnostics) run its channel | Clear "CLI tool not found" message | |
| 10.3 | Placeholder guard | Leave a literal `<topic>` in a query and Run | Validation error, not a bad command | |
| 10.4 | Empty channel | Enable a URL channel with no URLs | "No … provided" hint, other channels unaffected | |

---

## Phase 11 — Build & regression (developer)

| # | Check | Command | Expected | ✅/❌ |
|---|---|---|---|---|
| 11.1 | Lint | `npm run lint` | Exit 0, no errors | |
| 11.2 | Types | `npx tsc --noEmit` | Exit 0 | |
| 11.3 | Unit tests | `npm test -- --run` | All pass (55+) | |

---

## Results log

```
Date/tester: __________________
Environment: OpenCLI connected? __  Ollama model? __  Telegram? __
Quick smoke (0,1,6,11): PASS / FAIL
Full test: ___ / ___ checks passed
Blocking issues:
  -
Notes:
  -
```

**Definition of done:** Phases 0–8 pass with at least one real project + one real Lead-Pipeline
run producing actual briefs; Phase 10 degrades gracefully; Phase 11 is green.
