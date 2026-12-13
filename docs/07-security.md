# CityLore AI — Security Model & Threat Analysis

Principle: **small attack surface by construction, boundaries stated precisely** — managed platform (Amplify Gen 3); database-enforced authorization on user-scoped paths and explicitly validated authorization on privileged paths; no credentials in code; no client-trusted state. Expansion of the security pillar in `02-system-design.md` §7. Strongest real controls: no client AWS keys, parameterized SQL, a private bucket with server-minted keys, a tool-less model, and money functions with deterministic idempotent ledger ids.

## 1. Identity & access

### 1.1 User auth (Better Auth, managed by Gen 3)
- **Passwordless email OTP / magic link** sign-in **for real users**: no user passwords stored → no credential-stuffing or reset-flow surface on the user population. Google OAuth is a supported-provider config change (fast-follow).
- **Deliberate exception — shared demo accounts** (demo-access requirements): email+password identities whose credentials are *published on purpose*. They are a shared sandbox, not isolated accounts: visitors can see each other's demo chats/photos within a day and spend the shared balance — an owner-accepted tradeoff, disclosed in-session. Restrictions (no account deletion, no profile edits, capped allowance) are enforced in **grants/RLS policies and server handlers**, not hidden UI; and before exposure we must verify the **managed-auth surface itself** (password/email change, account deletion, recovery/linking) cannot let a visitor lock out or destroy the shared identity — hiding our own profile controls says nothing about Better Auth's endpoints. The daily reset must coordinate with in-flight operations: ledgers are append-only and late finalizations/refunds reference prior rows, so reset is a maintenance protocol (quiesce → reconcile → wipe or **rotate to a fresh demo identity**), not a casual delete. Demo uploads prefer seeded sample photos; if arbitrary upload stays enabled, the shared-visibility warning appears **at the upload control**, not only in the shell banner.
- Sessions managed by the platform; our own styled screens drive the flow (managed page `<backend>/auth/ui/` as fallback).
- Two-step verification and passkeys available later without re-architecture (platform features).

### 1.2 Authorization — two regimes, stated precisely

**User-scoped requests (user token):** grants + RLS are the enforcement. Policies per table (`03-data-model.md`): owner-scoped profiles/messages/ledger/files; `published`-only POI reads; admin-gated writes via `profiles.role='admin'`. These hold regardless of handler bugs **on this path only**.

**Privileged requests (`service_role` via SigV4): RLS is bypassed** — AWS documents this explicitly. "Scoped to the specific operation" is a coding convention, not a database-enforced property; an ownership bug in a privileged route can read another user's data. Therefore every privileged operation must itself: validate the session subject, verify resource ownership/publication/admin status, and restrict the mutation performed. Prefer user-scoped access wherever practical; **every privileged endpoint ships with cross-user negative tests** (`05-frontend.md` §8).

| Layer | Enforcement |
|---|---|
| Postgres RLS + grants | User-scoped paths (Data API, user-token RPC) |
| Route handlers | The *entire* authorization for privileged paths; session + ownership + allowed-mutation checks |
| SQL functions | `security definer` is a **privilege-escalation mechanism**, safe only with fixed `search_path`, qualified names, narrow `grant execute`, validated inputs (`03-data-model.md` §0); money functions are the only ledger write path |
| Integration IAM | Scoped session policies for first-party integrations (pinned model ARNs, one bucket). Adopting Polly (custom) requires full permissions mode + deliberate role narrowing (`02` ADR 12) |
| UI | Admin routes hidden + layout-guarded — convenience, never the boundary |

### 1.3 No embedded or long-lived secrets (stated precisely)
- Browser holds: the Better Auth session (cookie or token **per the actually-selected auth mode** — storage written down and verified on the hosted URL, W1), the publishable backend key, and a domain-restricted Amazon Location API key (tiles only, usage-capped).
- Server code embeds **no long-lived AWS keys**; at runtime it *does* hold short-lived temporary AWS credentials — `fromNodeProviderChain()` resolves the deployment's IAM role on Amplify, local profile in dev. "No keys in code" ≠ "no credentials at runtime."
- Config secrets (if any) referenced as `${env:NAME}` in `amplify.jsonc`, never committed values.
- `role` and `credit_balance` columns have no client-writable path (column grants + RLS); admin promotion happens only by migration/manual `service_role` action.

## 2. Credits are ONE cost-control layer — not the mechanism

