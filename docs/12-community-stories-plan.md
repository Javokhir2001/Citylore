# Community stories and optional local encounters — implementation plan

## Status and intent

Owner-approved product direction; **planned, not implemented**. This document does not add submission APIs, permissions, moderation, messaging, payments or meetups. The existing admin-curated catalog remains the current content path. Deliver the working map/text-chat slice before opening a contribution surface, then implement this direction in a separate reviewed change set.

CityLore should let people share a personal story about a place that matters to them and could matter to others. Contributors need not be administrators or professional guides. Travelers and residents should be able to discover those places, read the stories and, only when an author chooses, explore the possibility of meeting them. Local participation is a product commitment, not a claim that a contributor community or partnership already exists.

## Vision, leadership and sustainability

Help visitors understand a city's everyday life and spirit, beyond a checklist of
famous landmarks. Residents' personal accounts can contain useful facts, customs
and practical insights; retain their sources and context instead of treating all
personal stories as either fiction or authoritative history.

The audience and ambition are worldwide. Tashkent is a bounded first pilot, not a
restriction on who the platform is for. Serving millions of users and enabling
active local contributor communities is a long-term ambition, not present traction,
a capacity benchmark or a fixed first-year promise. Language goals are Uzbek,
English, Spanish, French and German; ship each only with suitable content and
language-quality checks. Existing application language preferences are narrower
and must not be presented as proof of this planned coverage.

The founder intends to lead the product vision and continued development, remain
technically involved, recruit collaborators and make priorities understandable to
contributors. Public design decisions, contributor feedback and accountable
moderation should guide that work. This is not a claim that a formal cooperative,
community-governance body or staffed organization already exists.

Aim for an independent, financially sustainable open-source project. Retain useful
public resources and keep approved reading/contribution outside AI credit charges.
Paid AI credits should help fund not just inference but infrastructure, moderation
and maintenance work. Optional hosted services, institutional support or service
contracts are candidate revenue paths, not established customers, grants, payment
processing or creator payouts. Validate willingness to pay, maintenance staffing,
abuse costs and recurring revenue against measured operating costs. Do not promise
perfect usefulness, guaranteed self-sufficiency or indefinite unpaid maintenance.
Open-source code does not silently license contributors' stories or remove their
agreed publication/AI-use choices.

## Contribution and publication

- Let any eligible signed-in user submit a place-linked story. Open contribution does not mean automatic publication or a change to anonymous-access policy.
- Support drafts and submitted revisions. Keep unreviewed stories and edits out of public reads, map markers, search, AI context and caches. A pending edit must not silently replace an approved story.
- Distinguish `personal experience`, `oral account` and `researched history`. A valuable personal memory does not need to masquerade as a verified historical fact. Attribute the author and label factual uncertainty or disputed accounts.
- Provide source/provenance fields where appropriate. Do not invent citations or assume contributors own every attached image or account about another person.
- Establish explicit publication terms and contributor permissions. Open application code does not automatically make every personal story, photograph or AI-use permission openly licensed. Decide content licensing and any AI-context use separately and explain them before submission.
- Preserve author credit through publication and correction. Specify author editing/withdrawal, moderation appeals, takedown and retention behavior before implementing publication.

## Moderation and safety

Publish only after an authorized moderator's review. Initial moderation can remain a bounded editorial role rather than an unreviewed voting system; wider community-review roles can follow evidence of demand and capacity.

Define review criteria and a reasoned approve/reject/revision process. Address harassment, hate, scams, impersonation, unsafe invitations, plagiarism, defamation, third-party privacy, unauthorized imagery and culturally sensitive or disputed material. Provide reporting and an appeal/correction channel. A model filter alone is not a moderation process.

Public discovery must not expose private homes, sensitive sites or precise personal whereabouts simply because a contributor supplied coordinates. Establish place-location precision and consent rules, upload metadata/EXIF handling, age eligibility, abuse rate limits and moderator access controls before launch. Treat story text and uploads as untrusted input, including prompt-injection risks when assembling AI context.

