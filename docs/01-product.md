# CityLore AI — Product Definition

## 1. One-liner

**CityLore helps visitors experience a city's spirit through residents' stories, local knowledge and AI-assisted exploration beyond the usual tourist landmarks.** This is the product direction; the implemented scope remains documented in the root README.

## 2. Problem

- Group tours are scheduled, slow, expensive, and social when you don't want them to be.
- Solo travelers and layover tourists (3 hours between flights) have dead time they'd love to spend meaningfully but can't commit to a tour's schedule.
- Googling "what is this building" mid-walk is slow, fragmented, and gives Wikipedia prose, not stories.
- A landmark checklist does not necessarily help a visitor understand everyday life, local customs or why a place matters to residents. Personal stories can add factual context and practical knowledge as well as individual memories; moderation, attribution and corrections remain necessary.

## 3. Target users

| Persona | Situation | What they need |
|---|---|---|
| **Layover Lena** | 3–6 hours between flights in a city she's never seen | A pre-filtered map of what's worth seeing **once she's in the center**, and instant context on what she's looking at. *Honest scope note: MVP does not plan the layover itself (transit times, opening hours, return buffers) — it makes the time in the city richer. The layover-itinerary planner is the roadmap's agentic feature, and marketing copy must not promise it early* |
| **Solo Sam** | Traveling alone, hates group tours | Self-paced exploration with depth on demand |
| **Curious local** | Lives in the city, never knew the stories | Rediscovery of their own streets |

Primary launch city: **Tashkent** (TV Tower, Khast-Imam complex, Chorsu Bazaar, Amir Timur Square, metro-station mosaics — visually distinctive, underserved by tour content, and we can curate it with first-hand quality).

The intended audience is worldwide, including independent travelers, curious
residents and people contributing local knowledge. Tashkent is the first pilot,
not a permanent limit. Millions of users and an active international contributor
community are long-term ambitions, not current traction or a committed first-year
scale target. Sustainability means funding moderation, maintainers and infrastructure
as well as AI calls; proposed credits/hosted services must be validated against real
costs and willingness to pay, without selling publication approval or contributor
control. See `12-community-stories-plan.md` for the vision and operating-model boundaries.

## 3.1 Planned community direction

The platform should eventually accept stories from any eligible signed-in
contributor, not only catalog admins. People can share why a place matters to them;
moderators review submissions and revisions before publication. Clearly distinguish
personal memories/oral accounts from researched history, preserve author attribution
and agree on publication/AI-use permissions. Travelers and residents can discover
approved stories; an author can later opt into a potential in-person encounter only
with separate mutual consent and safety controls. Contact details and precise
personal whereabouts are not public by default.

This is a planned follow-up to the working map/text-chat path, **not a change to
current grants, roles or shipped functionality**. Usage credits remain for metered
AI and maintenance costs; approved browsing/reading remains free of AI credits.
See [the implementation plan](12-community-stories-plan.md) for moderation, rights,
privacy and staged acceptance gates. Anonymous access, unrestricted messaging,
creator payouts and booking/payment workflows are not implied by this direction.

## 4. MVP scope

**The golden path:** Login → see curated POIs on the map → either ask a question in chat or snap a photo → get a story (text, optionally spoken) → watch credits decrement → hit the limit → see the top-up screen (demo: button grants demo credits).

### 4.0 Two public surfaces (no auth)

- **Landing page** (root): public SSR introduction with an original decorative walking-guide illustration. The silent looping MP4 has a static poster and a keyboard-accessible pause/play control; reduced motion starts static until explicit play. The illustration does not demonstrate live recognition, narration or AI output and makes no backend/inference request. A recorded product demo remains future scope.
- **`/demo` guided tour:** the real UI, read-only — seeded map + a scripted golden-path walkthrough with recorded recognition/story examples, labeled as such. Doubles as the marketing page after the competition.

Both serve evaluators and visitors (demo-access requirements) with **no metered inference per view** — demo media ships as static assets; map tiles on the demo page use a static snapshot image (not live tiles) so even tile usage stays flat.

### 4.1 Three pages + one closed panel (login required)

1. **Map / Navigator** (`/map`, default after login)
   - Full-screen map (Amazon Location Service + MapLibre), user's live position, POI markers.
   - Tap a marker → bottom sheet: photo, 1-line hook, distance, two actions: *Tell me the story* (deep-links to chat with context) and *Point me there* — labeled in-app as **"direction & approximate distance"**, never "navigation": it's a straight-line bearing (turn-by-turn is roadmap, and pretending otherwise strands people behind a fence).
   - "Near me" ribbon: horizontally scrollable cards of the closest POIs.

2. **Chat / Guide** (`/chat`)
   - Text input, camera/photo upload button, mic button.
   - Streaming responses from Bedrock (Claude), rendered as story cards.
   - Photo message → recognition pipeline (`04-ai-pipeline.md`) → "📍 This is the Tashkent TV Tower" header + story.
   - Voice in: browser SpeechRecognition (free). Voice out: play-button on any story — **browser TTS in MVP**; Polly narration is the conditional upgrade (`02` ADR 12), with cached Polly audio free to replay (stretch: auto-play "walking mode").
   - Every AI action shows its credit price before/after; running balance visible in the header.