Every traveler AI call sits behind `begin_ai_operation` — a **row-locked** transaction (row lock ≠ SERIALIZABLE isolation; the lock serializes same-wallet mutations because every money mutation uses the same locking protocol, `03-data-model.md` §2). What the wallet bounds: one account's inference spend. What it does **not** bound — and what covers each gap:

| Gap a wallet can't close | Control |
|---|---|
| Account farming (new wallet per email) + daily demo grants | Weighted provider-budget reservation at admission (`08-cost-ops.md` §3); signup/email protections; demo top-up once/day/user and counted in the global budget |
| Repeated *failed/refunded* attempts (net spend ≈ 0, provider cost real) | Rate limit counts **attempted operations** (`ai_operations` rows), not net ledger spend |
| Admin embedding calls (not wallet-metered) | Separate admin authorization + rate limit + same global allowance |
| Upload/storage abuse (free path) | Per-user upload count/byte quotas, 30-day lifecycle, size verification (§4) |
| Free map tile use | Domain-locked, usage-capped Location API key |
| Billing beyond all of the above | AWS Budgets as independent backstop — alerts, not caps (`08-cost-ops.md` §3) |

Ledger append-only; clients hold `select` only — no mint path exists. Refunds are linked and at-most-once (`REFUND#<opId>`).

## 3. Threat model (STRIDE, the real ones)

