# CityLore AI — Frontend Architecture

Next.js (App Router) + Tailwind CSS, deployed on Amplify Hosting (SSR compute + CDN). Feels like a native app on a phone; looks intentional on a judge's laptop.

## 1. Stack

| Concern | Choice | Why |
|---|---|---|
| Framework | **Next.js — a pinned, Gen 3-supported stable version** (support page lists 15.5.15 minimum and recommends 16.2+; pin the exact version at scaffold time against the then-current page, lock dependencies) | "15+" is not a version choice; old Amplify Hosting limitations must not be assumed either way |
| Styling | **Tailwind CSS v4** + small design-token layer (CSS vars) | Required stack; tokens keep it themeable |
| Components | Headless (Radix primitives where needed) + own styled components | No heavy UI kit — app-like feel needs custom bottom sheets/tabs anyway |
| Map | **MapLibre GL JS** + Amazon Location tiles (`react-map-gl` wrapper) | §02 ADR 11 |
| Auth | **Better Auth client** (Gen 3 managed auth): email-OTP flow in our own styled screens; managed page at `<backend>/auth/ui/` as fallback | **Session modes differ by environment** (Gen 3 docs: token mode for deployed cross-host apps, cookie mode locally) — so the chosen flow's storage, server-side validation, token forwarding for RLS, refresh/logout, and CSRF/origin controls are written down and **verified on the hosted URL in W1**, not assumed from local behavior (`07-security.md` §3) |
| Data | **Gen 3 backend client** (`@aws-amplifygen3/backend-client-js`, PostgREST-style) for RLS-scoped reads; our `/api/*` routes for AI/credits/uploads | Types generated from SQL schema (introspection) kept in `lib/db-types.ts` |
| Server/client state | TanStack Query over both; no Redux/Zustand until proven needed (YAGNI) | Caching, retries, optimistic updates solved |
| PWA | **Manifest only for MVP** (installability). A service worker is a W5-if-time extra, and only with an explicit cache policy that **excludes auth, private API responses, chats, photos, and signed URLs**; user-scoped query state cleared on logout/account switch | Caching bugs leak private data; installability alone covers the demo moment |

## 2. Routes

```
src/app/
  (public)/                # NO auth, server-rendered & crawlable (AI-scorer tier 0/1)
    page.tsx               # landing: static HTML text content, screenshots, video embed
    demo/                  # read-only guided tour, recorded examples, zero backend calls
  (auth)/login/            # Better Auth email-OTP screens, redirects if session
  (app)/                   # authenticated shell: bottom tab bar + credit badge
    map/        → default
    chat/                  # ?poi=<id> deep-link preloads grounded context
    profile/
  (admin)/admin/           # layout guards on profiles.role === 'admin'
    pois/  pois/[id]/  pois/new/
  api/                     # chat, identify, narrate, uploads, admin/* route handlers
                           # (all server logic lives here — no other server entry points)
```

Route groups give the admin panel a separate layout (desktop-first, data-dense) without leaking it into the traveler shell. Admin guard: server-side `profiles.role === 'admin'` check in the layout; RLS re-enforces the **user-token Data API queries**, while the privileged admin routes (S3, embeddings) bypass RLS and therefore re-check the role themselves (`07-security.md` §1.2) — the layout check is convenience, each privileged route is its own enforcement point.

## 3. App shell & navigation

- **Bottom tab bar** (Map · Chat · Profile), 64 px + `env(safe-area-inset-bottom)`, active morphing icon, badge on Chat while streaming.
- **Credit pill** top-right on every page: balance, animated decrement on spend, taps to profile ledger. Turns amber ≤ 5, red at 0.
- **Desktop (≥ lg):** map page goes full-bleed with floating panels; chat/profile center into a `max-w-md` column with ambient gradient background — reads as deliberate design, not stretched mobile. Tab bar becomes a left rail.
- Transitions: start from proven accessible primitives; View Transitions API and drag-to-dismiss gestures are **polish-phase items** (priority order in `01-product.md` §4.3) layered over instant navigation that already works without them. 60 fps rule: animate transform/opacity only.

## 4. Key feature components

### Map (`features/map/`)
`MapView` (MapLibre canvas, POI markers from category-colored sprites, user-position puck with accuracy ring) · `PoiBottomSheet` (photo, hook, distance, [Tell me the story] [Point me there — direction & approximate distance]) · `NearMeRibbon` (closest-POI cards) · `LocationGate` (permission prompt UX: explain → request; denied → "drop a pin" mode — the demo also works indoors at a judging desk via pin mode).

### Chat (`features/chat/`)
`MessageList` (virtualized later; plain flex now — YAGNI) · `StoryCard` (assistant md render, 📍 POI chip, ▶ narration button with per-message audio player) · `Composer` (text, camera/upload, mic via SpeechRecognition hook; **per-action eligibility, not a blanket zero-credit lockout** — free actions like browser TTS, cached narration playback, and map use stay enabled at 0 balance; only metered actions gray out) · `PhotoMessage` (upload progress → recognition states: scanning shimmer → confident/probable/unknown per `04-ai-pipeline.md` §3.2, correction chips) · `PaywallCard` (0 credits → warm upsell + deep-link to profile).

