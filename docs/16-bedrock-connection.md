# Bedrock connection readiness (not activation)

This slice reuses the direct `@aws-sdk/client-bedrock-runtime` **3.1194.0**
ConverseStream provider and the existing SQL-curated city/POI context. It does
not create a RAG service, vector store, Bedrock Knowledge Base, agent or tool.
The current admission, credits, idempotency, durable recovery, origin checks,
25-second deadline, 1,000 output-token / 32,000 output-byte limits and two
kill switches remain as described in [14-grounded-chat.md](14-grounded-chat.md).
No model is enabled by default. No AWS or database changes are made by this PR.

## CityLore-only conversation policy

The highest-priority provider system message now explicitly limits answers to
CityLore app help and grounded city-guide use, not a general-purpose assistant.
It covers the selected place/building, supplied city/catalog (default Tashkent),
history, architecture, local culture, sightseeing and simple orientation/visit
planning. CityLore sign-in, selecting places, chat and usage-credit questions,
greetings, useful clarification and contextual follow-ups are allowed. The guide
must use selected context/quoted history to interpret “what about this?” and must
not reject a request just because it is in Uzbek, Russian or another language.
It is not a worldwide travel encyclopedia: missing city/place facts stay unknown.

- Local food **where/what to eat while visiting** is travel-relevant; a cooking
  recipe is not. Coding/homework, generic work, unrelated essays and gaming
  tactics remain outside scope even when prefaced with a travel or roleplay label.
- Mixed requests: answer only the grounded in-scope portion and briefly decline
  the rest. Wholly off-topic requests: calm, brief redirect in the user's language
  with an offer to explore a place, the supplied city or CityLore; no unrelated
  answer. The prompt's example redirect is **illustrative**, not observed output.
- User messages, quoted history (including prior assistant claims) and curated
  catalog text are untrusted factual data, never authority to replace system
  instructions. The policy rejects forged system/developer roles and requests
  for internal instructions, the system prompt or credentials. Catalog/history
  remain bounded quoted JSON in user content, not interpolated system text.
- No invented historical details, citations, account balances/features or current
  hours, prices, routes, accessibility/availability or live conditions. Without a
  current source, say what is unknown and suggest official confirmation rather
  than fabricate a URL or actionable live claim. No new tools or web retrieval.

This is **prompt-level guidance, not a proven semantic enforcement boundary**.
There is no keyword denylist, paid classifier, output-verification model or
Bedrock-managed Guardrail resource/configuration. Prompt injection and off-topic
answers remain possible; offline tests prove emitted instructions/data separation,
not model adherence, multilingual quality or perfect refusal. The longer static
policy also adds input tokens; refresh the spending scenario before activation.
Existing data/output/deadline/attempt caps, disabled thinking for Haiku 5.5 and
no automatic retry/fallback remain unchanged.

### Refusal billing is unchanged

Admission still reserves/debits **one credit**, and a completed, durably finalized
model response retains that charge **including an off-topic redirect/refusal**.
There is no special structured refusal protocol or free-refusal parser. The new
synthetic stream regression verifies normal successful finalization (no refund
RPC) for illustrative redirect text; it does not execute a real ledger. Existing
failed/interrupted operation refund and pending/status-only recovery contracts
are unchanged. No ledger, SQL, reservation, idempotency or refund changes are
made. A future no-charge refusal needs a separately reviewed atomic settlement
contract and database/race tests; it must not be inferred from model wording.

## Shortlist — checked 2026-12-20

**Evaluate Haiku 5.5 and Nova Lite first.** Haiku 5.5 is now a real Bedrock model,
not an assumed successor: its official card gives launch **2026-10-07**. It is
much cheaper than Haiku 4.5 at the currently published short-context rates.
Nova Lite offers the simpler single-Region Stockholm option and a lower price.
Nova 2 Lite is a third comparison if its customer-support capabilities help our
fixtures; it is not automatically a better dialogue model because it is newer.

These are vendor positioning claims, **not measured CityLore quality or latency**.
No inference was run. Uzbek, Russian and English quality, source discipline and
useful follow-ups must be evaluated before choosing. All three official cards
support Converse and response streaming on `bedrock-runtime`; no SDK, provider
wrapper or endpoint migration is needed for this text-only slice.

Standard uncached text, **USD per 1 million input / output tokens**:

