# Syncore Lead-Gen & Research Playbook

How **syncoretech.com** uses the Research Console to find, qualify, and win its own
clients — and to run the research that powers every service we sell.

This is written for *our* team, around *our* goals. It assumes the tool is installed
and running locally (`http://localhost:3000`). It is intentionally practical: every
section is a workflow you can run today.

---

## 0. How to think about this tool

The Console is two machines in one:

1. **A lead engine** — it finds businesses and decision-makers, pulls everything public
   about them, and turns that into a personalized outreach brief.
2. **A research brain** — it gathers real buyer language, competitor moves, ad creative,
   and market signal, then distills it into a decision-ready report.

Everything is **local-only**: no cloud, no login, no database. Projects are saved to
`C:\research\<project>\`. Nothing leaves your machine unless you send it somewhere.

The core loop is always the same:

> **Gather** (channels) → **Source Pack** (distil) → **AI Analysis** (Claude/ChatGPT or
> local Ollama) → **Final Report** → **Export / Act**

You can run that loop **manually** (you steer each step — best quality) or with
**Autopilot ✨** (one click does all of it with the local model — best for volume).

---

## 1. One-time setup (do this once)

1. **Tools** — open **/diagnostics** and confirm `mcporter`, `opencli`, `gh`, `curl.exe`,
   `yt-dlp` show *available*. Fix anything red before relying on it.
2. **Local AI (optional but recommended)** — install Ollama and set a model
   (e.g. `llama3.1:8b`) in **/settings**. This powers Autopilot and "Analyze locally"
   with zero API cost.
3. **Social login (required for the social channels)** — Reddit deep-reads, X, LinkedIn,
   Instagram, Facebook and YouTube-search run through **your logged-in Chrome session via
   OpenCLI**. Open Chrome, connect the OpenCLI extension, and log in to each network you
   plan to use. On **/diagnostics** click **Run doctor** — it must say the daemon is
   running and the extension is connected.
4. **Keep the toolchain current** — occasionally run the update commands listed on
   /diagnostics. Social platforms change often; updates are what keep the channels working.

**Which channels need login vs. not:**

| No login needed (always works) | Needs Chrome + OpenCLI + you logged in |
|---|---|
| Web research (Exa), News, RSS, Hacker News, GitHub, Webpage reader, YouTube transcript | Reddit read/subreddit, X search/user/thread, LinkedIn people/posts, Instagram, Facebook, YouTube search |

> **Ban-safety:** the social channels drive *your real accounts*. Keep result limits
> modest, don't blast huge batches, and stay logged in. The channel fails gracefully with a
> hint if the session drops.

---

## 2. The two big jobs

Everything below fits into one of two buckets. Jump to what you need.

- **Part A — Lead Generation:** find businesses to pitch, qualify them, and produce
  personalized outreach. This is how Syncore fills its own pipeline.
- **Part B — Research:** niche validation, competitor teardown, ad/creative angles,
  content/SEO, and meeting prep. This is how Syncore sounds like an expert and builds
  better campaigns.

---

# PART A — Lead Generation (fill Syncore's pipeline)

## A1. Build a target lead list

**Goal:** a list of businesses + decision-makers in a niche/market worth pitching.

1. On **New Research**, pick the **"Build a lead list"** job card. It presets the *Lead List*
   mode and turns on LinkedIn people-search, Instagram, Facebook and Exa.
2. Fill **Base topic / niche** (e.g. `dental clinics`, `HVAC`, `med spas`), **Market**
   (e.g. `Dubai`, `Austin TX`), and **ICP** (e.g. `clinic owners`).
3. Tick service focus **Lead Generation** (+ **Organic / Social Media** if you want IG/FB
   discovery emphasised). Click **Generate Suggested Channel Inputs** to auto-fill queries.
4. Review the sources (Advanced view) — LinkedIn people-search finds owners/marketing
   heads; Instagram/Facebook surface local businesses; Exa finds "best X in Y" lists.
5. **Run Autopilot ✨** for a fast first pass, or **Run Research** then drive it manually.
6. Open the project → the raw files list the businesses/profiles found. Feed them into the
   AI analysis to produce a structured shortlist (name, angle, why-now).

**Pro move:** enable **Webpage reader** and paste any known prospect sites to enrich the
list in the same run.

## A2. Qualify & prioritize — who actually has budget and pain

Not every lead is worth a pitch. Use these signals to rank them:

- **Hiring signal** → they have budget and a gap. Use the **Recency = Past month** setting +
  News/RSS; on LinkedIn, look at who's posting about growth.
- **Ad activity** → run **A/Competitor ad & creative teardown** (below) on the prospect's
  brand — if they're already running weak ads, that's your opening.
- **Voice-of-customer pain** → Reddit search + **Reddit thread read** (comments) and X for
  complaints in their category. Real pain = a real pitch.
- **Coverage check** → on the project **Overview**, read the **Research Quality** panel. If
  it flags "no usable results" for a source, the lead is thin — gather more before pitching.

## A3. Personalize outreach at scale — Prospect mode

**Goal:** a ready-to-send cold-email brief per prospect, grounded in their real footprint.

**Single prospect:**
1. Go to **/prospect**.
2. Paste the prospect's **domain**, set **Service to sell** (e.g. `Google Ads`,
   `Meta Ads`, `Website`) and **Market**.
3. Run it — the tool reads their site + public footprint and produces a **Prospect Cold
   Email Brief**: company summary, likely pain points, relevant Syncore services, 3 angles,
   5 subject lines, a personalized opener, a suggested offer, and the evidence behind each.
4. It auto-tags the project `cold-email` and `client-<brand>` so it's easy to find later.

**Many prospects (batch):**
- Use **Prospect batch mode** — paste many domains (one per line) with the same
  service/market. It runs each and produces a brief per domain. Ideal for working a list
  from A1.

**Deepen a single high-value prospect** before a big pitch:
- Add **LinkedIn posts** (their founder's profile URL), **Instagram user** (their handle),
  and **Reddit/X mentions** to the same project, then rebuild the brief. The more real
  detail, the more the opener lands.

## A4. Ongoing prospecting — the Watchlist (set-and-forget)

**Goal:** fresh leads/briefs on a recurring basis without re-typing anything.

1. Configure a lead-gen run on **New Research** (A1) for each niche/market you work.
2. Click **Save to watchlist**.
3. Go to **/watchlist** → **Run all now ✨**. Every saved watch runs through Autopilot and a
   **digest** is written (project links, coverage, report path).
4. **Schedule it nightly:** run `scripts/register-nightly-task.ps1` once (Windows Task
   Scheduler). Keep the app running at that time; `scripts/run-watchlist.ps1` triggers the
   batch and the digest appears on the Watchlist page each morning.

Use this to keep a rolling list of niches ("med spas — Dubai", "roofers — Texas",
"dentists — London") refreshing themselves while you sleep.

## A5. From brief to outreach / CRM

- **Export a brief:** open the project → **Reports** tab → **Print-Friendly Export**
  (Client style) → open the HTML → **Ctrl+P → Save as PDF**. Or **Export .zip** from
  Overview for the whole project.
- **Track leads:** use **tags** (auto `cold-email`, `client-<brand>`, plus your own like
  `hot`, `contacted`) and the **Projects** search to manage the pipeline.
- **Hand to your sender:** paste the angles/subject lines from the brief straight into your
  email tool (Instantly/Smartlead/Gmail). Keep sending manual — protect deliverability.

---

# PART B — Research (win the work, run better campaigns)

## B1. Validate a niche before you target it

**Goal:** decide whether a niche is worth Syncore's time and ad spend.

1. **"Validate a niche"** job card → set topic + market.
2. Run Autopilot ✨ (fast) — get pain points, demand, competitors, and a "worth targeting?"
   verdict. It pulls Exa (market/benchmarks), Reddit (complaints), X (operator takes), News.
3. Read the **Master/Strategy** analysis. Green-light or kill.

## B2. Competitor teardown (rival agencies *and* client competitors)

**Goal:** know exactly how a competitor is positioned, priced, and where they're weak.

1. **"Research competitors"** job card → topic = the competitor category or brand.
2. In Advanced, add **Webpage reader** (their site/pricing), **LinkedIn posts** (their
   founders' profile URLs), **Reddit reviews/alternatives**, and **News**.
3. Run manually, paste the source pack into Claude/ChatGPT for the sharpest teardown, save
   the analysis, and build the final **Competitor Breakdown** report.

## B3. Ad & creative angle mining + teardown

Two complementary jobs:

- **"Find ad / content angles"** — mines *buyer language* (Reddit/X/Exa) into hooks,
  pain-point copy, subject lines. Best for writing new creative from real words.
- **"Competitor ad & creative teardown"** — pulls what competitors *actually run* via
  **Instagram + Facebook + YouTube search + X**. Best for seeing the market's current
  creative and beating it. Pair with service focus **Creatives** / **Meta Ads**.

Use the **Recency** selector (Past week/month) to keep the teardown current.

## B4. Content & SEO research

1. **"SEO / content research"** job card (service focus **SEO** + **Content Marketing**).
2. It pulls Exa (keywords/intent), Reddit (real questions), and **YouTube search**
   (what's ranking/being watched) + RSS for ongoing topics.
3. Turn the analysis into a content calendar or an **SEO Opportunity** report — for Syncore's
   own site or a client's.

## B5. Client meeting prep

1. **"Prep for a client meeting"** job card → topic = the client/their niche, market.
2. Add **Webpage reader** for the client's + competitors' sites, and **LinkedIn posts** for
   their leadership.
3. Manual + AI → a **Client Meeting Brief**: their market, their competitors, pain points,
   and the exact Syncore angle to open with. Export to PDF and walk in prepared.

---

# PART C — Service playbooks (map each Syncore service to a run)

Pick the matching **service focus** on New Research and it auto-tunes the queries/channels.

| Syncore service | Service focus toggle | What to run | Best report template |
|---|---|---|---|
| Google Ads | Google Ads | Niche validation + competitor teardown; benchmarks via Exa | Strategy / Niche Opportunity |
| Meta Ads | Meta Ads | Ad & creative teardown (IG/FB/YouTube) | Ad Angles |
| Creatives / Reels | Creatives | Ad angle mining + teardown; buyer language | Ad Angles / Creative Hooks |
| Website | Website | Webpage reader on client + competitors; CRO signals | Website Audit |
| SEO | SEO | SEO/content research; YouTube search; Reddit questions | SEO Opportunity |
| Google Business Profile | GBP | Local Reddit + Exa "local SEO"; IG/FB local discovery | Strategy |
| Lead Generation | Lead Generation | Build a lead list; LinkedIn people + IG/FB + Exa | Client Meeting Brief / Cold Email |
| CRM / Automation | CRM / Automation | Technical research (GitHub) + workflow tooling | Automation Opportunity |
| Organic / Social Media | Organic / Social Media | IG/FB discovery + competitor content | Ad Angles / Strategy |
| Content Marketing | Content Marketing | YouTube search + RSS + Reddit questions | SEO Opportunity |

---

# PART D — The mechanics (how the loop actually runs)

### Manual run (best quality — you choose the AI)
1. **New Research** → configure (job card or manual) → **Run Research**.
2. Open the project → **Source Pack** tab → optionally pick a **Syncore template** →
   **Generate Source Pack** → **Copy** into Claude/ChatGPT.
3. **Analysis** tab → paste the AI's response → **Save Analysis Output**.
4. **Final Report Builder** → tick the output(s) → **Generate Final Report**.
5. **Reports** tab → Print HTML → PDF, or **Export .zip** from Overview.

### Autopilot ✨ (best for volume — fully local)
- One click after configuring: research → source pack → **local Ollama analysis** → final
  report. On opening the project, all four stepper stages are done — just review and export.
- If no Ollama model is set, it still gathers + builds a (thin) report and warns you; finish
  the AI step manually.

### The 4-stage project workspace
Research → Source Pack → Analysis → Report. The stepper shows ✓ from the project's files and
a "Next step →" banner points at the first unfinished stage. Check **Research Quality** on
Overview before exporting.

### Recency
The **Recency** selector (Any / 24h / Week / Month / Year) sharpens **News**, **Reddit
subreddit** browse, and **YouTube search** — use it for monitoring/teardowns.

---

# PART E — Suggested operating cadence

- **Daily (10 min):** check the **Watchlist digest**; pull 3–5 fresh leads into **Prospect
  mode**; send the briefs.
- **Weekly (1 hr):** run a **competitor teardown** in an active niche; refresh **ad angles**
  with Recency = Past week; add 1–2 new niches to the Watchlist.
- **Monthly:** **validate a new niche** before committing ad spend; run an **SEO/content**
  pass for Syncore's own site; review tags and archive dead leads.
- **Before every pitch:** **client meeting prep** run → PDF brief.

---

# Appendix — Channel quick reference

| Channel | Use it for | Login? |
|---|---|---|
| Exa (Web research) | Market facts, benchmarks, "best X in Y" lists | No |
| Reddit search / read / subreddit | Complaints, honest reviews, full threads + comments | Read/subreddit need login |
| Twitter/X search / user / thread | Operator takes; a specific handle's tweets; full threads | Yes |
| LinkedIn people / posts | Decision-makers (ICP); a profile's posts | Yes |
| Instagram search / user | Local-business + creative discovery; an account's posts | Yes |
| Facebook search | Local pages, groups, businesses | Yes |
| Hacker News | Founder/technical discussion, launches | No |
| News (Google News) | Recent press, funding, announcements | No |
| RSS | Monitor competitor blogs / brand mentions / feeds | No |
| GitHub repos / code | Tools, automation, technical alternatives | No (auth for private) |
| Webpage reader | Read exact client/competitor pages | No |
| YouTube search / transcript | Discover videos; extract transcripts | Search needs login |

## Guardrails & troubleshooting
- **Local-only, no delete** — the tool never deletes; projects live in `C:\research`.
- **Social channel failing?** Open Chrome, reconnect OpenCLI, confirm you're logged in, and
  **Run doctor** on /diagnostics.
- **Thin report?** The **Research Quality** panel lists exactly which sources produced
  nothing — gather those before exporting.
- **Autopilot report thin?** No Ollama model is set — add one in /settings, or finish the AI
  step manually by pasting the source pack into Claude/ChatGPT.
- **Keep limits modest on social** to protect your accounts.
