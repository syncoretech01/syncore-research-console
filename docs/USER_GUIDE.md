# Syncore Research Console — Complete Guide

A complete, in-depth operator's manual, grounded in how the app actually works.
Use the contents to jump around.

## Contents
1. What it is & the mental model
2. One-time setup (tools, auth, settings)
3. Core concepts (projects, channels, the pipeline, where files live)
4. The two ways to work: Manual vs Autopilot
5. The screens, one by one
6. Channel-by-channel deep dive
7. Research modes & service focus (how "Generate" works)
8. Source Pack tuning
9. AI analysis: local (Ollama) vs copy-paste
10. Final report & exporting (PDF / zip / folder)
11. Prospect mode (single + batch) — the cold-email engine
12. Compare, Search & Tags
13. Settings reference
14. Power tips & keyboard
15. Troubleshooting (per tool)
16. Recommended end-to-end workflows

---

## 1. What it is & the mental model

It's a **local-only research command center**. You give it a topic (or a prospect's
domain); it runs a set of **whitelisted command-line tools** to pull intelligence
from the web, Reddit, Twitter/X, Hacker News, news, GitHub, specific webpages, and
YouTube; then it helps you turn that raw material into **AI-ready packets and
finished reports**.

Everything is files on your machine under `C:\research`. No database, no login, no
cloud, no paid API. The "AI" step is either **a local model (Ollama)** or **you
pasting into ChatGPT/Claude and pasting the answer back**.

The core loop, every time:

```
Gather (channels) -> Distil (Source Pack) -> Analyze (AI) -> Report (final + export)
```

Two accelerators sit on top of that loop:
- **Autopilot** runs the whole loop in one click (uses the local model).
- **Prospect mode** turns a bare domain (or a list of domains) into briefs automatically.

---

## 2. One-time setup

The app *orchestrates* tools that must already be installed and working. Open
**Diagnostics** (left sidebar) or click **Run Health Check** on the New Research page
to see what's available.

| Tool | Powers | How to make it work |
|---|---|---|
| `mcporter` (Exa MCP) | Exa Web Search | Installed + Exa MCP reachable. Test: `mcporter call exa.web_search_exa query="test" numResults=3` |
| `opencli` | Reddit + Twitter/X | **Chrome must be open** with the OpenCLI extension connected. Test: `opencli doctor` |
| `gh` (GitHub CLI) | GitHub repo/code/issues | `gh auth login` once |
| `curl.exe` | Webpage Reader, Hacker News, News | Built into Windows; needs internet |
| `yt-dlp` | YouTube transcripts | Install it; its first run is slow (~25s startup). Path is auto-detected or set in Settings |
| `ollama` | Local AI analysis + Autopilot | Install from ollama.com, `ollama pull llama3.1:8b`, set the model in Settings |
| `node`, `npm` | the app itself | already present if it runs |

**The sidebar health pill** auto-checks the core tools on load: green = ready,
amber = something missing, red = backend offline. It links to Diagnostics. The pill
checks `mcporter, opencli, gh, curl.exe, node, npm` — `yt-dlp`/`ollama` are checked
on demand (Health Check / when used).

**Key idea:** missing tools degrade *gracefully*. If `opencli` isn't connected, the
Reddit/Twitter steps fail with a hint and the rest of the run still completes. You
never lose a run because one channel is down.

Then visit **Settings** (Section 13) and set your defaults — especially the
**Ollama model** if you'll use local analysis or Autopilot.

---

## 3. Core concepts

**Project** = one research run. It gets a folder:
`C:\research\<slug>-<timestamp>\` containing:

```
metadata.json     <- every input you gave (the source of truth; powers "Run again", search, compare)
raw\              <- verbatim tool output, one file per channel query
                     (exa-01.txt, reddit-01.yaml, hackernews-01.json, news-01.xml, webpage-01-*.md, yt-*.log ...)