### Profile (`features/credits/`)
`BalanceHero` (big number + spark animation on change) · `LedgerList` (reason icons, +/- colors) · `DemoTopupButton` (once/day, disabled state explains why) · language selector, sign-out, delete account.

### Admin (`features/admin/`)
POI table (status filter) · POI form (map-click coordinate picker, EXIF auto-fill from first photo, md editor for story, facts list) · photo manager (upload → ingestion status per photo: *embedding… ✓ remembered*) · publish toggle.

## 5. Data-flow conventions

- All reads/writes through typed hooks in `lib/hooks/` (`useNearbyPois`, `useCredits`, `useConversation`, `useIdentifyPhoto`) — components never import the backend client or call `/api/*` directly (single seam for the future native app to reuse patterns).
- **Credits are server-truth:** UI updates the balance from each response's returned value, never predicts; `INSUFFICIENT_CREDITS` (HTTP 402) → `PaywallCard` (no generic error toast for a business state).
- Streaming: `useConversation` consumes the `/api/chat` typed event stream (fetch + ReadableStream); on stream failure it recovers via **operation state** (`GET /api/operations/{key}`, `03-data-model.md` §2.4) — rendering succeeded/failed/refunded/pending each explicitly. A final message is never assumed to exist; partial streamed text is marked interrupted until the state resolves.
- Geolocation: `useGeo` wraps `watchPosition` with throttle + accuracy filter; coords are **transient request inputs** on chat/identify calls — never persisted anywhere (privacy, `07-security.md` §5).

## 6. Error/empty/loading states (judged under "craft")

Every async surface ships all three states, designed once, reused:

| State | Treatment |
|---|---|
| Loading | Skeletons shaped like real content (map: ghost markers; chat: shimmer story card) |
| Empty | Illustrated + actionable ("No places here yet — try the city center" + fly-to button) |
| Error | Human sentence + one retry action; errors are typed (`INSUFFICIENT_CREDITS`, `AI_UNAVAILABLE`, `LOCATION_DENIED`, `UPLOAD_TOO_LARGE`…) and mapped to copy in one file (`lib/errors.ts`) |
| Offline | Banner + disabled composer; map tiles may serve from cache |

## 7. Performance & a11y budgets

- Lighthouse (mobile): Perf ≥ 85 on chat/profile; the map page gets its **own realistic budget** (time-to-interactive-map, marker render count, memory on a mid-range Android) rather than a blanket exemption. A11y ≥ 95, installable.
- MapLibre lazy-loaded on the map route only (`next/dynamic`); route-level code splitting keeps chat/profile < 200 KB JS gz.
- Images via `next/image` (POI photos through S3 presigned/CDN), explicit dimensions, blur placeholders.
- A11y: all tap targets ≥ 44 px, focus-visible everywhere; streaming announces **coherent chunks (sentence/paragraph) and completion** via `aria-live="polite"` — never per-token, which makes screen readers unusable; map markers keyboard-reachable through the NearMe ribbon (the accessible path to the same data); respects `prefers-reduced-motion`.
- i18n: UI strings in a flat `locales/{en,ru,uz}.ts` map from day one (3 pages — cheap now, painful later); AI replies handle language via prompt.

## 8. Testing

- **Unit (vitest):** `server/core` (credits math, decision-ladder thresholds, prompt assembly, context truncation) + SQL function tests against local Postgres — the logic that must not break.
- **Component (vitest + testing-library):** Composer states, PaywallCard trigger, ledger rendering.
- **E2E (Playwright):** two suites, deliberately separate —
  - **Deterministic suite** (mocked providers, local backend): the golden path **plus the negative tests that define done**:
    - *Authorization:* user A cannot read/reach B's conversation, messages, uploaded photo, audio, or ledger — exercised against every privileged endpoint.
    - *Money:* parallel spends can't overdraw; **two simultaneous requests with the same fresh key → one charge, and the loser receives the replay response, not an error**; a failed/aborted stream refunds exactly once; reconnect resumes operation state, never re-fires inference; **finalize racing the reconciliation sweep → exactly one wins** (a late result against a refunded op is discarded).
    - *Lifecycle:* account deletion racing `ensure_profile`/new uploads → tombstone wins, no resurrection grant; demo-account isolation rules hold (no deletion/profile edits, daily reset restores seeded state); a second PUT to a validated upload key is rejected (conditional write) and inference reads the pinned object version.
    - *Degradation:* denied GPS → pin mode; unknown photo → honest unknown; verifier disagreement → downgraded header; zero balance → paywall; upload retry after timeout.
  - **Hosted smoke suite** (small, real providers, tight budget): deployed OTP/session flow on the live URL, one real streamed chat, one real identify, backend-restart recovery. Runs pre-freeze and weekly — a fully-mocked suite proves nothing about deployed integration, and a fully-live suite is too slow/flaky to gate every push.