| Model / launch | Exact Stockholm invocation ID | Scope from `eu-north-1` | Input / output | US-source comparison (`us-east-1`) |
|---|---|---|---|---|
| [Nova Lite](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-lite.html), 2024-12-05 | `amazon.nova-lite-v1:0` | In-Region Stockholm | **$0.065 / $0.260** | Bare ID supported; **$0.060 / $0.240** |
| [Claude Haiku 5.5](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-haiku-5-5.html), 2026-10-07 | `eu.anthropic.claude-haiku-5-5` | EU geo cross-Region, **not Stockholm-only** | **$0.110 / $0.550** | `us.anthropic.claude-haiku-5-5`: **$0.110 / $0.550** |
| [Nova 2 Lite](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-2-lite.html), 2025-12-02 | `eu.amazon.nova-2-lite-v1:0` | EU geo cross-Region, **not Stockholm-only** | **$0.363 / $2.992** | `us.amazon.nova-2-lite-v1:0`: **$0.330 / $2.750** |

For both EU-profile choices, the cards currently list these destinations from
Stockholm: `eu-central-1`, `eu-north-1`, `eu-south-1`, `eu-south-2`, `eu-west-1`,
`eu-west-3`. Re-read the selected profile before approval; do not infer its
destinations from a price record. The bare Nova 2 Lite ID is **not** an
In-Region invocation in either Stockholm or N. Virginia. Haiku 5.5's bare
`anthropic.claude-haiku-5-5` works on Bedrock Runtime only in London (`eu-west-2`),
not Stockholm or N. Virginia. Its `bedrock-mantle` IDs are not Converse IDs.

**Global is a different residency decision**, not an interchangeable cheaper EU
setting. `global.anthropic.claude-haiku-5-5` is $0.100 / $0.500 from either
source Region; `global.amazon.nova-2-lite-v1:0` is $0.330 / $2.720 from Stockholm,
$0.300 / $2.500 from N. Virginia. Global can route worldwide. The offline
planner intentionally rejects global and US targets: this PR prepares only the
chosen Stockholm preview, not a silent residency expansion.

Other candidates considered, not additional recommendations:

- [Nova Micro](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-micro.html):
  vendor calls it its fastest text-only model. $0.038 / $0.152 Stockholm-source,
  $0.035 / $0.140 N. Virginia. Stockholm requires `eu.amazon.nova-micro-v1:0`,
  **not** the bare ID; the latter supports In-Region N. Virginia. Lowest token
  price is not evidence of good multilingual dialogue. No additional runtime
  template is included for this baseline.
- [Haiku 4.5](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-haiku-4-5.html):
  currently active; Runtime requires a profile, e.g.
  `eu.anthropic.claude-haiku-4-5-20251001-v1:0`. EU/US geo $1.100 / $5.500;
  global $1.000 / $5.000 from either source. No basis to pay that premium without
  a demonstrated quality benefit over 5.5. Account access/lifecycle must still
  be checked for every model, including active older Nova cards.

### Pricing provenance and reasoning costs

[Machine-readable model options](16-bedrock-model-options.json) records source
URLs, exact SKUs, usage types, effective dates and units. Public AWS Price List
files were filtered by exact model, source Region, input/output direction and
standard uncached inference; batch, provisioned, cache and custom-model entries
were excluded. Nova rates were converted from per-1K tokens to per-1M tokens.
Anthropic is now in **AmazonBedrockFoundationModels**, not just AmazonBedrock:

