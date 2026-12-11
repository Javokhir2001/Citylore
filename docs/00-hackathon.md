# CityLore AI — Hackathon Compliance & Strategy

**Event:** "Amplify Your Ideas" — AWS Builder Center hackathon
**URL:** https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae
**Window:** Dec 7, 2026 5:00 PM PST → **Jan 15, 2027 11:59 PM PST** (submission deadline)
**Category we enter:** `#commercial-potential` (exactly one tag allowed; 2 winners per category)

---

## 1. Hard submission requirements (all mandatory)

| # | Requirement | Our plan | Status |
|---|---|---|---|
| 1 | **Agent Toolkit proof** — proof the Amplify skill was installed in the AWS Agent Toolkit and used to build the app | `aws agent-toolkit add-skill --skill-name aws-amplify` (installs into Claude Code) **before writing the first line of app code**; evidence plan in **§1.4** (install capture, skill-loaded proof, BUILDLOG.md, article/README narrative) | ☐ |
| 2 | **Amplify deployment** — web app deployed on AWS Amplify, built on the Amplify **free tier** | **Amplify Gen 3** ("the new AWS Amplify"): managed Postgres backend + hosting, Basic ($0) plan. Free-plan traps (7-day backend pause) handled in `08-cost-ops.md` §1 | ☐ |
| 3 | **Live app** — per the Terms: *"live and publicly reachable by judges **and the AI scoring system**"*; *"Apps that are not live do not move on to judging"* | Public landing page at the root (no login wall), demo credentials in the README, `main` frozen from Jan 14, daily smoke-test through judging | ☐ |
| 4 | **GitHub repo** with app code and README — **public, OSI license** (§1.1) | This repo, **AGPL-3.0** (OSI-approved; chosen deliberately for the business — see §1.3), public before submission; README with quickstart, architecture diagram, screenshots, demo credentials | ☐ |
| 5 | **Demo video < 3 min**, public on a named platform, **verbal competition mention, description starts `#AWSAmplifyCompetition`** (§1.1) | YouTube; script: "a few free hours in an unfamiliar city center" — map → photo → story → voice in one continuous flow (the layover is the hook, the demo shows what the product actually does: enrich time *in* the city, not plan the transit) | ☐ |
| 6 | **Article, 500+ words on AWS Builder Center** — per the Terms, must include: (a) overview + problem, (b) "aha" moment, (c) community tip/resource, (d) lessons + what we'd do differently, (e) **cost of running the app**, (f) **the designated category**, (g) **links to live app, repo, and video** | Draft alongside development; cost section = measured numbers from `08-cost-ops.md` dashboards | ☐ |
| 7 | **One category tag** | `#commercial-potential` | ☐ |
| 8 | **Original work** — "an app that has not been published before" | Greenfield; nothing published previously | ☑ |

### 1.1 From the full Rules — confirmed (source: the official Terms text, an excerpt of which the author supplied directly; the external design review retrieved the same Rules content independently. Our own in-session fetches of the Rules tab returned only the About text.)

| Rule | Our compliance | Status |
|---|---|---|
| Repo must be **public** with an **OSI-approved license** | **AGPL-3.0** at repo root; repo flipped public before submission | ☑ adopted |
| Article published **on AWS Builder Center**, linking app + repo + video | Article written there, all three links in it | ☑ adopted |
| Video **verbally mentions the competition**; description **begins with `#AWSAmplifyCompetition`** | In the video script + upload checklist (first line of description) | ☑ adopted |
| Video **publicly hosted on named platforms** | YouTube, public | ☑ adopted |
| **Team ≤ 5; one entry** per person/team | Solo, one entry | ☑ |
| Judging window **Jan 16 – Feb 12, 2027**; app available throughout | Keep the live URL up and monitored through the week of Feb 22 (gate announcements) to be safe | ☑ adopted |
| Excluded-countries list | Uzbekistan not excluded; personal eligibility (age, employment) **self-attested by the author** — not independently verified | ☑ |

### 1.2 Judging access — tiered by evaluator capability