clean\            <- cleaned artifacts (YouTube transcripts as .txt)
reports\          <- the 4 generated prompts, AI source packs, analysis outputs, final reports, print HTML
```

**Channel** = one source (Exa, Reddit, ...). You pick which to run and what to feed each.

**Source Pack** = one distilled markdown file combining project context + a
paste-ready instruction + the high-signal contents of your raw/clean files. This is
what you feed an AI.

**The 4 prompts** generated automatically on every run (in `reports\`): master
analysis, strategy, cold-email, creative-hooks. Each is copy-ready.

**No delete.** The app never deletes anything. Cleanup of old/test projects is
manual (delete the folder in Explorer).

---

## 4. The two ways to work

**Manual (maximum control)** — Run Research, then in the project workspace generate a
Source Pack, run/paste AI analysis, save outputs, build a final report, export. Use
when quality matters and you want to steer each step (client deliverables, important
niches).

**Autopilot (one click)** — On New Research, fill the form and click
**Run Autopilot**. It runs the channels -> builds the source pack -> runs the
**local Ollama** analysis -> assembles a final report, streaming progress the whole
way. Use for speed and first drafts. If Ollama is unavailable it still produces
research + source pack + a thinner report, and tells you the AI step was skipped.

Rule of thumb: **Autopilot for breadth/speed, Manual for depth/polish.** You can
always Autopilot first, then refine manually in the same project.

---

## 5. The screens, one by one

**Left sidebar:** New Research · Prospect · Projects · Compare · Settings ·
Diagnostics, plus the health pill.

### New Research (`/`)
- **Tool Health Check** — verify tools before a big run.
- **Research Setup** — Project name, Research mode, Base topic, Market/location,
  Target customer (ICP), Result limit (1-20), Exclusions, Notes, and **Syncore
  service focus** (8 checkboxes).
- **Generate Suggested Channel Inputs** — fills every channel below from the chosen
  mode + focus, using **local templates only (no AI)**. The fastest way to a good run.
- **Research Channels** — a card per channel; tick to enable, expand to edit queries.
- **Run Research** (saves files + 4 prompts) or **Run Autopilot**. Live progress
  shows per-channel chips and, for Autopilot, the current stage.

### Project workspace (`/projects/[id]`)
A workflow stepper + tabs:
- **Overview** — Run again · Export (.zip) · Open folder; metadata; **Tags editor**;
  channels; service focus; file lists; prompt previews (copy any of the 4 prompts).
- **Source Pack** — build the distilled packet and/or **Analyze locally (Ollama)**.
- **Analysis** — **Analysis Outputs** (paste an AI response back in and save it) +
  **Final Report Builder** (combine selected outputs).
- **Reports** — **Report Library**: view/copy any report, and **Print-Friendly
  Export** -> HTML you open and Ctrl+P -> Save as PDF.

### Projects (`/projects`)
Search box + tag-filter chips + project cards (with tag chips). Click **View Project**.

### Prospect (`/prospect`), Compare (`/compare`), Settings, Diagnostics — Sections 11, 12, 13.

---

## 6. Channel-by-channel deep dive

Enter **one query per line** in each channel's box. `<topic>` / `<market>`
placeholders get substituted (the app blocks a run if any `<...>` placeholder is left
unfilled). The **Result limit** controls how many results Exa / GitHub / Hacker News
return.

- **Exa Web Search** (`mcporter`) — broad web facts, benchmarks, competitor/market
  pages. Also has a **Fetch URLs** box to pull specific article URLs (falls back to
  the Webpage Reader if Exa fetch isn't available). Best general-purpose channel;
  almost always worth enabling.
- **Reddit Search** (`opencli`) — real customer complaints, objections, buyer
  language. The **Subreddit** field is **a note only** (saved into prompt context;
  the search itself uses your query). Great queries: `<topic> problems`,
  `<topic> complaints`, `<topic> worth it`.
- **Twitter/X Search** (`opencli`) — current operator opinions, tactical takes,
  founder gripes. **Accounts/handles** field is **note only**.
- **Hacker News** (`curl` -> Algolia, keyless) — technical/founder discussion, Show
  HN launches, tooling debates. Queries are plain terms (`<topic>`,
  `<topic> alternative`, `<topic> show hn`).
- **News** (`curl` -> Google News RSS, keyless) — recent press, launches, funding,
  acquisitions. `<topic> funding`, `<topic> launch <market>`.
- **GitHub** (`gh`) — separate **Repo search** and **Code search** boxes. If you also
  give a specific **owner/repo**, it additionally pulls that repo's overview + issue
  list. **Issue keyword** is note only. Requires `gh auth login`.
- **Webpage Reader** (`curl` -> Jina) — reads exact pages (client site, competitor
  pricing, landing pages). One URL per line; optional **labels** (one per line) name
  the saved files; a **purpose** dropdown tags intent. Your competitor/client-site
  channel.
- **YouTube Transcript** (`yt-dlp`) — paste video URLs; it downloads subtitles and
  cleans them into `.txt`. Needs the video to have captions; set transcript
  **language** (default `en-orig,en`). Slow to start (~25s); be patient.

**Tip:** You rarely hand-type all of this. Use **Generate Suggested Channel Inputs**
(next section), then trim/add.

---

## 7. Research modes & service focus

**Research mode** picks a template of channels + queries. **Generate Suggested
Channel Inputs** then expands `<topic>`/`<market>` into real queries and auto-enables
the right channels — all local, no AI.

The 9 modes: Niche Validation · Client Meeting Prep · Competitor Deep Dive · Cold
Email Personalization · Ad Creative / Hook Mining · SEO / Content Research ·
Technical / GitHub Research · YouTube Learning · Custom.

**Service focus** (Google Ads, Meta Ads, Creatives, Website, SEO, GBP, Lead Gen, CRM)
*augments* the generated queries — e.g. Google Ads adds CPC/ROAS benchmark queries;
**Lead Gen / CRM auto-enable the GitHub channels** with tooling queries.

**Workflow:** set Project name -> Base topic -> Market -> ICP -> pick a mode -> tick
service focus -> **Generate** -> review/trim the per-channel boxes -> Run. The
generated queries are a strong starting point, not gospel; delete weak ones and add
specifics.

---

## 8. Source Pack tuning (the AI's input)

In a project's **Source Pack** tab:
- **Prompt type** — strategy / cold-email / creative-hooks / master. Sets the
  instruction block at the top of the pack.
- **Max chars per file** (1,000-30,000; default 12,000) — caps each included file so
  one giant transcript can't dominate. Raise it for richer context, lower it to fit
  more files within an AI's limit.
- **Include raw / clean / reports** — which folders to pull from. Default all on. For
  a tighter pack, raw + clean only.
- **Raw mode** — off by default. Off = the app extracts just the useful STDOUT and
  tidies it (recommended). On = full raw output incl. debug headers/stderr (use only
  when debugging a channel).

Click **Generate Source Pack** -> it saves `reports\ai-source-pack-<type>.md` and
shows it with a **Copy** button, plus which files were included and which got
truncated.

**Best practice:** generate a **master** pack for an overall brief; generate
**cold-email** or **creative-hooks** packs when you specifically want those outputs.
Keep max-chars at 12k unless your AI complains about length.

---

## 9. AI analysis: local vs copy-paste

**Option A — Local (Ollama), zero copy-paste.** In the Source Pack tab click
**Analyze locally (Ollama)**. It builds the pack, pipes it to your configured model,
and **saves the response straight into Analysis Outputs**. Slowest on CPU (a few
minutes for an 8B model) but fully local and hands-off. This is exactly what
Autopilot uses.

**Option B — Copy-paste to ChatGPT/Claude (highest quality).**
1. Copy the **Source Pack** (or one of the 4 ready prompts from Overview).
2. Paste into ChatGPT/Claude; let it produce the analysis.
3. Back in the **Analysis** tab -> set output type + title -> **paste the response**
   -> **Save Analysis Output**.

Either way you end up with saved **Analysis Outputs** you can view, copy, and roll
into a final report. Save multiple (e.g., one strategy, one cold-email, one creative)
to assemble a richer report.

---

## 10. Final report & exporting

**Analysis tab -> Final Report Builder:** give it a title, **tick which Analysis
Outputs to include**, add optional extra notes, **Generate Final Report**. It writes
`reports\final-report-<title>-<timestamp>.md` and shows it with a copy button.

**Reports tab -> Report Library:** view/copy any saved report. For a deliverable, use
**Print-Friendly Export**: pick **Internal** or **Client** style, toggle metadata,
**Generate Print HTML** -> open the saved `.html` in your browser -> **Ctrl+P -> Save
as PDF**.

**From Overview:** **Export (.zip)** bundles the whole project folder (via PowerShell
`Compress-Archive`) — hand the zip to a teammate. **Open folder** launches Explorer
at the project (the one action that touches the OS shell; still path-validated inside
`C:\research`).

---

## 11. Prospect mode — the cold-email engine

`/prospect`. Two tabs:

**Single:** paste one domain (`acme.com`, or a full URL — it normalizes
scheme/`www`/path). One click runs a focused brief automatically:
- Reads **home, about, services, pricing, contact** pages.
- Exa: **"<domain> company news", "competitors", "reviews"**.
- Reddit + Twitter brand **mentions**.
- Builds a **master source pack** ready to paste.
It creates a normal project (mode = Cold Email Personalization), so everything in the
workspace (analysis, report, export) applies.

**Batch:** paste **up to 25 domains, one per line** -> a project per domain, processed
one at a time with a **live per-domain status list** and project links. A
bad/unreachable domain is **skipped, not fatal**. Tick **"Auto-analyze with Ollama"**
to run the full **Autopilot per domain** (research + AI + final report each) —
powerful but slow; leave it off for a fast first sweep, then open the interesting
ones and analyze deeply.

**Cold-email playbook:** Batch your prospect list (autopilot off) -> skim each brief
-> for the promising ones, open the project, run Analyze locally *or* paste into
Claude with the cold-email prompt -> save output -> build/export the report or lift
the email angles directly.

---

## 12. Compare, Search & Tags

**Compare (`/compare`):** pick two projects; see metadata + a chosen report **side by
side**; **Copy combined comparison** produces one markdown doc of both. Great for
"which niche is better" or competitor-vs-competitor.

**Search (`/projects`):** the search box matches project **names, topics, tags, and
the full text of saved files** (bounded for speed). Use it to find that one project
where a competitor or phrase showed up.

**Tags:** open a project -> Overview -> **add tags** (e.g. `client-acme`, `won`,
`high-priority`; up to 30, <=40 chars). On the Projects list, **tag chips** show on
cards and a **tag filter** narrows the list. Tags also feed search. Build a tagging
habit early — it's how the library stays usable at 100+ projects.

---

## 13. Settings reference (`/settings`)

Stored at `C:\research\.syncore\config.json` (delete it to reset to defaults).
- **ytDlpPath** — explicit path if `yt-dlp` isn't on PATH ("" = auto-detect).
- **jinaBase** — Webpage Reader proxy base (default `https://r.jina.ai/`).
- **defaultLimit** — result limit seeded into the form (1-20).
- **defaultSubLangs** — YouTube transcript languages (default `en-orig,en`).
- **ollamaModel** — model for local analysis + Autopilot (e.g. `llama3.1:8b`).
  **Set this** if you want local AI.