| Threat | Vector | Mitigation |
|---|---|---|
| Spoofing | Session theft via XSS / CSRF | Sanitizing markdown renderer (no raw HTML, URL scheme allow-list — React escaping alone doesn't cover markdown output or `javascript:` links); strict CSP; cookie/origin/CSRF controls **per the actually-selected auth mode** — Gen 3 defaults differ (token mode deployed cross-host vs cookie mode locally), so session storage, forwarding for RLS, refresh/logout are written down and verified **on the hosted URL**, not assumed httpOnly because auth is managed |
| Tampering | Client manipulates credits/POIs/role/price | No client write path exists (grants); prices live server-side in `action_prices`; refund amounts derive from the linked debit, never caller input; `recompute_balance` repairs drift |
| Tampering | SQL injection | Parameterized queries only; RLS as second net on user-scoped paths |
| Tampering | Forged GPS | Accepted: user only degrades their own answer; no trust decision rides on coords |
| Tampering | `files` row pointing at someone else's S3 object | Keys are server-minted and bound to the verified user at insert; every `fileId` resolve re-checks owner+purpose+status; GET-signing is independently authorized. **A metadata row is never treated as S3 authorization** (§4) |
| Repudiation | Billing disputes | Append-only ledger, operation-linked entries; structured logs |
| Info disclosure | Photos/location leak | Private bucket, presigned-only, server-minted keys; uploads lifecycle-deleted at 30 days; coordinates are transient request inputs — the schema stores none on messages; EXIF (incl. GPS) stripped from any traveler-facing derivative; no third-party analytics |
| Info disclosure | IDOR across users | RLS on user-scoped paths; explicit ownership checks + **cross-user negative tests** on every privileged endpoint |
| DoS | Scripted inference spend | Layered controls of §2 (wallet + attempted-ops rate limit + global allowance + runtime kill switch) + `maxTokens`; Budgets as delayed backstop |
| DoS | Upload flooding / decompression bombs | §4: quotas, verified sizes, bounded decoded pixels |
| Elevation | user → admin | `role` writable only via migration/manual privileged update; no API mutates it; admin routes re-check server-side |

## 4. Uploads — server-enforced constraints (client checks are UX, not security)

- **Keys:** server-minted (`uploads/<uid>/<fileId>.<ext>`), bound to the verified session user in the `files` row, presigned PUT with ≤ 5 min expiry.
- **Immutability is a mechanism, not a naming convention.** A still-valid presigned PUT can overwrite its own key (S3 replaces objects on repeat upload), so: PUTs are signed with **`If-None-Match: *`** (S3 conditional writes — a second PUT fails instead of replacing); **bucket versioning is on** and validation records the landed object's `version_id`/`etag` on the files row; **inference reads exactly that pinned version** — validated bytes cannot be swapped post-validation (`03-data-model.md` §5).
- **Size:** a client-side 8 MB check is bypassable, and a PUT presign does not reliably enforce a size range — so the server **verifies the landed object** (HEAD: actual size, content type) and validates content signature + decodes dimensions with a **bounded-pixel** limit before any inference (decompression/memory abuse guard). Unsupported/oversized → `files.status = failed`, object deleted.
- **Transport:** uploads go **direct to S3** — Gen 3 caps SSR request bodies at 6 MB, so route handlers accept identifiers and metadata only, and fetch bounded objects from S3 themselves.
- **Quotas:** per-user upload count/bytes per day; 30-day lifecycle expiry on the uploads prefix.

## 5. Data protection & privacy

- PII inventory: email (auth), photos (private S3, 30-day TTL on uploads; **EXIF may carry location** — stripped from derivatives), coordinates (transient request inputs, never stored on messages), chat history (owner-scoped). No trackers in MVP.
- **"No trackers" ≠ "no third-party processing."** The privacy note discloses: Bedrock processes messages/photos for inference, Amazon Location serves map tiles, and browser speech recognition may send audio to the browser vendor. Provider retention statements are quoted from current provider docs at write time, not generalized ("not used for training" is not "nothing retained").
- Encryption at rest: managed Postgres/S3 defaults; in transit TLS everywhere. CMKs = enterprise roadmap.
- **Delete my account** ships in MVP as a **tombstone-first, retryable workflow** — deletion must disable admission *before* anything cascades, or a mid-failure user could sign back in and `ensure_profile()` would resurrect them with a fresh grant, racing the cleanup: (1) **under the per-subject lock** (`03-data-model.md` §2.6 — the same lock every admission/bootstrap/upload transaction takes, which is what makes this a real exclusion boundary rather than a check that can be raced), write the subject to `app.deleted_subjects` with the cleanup manifest captured as **(key, version_id) pairs**; (2) admission, bootstrap, and uploads all refuse tombstoned subjects under that lock; (3) revoke/invalidate sessions — noting this does *not* cancel an already-running request, which is why step 4 exists; (4) **drain**: reconcile in-flight operations to terminal states, and wait out the presigned-PUT expiry window (≤ 5 min); (5) S3 cleanup: **version-aware deletes** from the manifest, then a **re-scan of the subject's `uploads/` prefix** to catch anything that landed after the manifest snapshot (a versioned bucket turns plain deletes into delete markers — erasure means removing the versions, `03` §5); (6) delete the Better Auth user (not automatic from the profile); (7) cascade the profile row. Each step idempotent and resumable; deletion is "complete" only after the re-scan finds the prefix empty. Honest caveat in the note: export snapshots, noncurrent-version lifecycle windows, and backups mean deletion from those follows retention, not the button press.
- Narration audio is private (presigned GET per request) — a hash-named key is not an authorization model, so no shared public CDN path for chat-derived audio.
- Logs: structured JSON, **no message bodies or photo bytes** — ids and metrics only.

## 6. LLM-specific risks

| Risk | Mitigation |
|---|---|
| Prompt injection via chat | Narrow system prompt + brief refusals; **blast radius is the real control**: the model has no tools and sees only published POI content + the user's own messages. Worst case = a weird story |
| Prompt injection via admin content (poisoned story) | Admins are us (trusted) in MVP; content injected as delimited data blocks, not instructions; multi-admin future → review queue |
| Hallucinated facts | Grounding hierarchy + "never invent" rules (`04-ai-pipeline.md` §5); probable/unknown recognition states admit uncertainty; structured verifier decision controls displayed identity |
| Harmful content | Claude built-in safety + narrow domain; Bedrock Guardrails when UGC surface grows |
| Photo of a person | Prompt rule: never identify people; places only |

## 7. Platform hygiene

- Hosting custom headers: CSP (self + backend URL + Location + S3 media — must accommodate MapLibre's workers/blob needs without degrading into a wildcard), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (camera/geolocation self-only). **Headers are tested on the deployed URL** (map renders, auth flows, no CSP console errors), not just listed; map-provider attribution is preserved.
- Dependencies: lockfile, `npm audit` in CI, Dependabot.
- No long-lived AWS keys: local = SSO profile (`aws login`); deploys = Amplify's pipeline role; Pulumi runs locally under the same SSO.
- Branch protection on `main` (deploys = judged URL) once code lands.
- Database backups: **Basic plan has no point-in-time restore** — recovery rests on weekly catalog exports + reference-photo backups (`08-cost-ops.md` §5). Private data dumps stay out of the public repo; only licensed seed/catalog material is committed.