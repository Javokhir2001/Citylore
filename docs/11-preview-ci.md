# Preview deployment without a GitHub App connection

The workflow in `.github/workflows/preview.yml` uses GitHub Actions and AWS OIDC.
Amplify receives a source upload, not access to the GitHub account. Do not install
an Amplify GitHub App, configure native Git deploys, or store AWS access keys for
this workflow.

## Trust boundaries

- Standard GitHub-hosted ARM Linux runners run validation without an AWS role.
  Dependency installation uses the committed lockfile and disables lifecycle
  scripts. Unit/component, typecheck, actual Amplify packaging and synthetic-peer
  HTTP authentication checks run. This is not a real-database CI lane or hosted
  authentication/RLS verification; those are separate gates.
- Fork pull requests and pull requests not opened by the repository owner are
  skipped rather than executing unsolicited code. Do not use
  `pull_request_target` to run their source. A maintainer can review and test an
  external contribution through a separately authorized process.
- A separate clean job deploys only from `main`, after validation succeeds, and
  only when `AMPLIFY_PREVIEW_ENABLED` is exactly `true`. It installs no application
  dependencies and runs no application build locally. Amplify builds the uploaded
  source under its **environment role**, a separate IAM boundary to inspect.
- OIDC permission exists only on that deployment job, which references the
  protected GitHub `preview` environment. The IAM subject includes this
  repository's immutable owner/repository IDs and `environment:preview`, without
  a wildcard. GitHub's selected-branch rule restricts that environment to `main`;
  required reviewers gate the job before its steps, secrets or OIDC request.
  Do not retain the old branch-only trust as an alternative subject, since that
  would allow a job without the protected-environment approval boundary.
- Checkout does not retain Git credentials. Third-party actions and the AWS CLI
  archive are pinned. No shared dependency cache or uploaded deployment artifact
  crosses jobs. Checksums/pins establish identity, not a security audit.
- The dedicated deployment role can upload source and deploy the configured app's
  `preview` environment in the configured region. It has no direct permission to create apps/IAM
  roles, call app/auth management APIs, read secrets, invoke Bedrock, connect to
  the database or deploy production. **A deployment is still privileged:** it can
  replace preview code and apply migrations/backend settings, changing preview
  data and authorization behavior indirectly. Its effective reach also depends
  on the Amplify environment role. Do not attach policies that broaden either
  role unnecessarily.
- `CreateSourceUpload` is the one resource-wildcard permission: AWS does not
  support resource-level scoping for it. Its permission is region-restricted;
  deployment itself is restricted to the preview environment ARN.
- Deployments serialize without cancellation, since cancelling a job does not
  roll back committed migrations. The wrapper waits for and reads back the exact
  deployment ID; it does not infer success from another active deployment.

## Public log policy

Workflow code and validation logs are public. Validation uses synthetic accounts,
not live sessions or user data. The deployment wrapper keeps raw CLI output in
private-mode files on the ephemeral runner and never uploads those files. Failure
messages point the owner to the authenticated Amplify console; do not add
`--debug`, `--logs`, `env`, shell tracing, variable dumps or log artifacts.
The credentials action masks the AWS account ID, but masking is not a complete
security boundary. The workflow prints only the public source revision on
successful deployment. No permanent AWS keys are needed.

## Bootstrap from an authorized AWS administrator session

Bootstrap is deliberately not part of CI. Create the app/backend from the
reviewed `main` configuration if it does not exist yet, without a Git connection.
Confirm the AWS account and configured region before creating anything. Inspect the
Amplify preview environment's build/runtime role; a CLI-created role can have
`PowerUserAccess`, and runtime `scoped` mode does not narrow the **build** role.
Replace unnecessary privileges before enabling CI. Also inspect backend auth,
origin configuration and access controls before public exposure.

The policy files below are reviewable templates, not applied IAM resources:

- `infra/ci/preview-trust.json`: federated trust, exact immutable `preview` environment subject.
- `infra/ci/preview-permissions.json`: source upload and preview-only deployment.
  This is the original Ohio/app-specific template, not a live Stockholm policy.
  Match its region conditions and resource ARNs to the approved target before
  applying it; changing GitHub variables does not change IAM permissions. Reuse
  the existing scoped Stockholm roles rather than attaching the old template.

Replace `${AWS_ACCOUNT_ID}` with the intended account's 12-digit ID in a private
copy of each template. Do not commit the rendered copies. In IAM:

1. Reuse an existing GitHub OIDC provider if present. Otherwise create one for
   `https://token.actions.githubusercontent.com`, audience `sts.amazonaws.com`.
2. Create a dedicated role, for example `citylore-preview-deploy`, with the trust
   template and a maximum session duration of 3600 seconds.
3. Apply the permissions template as its only permissions policy. Do not attach
   `AdministratorAccess`, `PowerUserAccess` or IAM self-management permissions.
4. Read back the trust, inline and attached policies. Verify the exact subject,
   account, region, preview-only resource ARNs and absence of extra grants. Use
   IAM Access Analyzer policy validation where available. The template is based
   on the AWS service authorization reference; live deployment permissions still
   require a real smoke test. Do not fix a denial by adding broad wildcards.

No CI permissions for app/auth updates are intentional. If backend configuration
changes require an app update, apply that reviewed change using the separately
authorized administrator identity rather than enlarging the CI role.

## Repository target secrets and workflow wiring

Store these identifiers as **repository secrets** under **Settings → Secrets and
variables → Actions → Secrets → Repository secrets** (the owner chose Secrets
rather than ordinary Variables):

- `AWS_REGION` = `eu-north-1`
- `AMPLIFY_APP_NAME` = `citylore-ai-stockholm`