The Terms require the app be *"live and publicly reachable by judges and the AI scoring system."* How the AI scorer works is **not published** — so we design for the weakest plausible client and upward, without exposing metered inference publicly:

| Tier | Evaluator it serves | What they get | Cost/abuse surface |
|---|---|---|---|
| 0 — Root landing page | A plain HTTP fetch that executes no JS (the likely AI-scorer baseline) | **Static/SSR HTML with real text**: pitch, screenshots, embedded demo video, architecture, repo/article links. `robots.txt` allows crawling; no bot-blocking on public pages; first paint independent of the (possibly sleeping) backend | None — static |
| 1 — Public `/demo` tour | Browsing agents, impatient humans | Read-only guided tour in the real UI: seeded map + a scripted golden-path walkthrough (sample photo → recognition → story) as **clearly-labeled recorded examples** | None — no auth, no credits, no Bedrock calls |
| 2 — Demo credentials | Human judges, capable agents | The real app via **dedicated demo accounts with their own security model** (below) | Bounded by the demo allowance + daily reset; sidesteps the 100-OTP-emails/day ceiling (judges log in, never sign up) |

**Demo-account model (demo ≠ normal account).** Two problems a naive "share 5 real accounts" plan ignores: our login is OTP/magic-link, so a pre-created account still needs inbox access to sign in; and several visitors inside one owner-scoped identity see each other's chats/photos and could spend each other's credits or delete the account. The contract instead:
- Demo accounts use **email + password** (on by default in Gen 3 Better Auth; passwordless stays the flow for real users) — the README/article publish the demo email + password, no inbox involved. These are throwaway credentials created for publication, not secrets.
- `profiles.role = 'demo'` (`03-data-model.md` §1): full golden path allowed (map, chat, photo ID, narration), but **no account deletion, no profile edits**, capped daily-auto-topped credits outside signup economics.
- A **visible banner** on demo sessions: "Shared demo account — others may see what you post here; don't upload personal photos."
- A **daily reset job** wipes demo conversations, uploads, and ledgers back to the seeded state, so judges mostly meet a clean account and cross-visitor exposure is bounded to one day of demo traffic.
- No session tokens or reusable secrets in the README — only the login pair for accounts designed to be public.
- This is a **shared sandbox, honestly labeled — not isolation**: within a day, visitors can see (and could copy) each other's demo activity and spend the shared balance; the reset bounds, it does not prevent. Acceptance checks before exposing the mode — restriction enforcement in grants/handlers (not hidden UI), verification that the **managed-auth account surface** (password/email change, deletion, recovery) can't let a visitor disable the shared identity, a reset protocol that coordinates with in-flight operations, and the upload-point warning — live in `07-security.md` §1.1.

**Deliberately not done:** anonymous access to live inference during judging — an unauthenticated Bedrock endpoint while 2,500 participants browse each other's projects is an open wallet (`07-security.md` §2). Public anonymous map *browsing* stays a deferred product tradeoff (`01-product.md` §4.3). We also do not tailor to an assumed scorer implementation — the tiers are good product surface regardless (`§3.4` note).

### 1.3 License strategy (business-compatible open source)