- **toolOverrides** — explicit path per tool name, if any CLI lives somewhere unusual.

---

## 14. Power tips & keyboard
- **Ctrl/Cmd+Enter** runs research from anywhere on the New Research page.
- The **form auto-saves** to localStorage and restores on reload; **Clear form**
  wipes it.
- **Run again** (Overview) re-seeds the New Research form from a past project's
  metadata — iterate a niche without retyping.
- Generated queries are templates — **delete the weak ones**; 4 sharp queries beat 10
  generic ones.
- Keep **max-chars at 12k** unless the AI complains; raise **Result limit** for
  breadth, but more results = more noise.
- Use **Exclusions** to steer the AI away from irrelevant segments (it's passed into
  every prompt).
- Name projects so the **slug** is searchable later (e.g. "Dubai dental implants" not
  "test3").

---

## 15. Troubleshooting (the app gives targeted hints per failure)
- **Reddit/Twitter failed** -> Chrome open? OpenCLI extension connected? Run
  `opencli doctor`.
- **GitHub failed** -> `gh auth login`.
- **Exa failed** -> test `mcporter call exa.web_search_exa query="test" numResults=3`.
- **Webpage/HN/News failed** -> it's `curl` + internet; check connectivity (HN/News
  are keyless public endpoints).
- **YouTube produced nothing** -> the video likely has no captions in your language,
  or the URL is wrong; transcripts only work when captions exist. Expect a slow
  (~25s) start.