Keep these as repository-level secrets, with no same-name organization or
`preview` environment override, so there is one source of truth. The script
requires both values and rejects missing/malformed values before calling AWS;
it has no regional or app-name fallback. The deployment environment remains
fixed to `preview`, and IAM still limits the actual allowed app/region.

Repository secrets are not automatically shell environment variables. The
workflow owner must add these entries to the existing deployment job's `env`
block (retain its current secrets and enablement entries):

```yaml
      AWS_REGION: ${{ secrets.AWS_REGION }}
      AMPLIFY_APP_NAME: ${{ secrets.AMPLIFY_APP_NAME }}
```

In the existing `aws-actions/configure-aws-credentials` step, replace the old
literal region with this `with` entry; retain its other inputs:

```yaml
          aws-region: ${{ secrets.AWS_REGION }}
```

The OIDC action and all five app/environment/deploy/watch/readback CLI commands
then use the same region. Verify that `AMPLIFY_PREVIEW_ROLE_ARN` refers to the
existing Stockholm **deployment** role, not the Amplify environment role. Do not
broaden IAM to make a mismatched target work. These repository secrets configure
CI only; they do not set the hosted application's runtime `AWS_REGION`.

If the script merges first, leave its resulting deployment unapproved until the
owner’s separate workflow PR has landed. Approve only a new `main` run containing
both changes, never the intermediate script-only revision. Re-running an older failed run executes its old hardcoded
script and cannot pick up this fix. No workflow edit is included with the script
refactor when the owner chooses to maintain that file themselves.

## Hosted runtime wiring (authorized administrator only)

GitHub repository secrets configure the deployment job only. They do not become
runtime variables inside the Next.js application. Keep application runtime
configuration out of the pull-request workflow and do not broaden the preview
OIDC role to manage it.

From a separately authorized AWS administrator session with the intended account
and region already verified, run the read-only check:

```bash
AWS_REGION=eu-north-1 AMPLIFY_APP_NAME=citylore-ai-stockholm \
  ./scripts/ci/configure-preview-runtime.sh
```

The script reads the preview environment URL from Amplify, requires the exact
preview URL `https://preview-m4cm--citylore-ai-stockholm.amplify.app`, and
verifies that `backend info` reports the active deployment's backend URL and
publishable key. It checks the key only in memory by length and the endpoint by
suffix; it does not print, persist, or write the key. It never sets
`AMPLIFY_BACKEND_URL` or `AMPLIFY_BACKEND_PUBLISHABLE_KEY`; Amplify supplies
those on deployment for an attached backend. After reviewing the check output,
apply the non-secret runtime value:

```bash
AWS_REGION=eu-north-1 AMPLIFY_APP_NAME=citylore-ai-stockholm \
  ./scripts/ci/configure-preview-runtime.sh --apply
```

That command sets only `CITYLORE_APP_ORIGIN` to the verified Amplify preview
origin for the `preview` environment. The command's `AWS_REGION` input remains
a target guard and AWS CLI region; it is not written to the app. Amplify
reserves that variable name. Hosted availability of `AWS_REGION` is a deployment
smoke-test dependency, not something this script proves. `serviceRegion()` reads
it for service-role RPC credential resolution; it does not enable Bedrock or
select a model. The variable takes effect on the next
deployment, so redeploy the latest approved `main` revision through the existing
protected pipeline. Do not rerun an old revision to activate it.

AWS documents [environment-variable names and limits](https://docs.aws.amazon.com/amplify/latest/userguide/environment-variables.html)
and [service-role signing](https://docs.aws.amazon.com/amplify/latest/userguide/backend-keys.html).

After deployment, run the read-only HTTP smoke:

```bash
node scripts/ci/smoke-preview.mjs \
  https://preview-m4cm--citylore-ai-stockholm.amplify.app
```

The smoke requires configured map/chat/profile/sign-in server states and expects
`401 UNAUTHENTICATED` from the private session API and a bounded `200` catalog from the public map API, with no session cookies written.
It does not create an account or prove managed auth/Data API/RLS behavior. With
a real preview session, separately verify cookie attributes, email OTP, password
endpoint refusal, JWT identity, catalog reads and cross-user RLS. These runtime
checks do not approve a basemap provider or activate live AI inference.

## Enable only after review and bootstrap

In repository **Settings → Environments → preview → Environment secrets**, set:

- `AWS_ACCOUNT_ID`: intended 12-digit account ID.
- `AMPLIFY_PREVIEW_ROLE_ARN`: the dedicated role ARN.

These are identifiers, not access keys. Store them as environment secrets so the
runner masks them from the start, including step environment headers before the
credentials action runs. Do not rely on `mask-aws-account-id` to redact earlier
steps retroactively. Never add permanent AWS access-key secrets.

Under repository **Actions → Variables**, set `AMPLIFY_PREVIEW_ENABLED`: leave absent or `false` until
bootstrap and review are complete; set `true` only when ready for real preview
deployment.

Restrict workflow
editing and merges to reviewed code; OIDC limits which identity can obtain a
role, not what malicious code already merged to `main` can ask that role to do.
Retain the owner's required personal and Claude review gates.

After enabling, dispatch the workflow from `main`, or merge an approved change.
Inspect the exact workflow run and its Amplify deployment in the authenticated
console. A skipped deploy job is not a successful deployment. An application URL
must come from AWS output, never be guessed from the app name. Set the actual
`CITYLORE_APP_ORIGIN`, redeploy, then verify hosted cookie attributes, email OTP,
password endpoint refusal, JWT/Data API ownership and cross-user RLS. Verify OTP
abuse controls before opening the preview to public judging.

Disabling `AMPLIFY_PREVIEW_ENABLED` stops future workflow deployment jobs; it does
not cancel an AWS deployment already requested or undo migrations. No production
deployment, paid-plan upgrade or GitHub account authorization is part of this
setup.