Decision: **AGPL-3.0** for the public submission repo. Rationale and rules of the road:
- The license binds *recipients*, not the copyright owner — the author can develop privately, relicense future versions, and sell proprietary licenses at any time. The published snapshot stays open forever for whoever copied it; that's the irreversible part.
- AGPL's network-source clause (§13): whoever runs a **modified** version as a network-interactive service must **offer the Corresponding Source to that service's users**. It is the standard commercial-open-source deterrent and fully OSI-approved — but it is narrower than "competitors must publish everything": §13 attaches to *modified* versions (merely running unmodified code is not conveying and carries no §13 obligation), and enforcement is on us. Not legal advice; the license text itself governs — read it for any decision that depends on it.
- **No outside contributions** are merged into the public repo without a CLA (otherwise future relicensing needs every contributor's consent). Easiest MVP policy: issues welcome, PRs closed with thanks.
- **Content ≠ code:** stories, photos, and real catalog data are *not* under AGPL. The repo carries only a small demo seed set with a notice that both reserves rights and permits use ("seed content may be used to run and evaluate this software; all other CityLore content rights reserved" — a blanket all-rights-reserved would contradict shipping runnable seed data). Real catalog, user data, secrets: never in the repo.
- Post-competition: keep the repo public through the judging window and winner announcement (week of Feb 22), then **archive it** with a "development continues privately" note and move on in a private repo.

### 1.4 Agent Toolkit evidence plan (requirement #1 — evidence is generated, never reconstructed)

The rules say *install the Agent Toolkit with the Amplify skill and use it to build the application* but prescribe no proof format, so we over-document cheaply. Everything below is captured **as it happens**, starting with the very first W1 command — a usage trail cannot be credibly backfilled:

| Evidence | How captured | Where it surfaces |
|---|---|---|
| Install moment | Screenshot + saved text output of `aws agent-toolkit add-skill --skill-name aws-amplify` and the skill listing afterwards, with toolkit/skill versions and date (redact AWS account ID and any personal paths/emails) | `docs/evidence/` in the repo; one screenshot in the article |
| Skill actually loaded by the agent | Claude Code's available-skills listing showing `aws-amplify`, and a transcript excerpt of the first scaffolding turn where the skill's guidance is followed | `docs/evidence/`; quoted in the article's "how it was built" section |
| Continuous usage | `BUILDLOG.md` — short dated entries written during the build: "used the Amplify skill to scaffold / generate `amplify.jsonc` / write migration / fix deploy error X", each tied to the commit hash it produced | Repo root; linked from README |
| Corroborating timeline | Git history whose commits align with the build log and with Amplify deployment history (the app existing on Gen 3, deployed via the CLI the skill drives, is itself corroboration) | Repo + live app |
| The narrative | README "How this was built" subsection (agent = Claude Code, toolkit + skill versions, what the skill contributed) and the article's required build-overview section (a) | README + Builder Center article |

House rules: evidence shows real usage only — no staged re-runs presented as the original, no fabricated transcripts; screenshots are scrubbed of account IDs, emails, and tokens before committing; the skill's *own files* are not committed to our repo (it's AWS's distribution — we reference versions, not vendor their content).

## 2. Judging gates & timeline

| Gate | When | What |
|---|---|---|
| Submission due | **Jan 15** | Everything in §1 complete |
| Gate 1 — AI + human scoring | week of Jan 18 | Top 100 → semi-finalists |
| Gate 2 — human judging | week of Jan 25 | AWS experts pick 50 finalists |
| Finalist revisions | week of Feb 1 | Judge feedback + **one week to refine** |
| Gate 3 — human judging | week of Feb 8 | 10 winners (2 per category) |
| Winners announced | week of Feb 22 | Champion: $15k + $5k credits; Runner-up: $5k + $5k credits |

**Implication of Gate 1 including AI scoring:** the repo, README, and article must be *machine-readable quality* — clear structure, explicit architecture description, no dead links. (What documents the scorer reads, and how, is **not published** — good documentation is justified on its own merits, not on assumed knowledge of the scoring implementation.)

## 3. Judging criteria → how CityLore scores (25% each)

### 3.1 Technical innovation & originality
*"How fresh the idea is and how creatively it uses Amplify and other AWS services."*

Our story: **the new Amplify (Gen 3) used to its full depth** — managed Postgres pushed through its pgvector + PostGIS extensions, RLS as the authz layer, both first-party integrations (Bedrock, S3), passwordless Better Auth — plus Amazon Location (maps) and Polly (narration).
The novel bit to lead with: **geo-filtered multimodal recognition** — an indexed PostGIS filter narrows candidates by GPS and pgvector ranks them against admin-taught photo embeddings in the same SQL statement; no separate vector service, no custom model training (curation, calibration and evaluation still required — and the evaluation results become article material), pennies per photo.

### 3.2 Craft & execution
*"Clean, responsive UI, error handling, well-organized repo, README."*

- Mobile-app-feel web UI that is also flawless on desktop (judges will open it on a laptop).
- Every failure mode handled visibly: offline, denied GPS, no credits, Bedrock throttle, unrecognized photo.
- Repo organized per `02-system-design.md`; README with architecture diagram and 2-minute local setup.

### 3.3 Usefulness & impact
*"Solves a real problem for real people in its category."*

The pitch: solo travelers and layover tourists don't book group tours — CityLore turns free hours **in the city center** into a self-paced guided tour (the layover is the hook; the MVP enriches the time in the city, it does not plan the airport-to-city logistics — `01-product.md` §2). Commercial potential is explicit: the **credit system is the monetization**, live in the demo, not a slide.

### 3.4 Creativity & storytelling
*"How clearly the article and demo video explain the idea, the build, and what you learned."*

- Video: one continuous narrative set where the product actually operates (in central Tashkent: open map → walk to TV Tower → snap photo → hear the story → run out of credits → top-up screen = business model shown, not told). The layover persona is the opening hook, not a demonstrated airport-to-tour flow.
- Article: build honestly around the Agent Toolkit workflow (that's requirement #1 anyway) and the geo+embeddings "aha" moment.

## 4. Rules-driven architecture constraints (decided)

These decisions were made **because of the event rules** and are logged in `02-system-design.md` §ADR:

1. **Amplify Gen 3 is the platform and the IaC** (`amplify.jsonc` + SQL migrations in git). **Pulumi (Python) survives in a deliberately tiny role:** the S3 bucket and AWS Budgets — the resources Amplify's integrations attach to but explicitly do not create. Everything else Pulumi could do is deferred (`09-roadmap.md`).
2. **No Go for the hackathon.** Gen 3 server logic = Next.js route handlers deployed with the app. One language front-to-back maximizes velocity; the latency bottleneck is Bedrock inference, not runtime speed.
3. **Postgres, but the managed Gen 3 one — not RDS we operate.** Included in the free plan, sleeps after 5 min idle, and brings pgvector + PostGIS, which our recognition feature is built on.
4. **Free-tier discipline.** Variable costs (Bedrock, maps, email) are controlled by layered admission controls — the user wallet is one layer, not the whole mechanism (`07-security.md` §2). A mid-judging plan upgrade is **not assumed permissible**: organizer confirmation is an open question (`08-cost-ops.md` §1).

## 5. Sprint plan (5 weeks, solo)

Reordered after design review: **the distinctive risk (recognition accuracy) and the platform seam move to the front**; voice/IaC polish moves back.

| Week | Deliverable |
|---|---|
| W1 (Dec 10–14) | **Prove the platform seam, nothing optional:** Amplify skill via Agent Toolkit (proof captured); pinned supported Next.js version; `create` + first CLI deploy; **deployed OTP sign-in + session verified on the hosted URL**; one user-scoped read through RLS; one protected streaming route; both Bedrock model permissions (text/vision + Titan) + first real invokes; bounded direct-to-S3 upload; Budgets up (Pulumi). Rules matrix confirmed in browser (§1.1) |
| W2 (Dec 15–21) | **Recognition spike with evaluation** (`04` §3.4): ingest seed landmarks, run the holdout benchmark, decide thresholds — *if accuracy disappoints, this is when we still have time to adapt the product*. Data model migrations + money functions with negative tests |
| W3 (Dec 22–28) | Golden path end-to-end: map page (seeded POIs) → chat with streaming + durable operations → identify flow → profile/ledger. Public landing page |
| W4 (Dec 29–Jan 4) | Admin panel (draft/publish, resumable ingestion, provenance); failure-state hardening (negative E2E list, `05` §8); voice (browser first; Polly only if the permissions spike passed) |
| W5 (Jan 5–14) | Cross-device QA, restore drill, judge demo accounts (tier 2), `/demo` guided tour from real recorded outputs (tier 1), crawlability check (fetch root with curl — real text must come back), demo video, Builder Center article, README; **submit Jan 13–14 (buffer)** |

**Rule of the sprint:** anything not needed for *Login → map → ask/snap → story → credits decrement, surviving retries and failures* is a W4+ item or a roadmap item.