- **Local analysis / Autopilot "no model"** -> set **ollamaModel** in Settings and
  `ollama pull` it. Timeouts on CPU -> use a smaller model or fewer/smaller files
  (lower max-chars).
- **A channel shows "No queries provided"** -> you enabled the card but left it empty;
  add queries or set a Base topic (which auto-fills query channels).
- **Run blocked on placeholders** -> you left a `<topic>`/`<market>` in a query; fill
  the field or edit the query.

---

## 16. Recommended end-to-end workflows

**A) Validate a new niche (30-45 min, high quality)**
1. New Research -> name, base topic, market, ICP -> mode **Niche Validation** -> tick
   relevant service focus -> **Generate** -> trim queries (Exa + Reddit + Twitter + News).
2. **Run Research**, watch the chips.
3. Project -> Source Pack -> **master**, 12k -> **Generate** (or **Analyze locally**).
4. Paste pack into Claude/ChatGPT for the deep read -> **Save Analysis Output**.
5. (Optional) save a second **cold-email** output.
6. **Final Report Builder** -> include outputs -> Generate -> **Print HTML -> PDF**.
7. **Tag** it (`niche-validation`, verdict tag like `pursue`/`pass`).

**B) Cold-email a list of prospects (fast sweep -> deep dive)**
1. Prospect -> **Batch** -> paste domains (autopilot **off**) -> Build briefs.
2. Skim each brief; open the promising projects.
3. In each, **Analyze locally** or paste the **cold-email prompt** into Claude -> save output.
4. Lift the 3 angles + subject lines; export a one-pager if needed. Tag `client-<name>`.

**C) One-click first draft (fastest)**
1. New Research -> fill form (or **Generate**) -> **Run Autopilot**.
2. When it lands, open the project -> read the final report -> refine via manual
   analysis if it's worth pursuing.

**D) Decide between two options**
- Run both as projects -> **Compare** -> copy the combined doc into your notes/AI for
  a tie-break.