3. **Profile** (`/profile`)
   - Credit balance + transaction history (ledger, not just a number — this is the commercial-potential exhibit).
   - "Get demo credits" button (demo stand-in for purchase; Stripe is roadmap).
   - Language preference, sign-out, delete account. Current profile preferences are `en`/`ru`/`uz`; planned language goals are Uzbek, English, Spanish, French and German. New languages require actual UI/content support and quality evaluation; generation support alone does not prove readiness or negligible cost.

4. **Admin panel** (`/admin`, admin role only, hidden from nav)
   - POI CRUD: name, coordinates (map-click or EXIF from photo), category, story content (the curated lore), photos.
   - Photo upload triggers the embedding ingestion pipeline ("remember this" — see `04-ai-pipeline.md` §3).
   - POI list with publish/unpublish toggle.

### 4.2 Credit system (core mechanic, not an afterthought)

| Action | Credits |
|---|---|
| Sign-up grant | 20 |
| Chat message (text) | 1 |
| Photo recognition | 2 |
| Narration — browser TTS (MVP), or any **cached** Polly audio | 0 (cache is checked **before** charging) |
| Narration — Polly synthesis (cache miss, if Polly is adopted) | 1 |
| Map browsing, POI sheets, profile | 0 (free — hooks before the paywall) |

Prices live server-side (`action_prices` table); the client never supplies a price.

- Balance hits 0 → **metered** actions return a friendly paywall card; everything free keeps working (map, POI sheets, browser TTS, replaying already-cached narration) — eligibility is per action, never a blanket lockout.
- Enforcement is **server-side** (a single Postgres transaction decrements the balance before any Bedrock call) — the client only displays. See `03-data-model.md` §2 and `07-security.md`.
- Why credits and not a subscription: matches tourist usage (bursty, one city, one weekend), puts a fixed price on each metered action (actual costs are layered and not 1:1 per token — `08-cost-ops.md` is the real model), and demos the business model inside the 3-minute video.

### 4.3 Explicitly OUT of MVP (YAGNI ledger)

Logged so we don't re-litigate mid-sprint. Each has a home in `09-roadmap.md`.

- Native mobile apps (React Native/Capacitor later; PWA now)
- Turn-by-turn routing, offline maps, layover itinerary planning (the agentic feature)
- Real payments (Stripe)
- **Anonymous writes or private-data access** remain out of scope. Public read-only published map browsing is implemented; chat requires sign-in. See [the public discovery contract](17-public-discovery.md).
- Community story submissions and associated place proposals: outside the current MVP, but now an explicit moderated follow-up in §3.1 and `12-community-stories-plan.md`. General social-network features and unrestricted messaging remain out of scope.
- Multi-city management UI (data model supports `cityId` from day one; UI doesn't)
- Push notifications / geofenced "you're near a story" alerts (killer feature — but native-adjacent; roadmap)
- AR overlays
- Any separate vector service or ANN index (exact pgvector scan until *measured* latency/recall demands otherwise)
- Go services; Pulumi beyond its declared ops scope (`08-cost-ops.md` §4)

**Priority order inside MVP when time runs short** (review-driven, explicit): correctness of money + authorization → recognition quality + honest uncertainty → golden-path reliability under failure → admin essentials → presentation polish → voice → animations/PWA extras → third language. Account deletion is privacy-required and stays; cosmetics go first.

## 5. UX principles

1. **Mobile-app feel, web reach.** Bottom tab bar, bottom sheets, thumb-zone actions, spring transitions, safe-area insets, installable PWA. On desktop the same layout centers into a phone-proportioned column with the map allowed to breathe full-bleed — intentional, not stretched mobile.
2. **Never block the wanderer.** Map and POI browsing work with zero credits and degraded GPS. AI is the premium layer, not the floor.
3. **Every wait is narrated.** Streaming tokens, skeleton cards, upload progress. Nothing spins silently (Bedrock p95 latency is the UX risk; streaming hides it).
4. **Errors are part of the script.** Denied location → "drop a pin where you are." Unrecognized photo → "I'm not sure, but here's what's near you." No credits → warm upsell, not a wall of red.

## 6. Success criteria

**Demo acceptance:** all documented release checks pass; golden path survives a cold run on a judge's laptop and a mid-range Android phone; the cost write-up shows a monthly bill a judge would call "impressively small."

**Startup (what credits do and don't prove):** the wallet demonstrates *packaging*, not willingness to pay — a demo top-up is not revenue, and 10 credits spent can mean delight or repeated failure. Primary evidence we collect instead: travelers complete the discovery flow unassisted; identifications are *successful* (confirmed, not corrected); facts are rated useful; explicit "would you pay?" feedback. Admin-side: a new POI with photos live in under 5 minutes, repeatedly.