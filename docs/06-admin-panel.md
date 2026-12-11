# CityLore AI — Admin Panel (Content Ops)

The admin panel is how the catalog grows — and in the commercial-potential story it *is* the product's supply side (city packages curated for airports/tourism boards, `09-roadmap.md` Phase 4). Closed, boring, fast.

## 1. Access

- Route group `(admin)/admin`, excluded from the traveler shell and sitemap.
- Entry requires `profiles.role = 'admin'` (server-checked in layout; Postgres RLS re-enforces user-token Data API operations, while the privileged S3/embedding routes re-check the admin role themselves — RLS does not cover those, `07-security.md` §1.2. The UI guard is convenience).
- Admin role granted manually (SQL migration / `service_role` update). No invite flow in MVP (we are the only admins).

## 2. Screens

### 2.1 POI list (`/admin/pois`)
Table: name, category, status (DRAFT/PUBLISHED), photo count ("remembered" count = photos with embeddings), updatedAt. Filters: status, category. Primary action: **New POI**.

### 2.2 POI editor (`/admin/pois/[id]`)
Single form. **Only the story has a draft twin** (`pois.story_draft` vs `pois.story`): autosave applies to the story draft alone, and *Publish* validates and copies draft → live. **Every other publishable field (name, location, hook, facts, sources, hero photo) is a manual, explicit save — never autosaved** — so the "published POIs never leak unfinished edits" guarantee is exactly as wide as the schema supports: half-typed stories can't leak (draft field), and other fields change only when the admin deliberately saves them to a published row. Every save carries the row `version` (optimistic concurrency) — a stale tab gets a conflict, not a silent overwrite.

1. **Identity:** name, local name, category.
2. **Location:** map-click picker (MapLibre, same component as the app) ⟷ lat/lng fields; **EXIF GPS is a suggestion, not geometry** — the first geotagged photo *offers* coordinates and the admin confirms on the map (EXIF is untrusted input; orientation handled; metadata **stripped from all traveler-facing derivatives**). Stored as a PostGIS point server-side.
3. **Content:** 1-line hook; story (markdown editor with preview + token-count hint — this text is what the AI grounds on); facts bullets; **sources** (per-claim provenance, `pois.sources`) — recorded in the catalog, not just README prose.
4. **Photos:** drag-drop multi-upload, **bounded concurrency (2) with per-photo tracked state** (`pending → ready/failed`): a retry after timeout reuses the existing row and any *persisted* embedding. Honest limit: if Titan succeeded but persisting its result failed, there is nothing durable to reuse — the retry repeats the call. This is best-effort deduplication; occasional ambiguous provider repetition is accepted and monitored, not declared impossible. Photos stay visibly pending/failed until committed. Per-photo **license field** required. Set hero photo. Guidance: "3–5 photos, different angles/light."
5. **Publish:** explicit button with validation — coordinates present and confirmed, hook + story non-empty, and a recognition-readiness check: ≥ 1 `ready` photo, **or `story_only = true`** (the schema flag, `03-data-model.md` §1 — such POIs are excluded from recognition candidate queries). Unpublish is the instant kill for bad content.

### 2.3 Quality tools (W4 if time; else Phase 1)
- **"Test recognition"** button on a POI: upload a fresh photo, see the live decision ladder (scores per candidate) — threshold tuning UI for `04-ai-pipeline.md` §3.2.
- **"Preview story"**: run the actual chat prompt for this POI, see what travelers will get before publishing.

## 3. Workflow: adding a landmark in < 5 minutes

```
Walk to landmark → photograph it 4× (phone GPS on)
→ /admin/pois/new → drop photos (EXIF *suggests* coords; confirm on the map)
→ name + hook + paste/write story → watch "✓ remembered" ×4
→ Publish → it's live on the map and recognizable
```

No training jobs, no deploys, no waiting — this demo moment (admin adds POI, user photo recognizes it seconds later) is a strong candidate for the video's "aha" segment.

## 4. Data integrity rules

- Geometry + thumbnails computed server-side from untrusted inputs (EXIF/photos), never client-supplied as truth.
- **Deletion is a two-system operation and is modeled as one:** DB row and S3 object cannot be deleted atomically, so delete = flip `status → deleting` (hides it everywhere) → **version-aware S3 erasure** (the bucket is versioned, so a plain delete only writes a marker — erasure removes the versions, `03-data-model.md` §5) → delete row; an idempotent retry/reconciliation sweep finishes interrupted deletes in either direction. A POI cascade first captures a **cleanup manifest of (key, version_id) pairs** (the cascade would otherwise drop them), and clears/reassigns the hero-photo pointer. "No orphans" is an outcome of this protocol, not of hoping two deletes both succeed.
- Deleting a POI requires draft state (unpublish first); messages referencing it keep the denormalized name snapshot.
- Story edits can't serve stale narration: audio cache identity = hash of (text, language, voice, engine) — edited story → new key; old audio garbage-collected by lifecycle rule.

## 5. Out of scope (MVP)

Roles beyond admin/user, edit history, multi-admin review queues, bulk import UI (there's a seed script), image moderation (admins are us). Each returns with multi-admin reality (`09-roadmap.md`).