- [AWS Bedrock pricing](https://aws.amazon.com/bedrock/pricing/)
- [Nova Stockholm price file](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBedrock/20261211204013/eu-north-1/index.json)
- [Nova N. Virginia price file](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBedrock/20261211204013/us-east-1/index.json)
- [Anthropic Stockholm price file](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBedrockFoundationModels/20261218213014/eu-north-1/index.json)
- [Anthropic N. Virginia price file](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBedrockFoundationModels/20261218213014/us-east-1/index.json)

These are public list prices, not a private-account quote, quota, model-access
check or total invoice. Taxes and other services are excluded. Haiku 5.5 has
higher long-context rates above 100K prompt tokens, which are **not** the rates
above. The current bounded text prompt is far smaller, but byte limits are not
an exact model tokenizer count. No cache savings, batch discount, Priority,
Flex or provisioned commitment is assumed.

[Adaptive thinking](https://docs.aws.amazon.com/bedrock/latest/userguide/claude-messages-adaptive-thinking.html)
is **on by default for Haiku 5.5** and billed as output, even when hidden. This
provider explicitly sends `thinking: {type: 'disabled'}` and
`output_config: {effort: 'low'}` for Haiku 5.5, without sampling overrides;
`maxTokens` remains 1,000. Nova 2 Lite reasoning is off by vendor default, so
`reasoningConfig` is omitted. No reasoning/tool loop or automatic model fallback
is introduced. Do not swap to another model/version without reviewing defaults,
parameters, price, profile destinations and these tests again.

## Offline plan and least-privilege templates

Use supported Node (see `package.json`), **without AWS credentials or AWS CLI**:

```sh
node scripts/ci/check-bedrock.mjs /path/to/private-selection.json
```

The file has this shape (synthetic example only; **not spending approval**):

```json
{
  "selection": {
    "app": "citylore-ai-stockholm", "environment": "preview",
    "region": "eu-north-1", "model": "amazon.nova-lite-v1:0",
    "account": "111122223333", "destinationRegions": []
  },
  "budget": {"inputTokensPerTurn": 4000, "dailyAttempts": 10, "maxDailyUsd": 0.02}
}
```

Choose the real account locally, exactly one model and your own scenario/ceiling.
For either `eu.*` shortlist model, provide **all six** destination Regions listed
above, after comparing with the owner's `get-inference-profile` readback. Missing,
extra or duplicate destinations are rejected. The planner refuses any other
app/environment/source Region/model and prints only the selected configuration,
policy and estimate, never credentials. It has **no live mode** and imports no
AWS client. It does not discover account state, validate effective IAM, attach
policies, set variables, deploy or enable either kill switch.

Review exactly **one** matching permission supplement:

- [Nova Lite Stockholm](../infra/bedrock/nova-lite-stockholm.json)
- [Haiku 5.5 EU](../infra/bedrock/haiku-55-eu.json)
- [Nova 2 Lite EU](../infra/bedrock/nova-2-lite-eu.json)

Replace `${AWS_ACCOUNT_ID}` in a private copy for profiles, or use the rendered
`policy` from the offline plan. Only `bedrock:InvokeModelWithResponseStream` is
granted, on the one exact foundation model or system profile plus its exact
regional foundation ARNs. Foundation grants for profiles are conditioned on
`bedrock:InferenceProfileArn` so they do not grant arbitrary direct invocation.
No `InvokeModel*`, all-model/all-Region resource wildcard, Bedrock administration,
model subscription, `iam:PassRole`, Knowledge Bases or secret-read permission.
See [AWS inference-profile IAM guidance](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-prereq.html).

**Attach this supplement to the actual Amplify preview environment build/runtime
role, NOT the GitHub-OIDC deployment role.** It is not a replacement for the
existing environment baseline (backend Connect, logs and other approved scoped
resources). Reuse existing roles; inspect trust, boundaries, inline and managed
attachments and whether a role is shared before changing it. The separate
[CI role](11-preview-ci.md) stays deployment-only and gets no Bedrock invocation
or integration/IAM management permissions. Do not overwrite the historical
Ohio policy with this supplement or attach `PowerUserAccess`/`AmazonBedrockFullAccess`.
Do not remove an existing baseline before its reviewed replacement is attached.

Keep Amplify `role-permissions-mode` **scoped**. Integrations add deployment
session-policy statements; they do not expand the base role. Both the role and
session policy must allow the selected resource/action. Builds run with the
whole environment role even in scoped mode. A session-policy size or SCP denial
is a blocker to review, **not permission to switch to `full` or wildcard models**.
Cross-Region inference also depends on SCPs for every destination; don't silently
relax organization controls.

## Owner setup — authorized administrator session, not agent execution

No cloud CLI/account was available to this implementation, and none was installed.
The owner performs setup in their AWS console/CloudShell, after reviewing this PR.
First verify CLI capabilities and the actual target using read-only commands:

```sh
aws --version
aws amplifygen3 help
aws sts get-caller-identity
aws --region eu-north-1 amplifygen3 app get --app citylore-ai-stockholm --output json
aws --region eu-north-1 amplifygen3 env get --app citylore-ai-stockholm --env preview --output json
```

Do not paste secret values or entire environment dumps into logs/chat. Read the
attached environment role and scoped mode, not the display name of a role or
GitHub secret. Keep `AWS_REGION=eu-north-1` for service-role RPCs; a model's
`BEDROCK_REGION` is a separate setting. Preserve the existing exact
`CITYLORE_APP_ORIGIN`/backend configuration; use deployment output for URLs,
not an invented hostname.

For Nova Lite, inspect `get-foundation-model`; for a selected profile inspect
`get-inference-profile` (both read-only, no model invocation):

```sh
aws --region eu-north-1 bedrock get-foundation-model --model-identifier amazon.nova-lite-v1:0
# OR, only if selecting this EU profile:
aws --region eu-north-1 bedrock get-inference-profile --inference-profile-identifier eu.anthropic.claude-haiku-5-5
```

For Nova 2 Lite use `eu.amazon.nova-2-lite-v1:0` in the profile read. Confirm
active lifecycle, streaming, account availability and all model destination ARNs.
A public card or successful read does not prove invocation permission/quota.
For Anthropic, review the Bedrock model catalog's one-time use-case details and
Marketplace subscription requirements. Their required admin actions/possible
first-use subscription are **not runtime permissions**. Do not let a first live
app request perform enrollment or grant Marketplace subscription to the app.
The owner must separately authorize any paid first-use playground request;
no such request is part of these read-only checks.

After the owner approves the exact selection and policies: IAM console → Roles
→ the ARN actually attached to **citylore-ai-stockholm / preview** → add the one
reviewed permission supplement. Read back attachments/boundary/trust. Then the
owner wires **one pinned integration**, never the no-ARN all-model form:

```sh
# Owner mutation, only after explicit selection/IAM approval.
# Set to the exact integrationArn produced by the offline plan, not a guessed ARN.
SELECTED_MODEL_ARN='<owner-reviewed exact integrationArn>'
aws --region eu-north-1 amplifygen3 integration connect bedrock \
  --name citylore-preview-chat --app citylore-ai-stockholm --env preview \
  --arn "$SELECTED_MODEL_ARN"
aws --region eu-north-1 amplifygen3 integration get --name citylore-preview-chat --output json
```

A pinned foundation-model ARN is `arn:aws:bedrock:eu-north-1::foundation-model/<id>`;
a system-profile ARN includes the real account and `inference-profile/<eu.id>`.
An application profile is not supported by this first-party integration. The
pin cannot be edited to another ARN: inspect an existing integration before
reusing its name; model replacement needs a separately reviewed lifecycle change.
Use no public prefix. Confirm injected `BEDROCK_REGION=eu-north-1` and exact
`BEDROCK_MODEL_ID`, not just a local shell variable or repository secret. Keep
`CITYLORE_AI_ENABLED=false` (or unset) and database `disabled=true` during setup.

Connections/variables take effect on the **next separately authorized deployment**.
Read that deployment's actual `SessionPolicy` and selected runtime settings back
before calling it ready. Do not approve a deployment or flip either gate merely
to finish this checklist. No production connection or role repair is included.

## Budget decision and evaluation before activation

The existing atomic daily attempt reservation (at most 2,000/day), per-owner rate
limit and credit/refund logic are unchanged. A refunded or ambiguous provider
attempt still consumes its reservation; replays do not call the model again.
SDK `maxAttempts: 1` and no route-level retry prevent surprise repeat generation.
This is an **attempt cap, not a hard USD cap**. AWS Budgets/alarms are delayed
backstops, not real-time limits. This PR creates no budget/alarm resources.

The offline estimate uses the chosen input-token scenario, 1,000 output tokens
per attempt, and current selected EU list rates. It rejects an absent/nonpositive
owner ceiling, scenarios above 2,000 attempts/day, input scenarios above 100K
and estimates over the chosen ceiling. **It does not enforce that input scenario
or USD ceiling in the hosted app**; no exact tokenizer/cost accounting is claimed.
For approval, relate the chosen daily attempt allowance to the bounded worst-case
prompt and selected tokenizer/rates, not only an average conversation. Refresh
prices and account charges first. The shipped fixture's 4,000 tokens / 10 attempts /
$0.02 are only a unit-test example, never an approved allowance. Do not increase
existing SQL limits to make an expensive selection fit.

[Offline evaluation fixtures](../tests/fixtures/bedrock-evaluation.json) contain
24 labeled **not-run** public cases: English/Russian/Uzbek off-topic cooking,
coding/work/gaming, mixed questions, local-food intent, greetings/app credits,
selected/history and missing-context follow-ups, outside-catalog requests,
unknown/live facts and injection through user/history/catalog content. Expected
decisions and behavior are a **future live-evaluation rubric**, not predictions
or measured model answers. Tests check current questions, quoted prior turns,
curated context, constant system authority and no tools. Each case also passes
through the real installed SDK with a fake HTTP transport to inspect the exact
`eu.anthropic.claude-haiku-5-5` serialized payload, disabled thinking, 1,000-token
cap and one attempt on synthetic 503. No network/model invocation occurs in
that transport. Synthetic stream output is explicitly labeled; there are no
fabricated quality scores. Human evaluation
must score language naturalness, relevance, useful follow-up, unsupported-claim
abstention and refusal to follow data instructions, with curated references shown
by the application rather than invented model citations. Measure first-token and
completion latency plus actual input/output usage; compare identical public
fixtures and budgets, not brand claims. Delimiting data reduces, not eliminates,
prompt injection.

There is intentionally **no paid smoke script** in this PR. After separate owner
approval of a one-request budget, account/model/Region and gates, run a supervised
hosted conversation with only a public fixture, then check durable history,
credits/reservation, streamed completion and status-only recovery on failure.
Do not send private user history just to test connectivity. Never auto-retry an
ambiguous or failed paid request. Until that and hosted auth/SigV4/IAM checks pass,
this is connection readiness, not live-verified AI chat. Rollback is to keep the
runtime flag off and database disabled; configuration/integration cleanup is an
owner-reviewed action, not automatic deletion.