## Optional author encounters — later gated slice

- Authors may opt into being open to contact; the default is off. Publishing a story is never consent to meet or expose contact details.
- Treat author availability and each proposed encounter as separate, revocable choices. Require mutual agreement; do not imply that a map marker is a booking or that an author is always available.
- Keep phone numbers, email, home addresses and live location private by default. Determine what, if anything, is shared and when; do not silently publish contact details in profiles or story metadata.
- Add blocking/reporting and clear conduct/safety guidance before enabling contact. Review age restrictions and harassment/stalking risks. Do not claim to verify identities or guarantee physical safety.
- A booking marketplace, paid tours, public attendance tracking and real-time location sharing are not included in this first plan. They need separate legal, safety and product review if ever proposed.

## Credits and public access

Retain the existing usage-credit model: metered AI actions need to cover inference and infrastructure maintenance. These are application usage credits, not a new cryptocurrency or a promise of payments/creator payouts.

Keep the existing principle that approved map/POI browsing and reading available stories do not consume AI credits. Do not charge merely for submitting a story or opting into contact without a separately reviewed product decision. Credits must not buy moderation approval, historical credibility, prominent placement or access to an author's private contact details. Published map browsing now allows anonymous read-only access under the [public discovery contract](17-public-discovery.md); contribution and personal-data boundaries remain authenticated. The public slice includes existing curated map stories only; community submissions and an approved community-story reader remain unimplemented and need the canonical upload license terms, media metadata, retention/privacy review and admin moderation product surface.

Credit accounting/refunds, provider-spend limits and a clear explanation of metered actions remain required. An open contribution model does not make AI execution free or remove the abuse budget. Real purchases, creator compensation and their legal/accounting obligations remain separate future decisions.

## Delivery sequence

1. **Working foundation:** finish the map-to-POI-to-text-question flow, source attribution/recovery and required provider-spend controls. Existing refund/finalization review stays separate.
2. **Moderated contribution pilot:** story drafts, place linkage, provenance/type labels, contributor ownership, submission/revision workflow and moderator queue. Pilot with people who actually choose to participate; no existing partners or adoption assumed.
3. **Approved discovery and corrections:** display reviewed stories on place pages/maps, carry attribution into AI answers only under the agreed permissions, support reporting/corrections/withdrawal and prevent unpublished content leakage.
4. **Optional encounters:** only after consent, privacy, age, reporting/blocking and abuse controls are designed and tested. Do not bundle this into the initial contribution release by default.

## Acceptance criteria for the later implementation review

- A regular contributor can draft and submit their own story but cannot publish it, grant moderation rights, alter another author's story or access private submissions.
- Publication, rejection and revision transitions have explicit authorization, bounded inputs and an audit trail. Repeated requests do not create duplicate publication effects.
- Unapproved submissions and pending edits never enter another user's reads, maps, search, cached pages or AI context. Approved content remains distinguishable from personal recollection and disputed information.
- Publication/AI-use permissions, author attribution and content-rights records are explicit. Corrections, withdrawals and takedowns define what happens to maps, search, caches and derived AI context; no unsupported promise of erasing information already delivered to others.
- Location/media metadata and third-party privacy checks apply before anything becomes discoverable. User content cannot override system instructions or expand tool/account permissions.
- Encounter availability is off by default and revocable; every encounter requires mutual agreement. No implicit exposure of contact details, home address or live location. Blocking and reporting are verified before contact is enabled.
- Contribution/reading does not silently invoke metered inference; AI prices, credit/refund rules and provider budget checks remain visible and enforced.
- Verify ownership, moderator boundaries, transitions, leakage, withdrawal and abuse cases with real database/API tests, followed by scoped UI/hosted checks. A documentation update is not evidence that these capabilities exist.

## Decisions still needed before implementation

Exact content license and author permissions; AI-context consent; contributor age/eligibility; moderation staffing and appeals; content retention and withdrawal semantics; safe place-location precision; contact/request mechanism and safeguards; operating budget. Do not infer these choices from the word "open" or promise them as completed features.
