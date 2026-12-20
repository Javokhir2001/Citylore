# Public discovery and sign-in intent

## Experience and boundaries

Visitors can open the real published map, change cities, select markers and read
full curated stories without an account or credits. Chat is the sign-in boundary.
Signed-out `/chat` shows a clearly labeled static sample, with an attributed
excerpt from the already-published Amir Temur Square catalog story and its
[official tourism source](https://uzbekistan.travel/en/o/sqvare-of-amir-temur/).
It is not a live answer, never creates an anonymous conversation and has no
message composer or invented balance. The sample is explicitly independent of
any selected place; a selected POI remains in the sign-in return intent.

The login return target is validated twice (server route and client form).
`safeReturnPath` accepts only canonical `/map`, `/chat`, `/chat?new=1`, or a single
canonical UUID `poi`/`conversation` parameter on `/chat`. External URLs, protocol
relative URLs, arbitrary same-origin paths, controls, fragments, extra and
duplicate query parameters are rejected to `/map`. Invalid supplied identifiers
are never repaired. Cancellation/failure stays on sign-in with the intent in the
URL; a useful public-map exit remains available. Restoring the route does not
bypass chat ownership, publication or provider gates.

## Actual SQL / API contract

The additive `20261220170000_public_discovery.sql` migration changes no historical
migration bytes. RLS stays enabled. Public policies apply only to `anon`, selecting
active cities and published POIs belonging to active cities. They add no private
policies or writes and no `SECURITY DEFINER` function/view/proxy.

| Surface | Anonymous contract |
|---|---|
| `cities` | SELECT columns `id,name,center,default_zoom,status`, active rows only |
| `pois` | SELECT columns `id,city_id,name,name_local,category,hook,location,story,sources,status`, published + active-city rows only |
| `map_cities()` | Invoker-only explicit projection; at most 20 active cities |
| `map_pois(text)` | Invoker-only explicit marker projection; at most 100 published POIs in one active city |
| `map_poi_detail(uuid)` | Invoker-only marker fields plus story/sources; at most one eligible POI |
| Draft fields, facts, operational metadata, photo/reference embeddings | No anonymous column/table grants |
| Profiles, balances, ledger, conversations, messages, private app tables | No anonymous access |
| All writes, bootstrap, inference, credit/budget mutations, nearby RPC | No anonymous grants |

Invoker SQL requires access to the listed predicate/geometry columns as well as
returned fields; direct Data API access to these allowlisted columns is intentional.
Only RPC outputs are cardinality-bounded by this change. Direct table requests
remain subject to the hosted Data API's own query limits; this is not an
anti-scraping system or a new global request rate limiter. Before activation,
verify hosted anonymous grants/RLS, gateway query bounds and public-read abuse/cost
limits. Source URLs are displayed links, not server-side fetch targets.

The BFF constructs a fresh publishable-key client with an empty in-memory token
session. It does not validate/forward a browser session, send a user JWT, use AWS
credentials, assume `service_role`, or proxy privileged reads. `/api/map` and
`/api/map/place` are GET-only, input-validated and response-projected. They retain
private/no-store caching and write no cookies. `/api/session`, `/api/catalog`
(the legacy personal catalog endpoint), conversations/history, operation status,
account bootstrap and chat remain authentication-gated. Identity changes recreate
the map store; obsolete requests are aborted. Existing keyed private chat/account
state and cookie-write-free background reads are unchanged.

## Starter allowance: reuse, do not issue again

The existing `ensure_profile()` in `20261214065813_profile_bootstrap.sql` is the
only signup-grant implementation. It derives the subject from `auth.uid()`, reads
email from the trusted managed user record, takes the subject transaction lock,
checks deletion tombstones and inserts deterministic `SIGNUP#<subject>` with
`delta=20, reason=signup_grant`. The balance increases only if that ledger insert
succeeds. Repeated/concurrent initialization does not duplicate the grant or reset
an already-spent balance. Owner-only profile/ledger RLS is unchanged. Guests cannot
execute bootstrap and receive neither accounts nor credits from browsing.

The supported account path is managed email OTP with password sign-in disabled;
new verified accounts receive the grant during account setup, without checkout or
a card. SQL itself trusts the authenticated identity and managed email record,
not a separate email-verification column; hosted acceptance must verify that the
OTP-only configuration and token issuance enforce this eligibility. Local synthetic
managed-auth tests do not establish hosted verification. The allowance is per
account, not proven one-per-human abuse prevention; deletion tombstones block
resurrection while retained. No new signup-grant code was added here.

Map reading is free. Twenty credits are finite starter usage, not an unlimited
free service. Live AI stays disabled and the guest/sign-in copy says so; registration
does not enable inference. When live usage is separately approved, update the
availability copy along with that release. No payments, auto-renewal, discount
percentage, expiry, price anchor or purchase eligibility have been implemented.
Optional paid continuation and a first-purchase offer require a separate approved
pricing/payment contract. There is no checkout or silent future charge here.

## Verification and research

Local gates cover restricted-role real PostgreSQL reads/denials, the canonical
migration chain and fresh-connection committed smoke, bootstrap repeat/concurrency
and spent-wallet preservation, public SDK credentials, safe return targets,
static sample rendering and private API regressions. Browser acceptance must use
intercepted synthetic tiles before navigation: no automated live OSM requests.
Check guest map/popup/Read more, selected-place sign-in restoration, bare sample
chat with no POST/provider calls, private pages, identity changes, keyboard focus,
contrast and 320/390/699/701/1440px plus short-phone layouts. Hosted Data API/auth,
real-provider delivery and live inference remain separate activation gates.

Design rationale, not measured conversion evidence:
- [NN/g: Login Walls](https://www.nngroup.com/articles/login-walls/): useful real content before registration; legitimate private-data exceptions remain.
- [Baymard: Cart abandonment](https://baymard.com/blog/cart-abandonment-rate): forced account creation is reported checkout friction, not a numerical lift prediction for this app.
- [FTC: Dark patterns](https://www.ftc.gov/news-events/news/press-releases/2022/09/ftc-report-shows-rise-sophisticated-dark-patterns-designed-trick-trap-consumers): avoid fake urgency, hidden fees and misleading offers.

No analytics, trackers, marketing email or third-party conversion tooling were added.
