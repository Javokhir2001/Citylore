#!/usr/bin/env bash
set -euo pipefail

# Check immutable identity as well as names. This is defense in depth; IAM is the
# enforcement boundary and must independently restrict the OIDC subject to main.
if [[ ${GITHUB_ACTIONS:-} != true ||
      ${GITHUB_REPOSITORY:-} != Javokhir2001/Citylore ||
      ${GITHUB_REPOSITORY_ID:-} != 1492270282 ||
      ${GITHUB_REPOSITORY_OWNER_ID:-} != 112633116 ||
      ${GITHUB_REF:-} != refs/heads/main ||
      ${AMPLIFY_PREVIEW_ENABLED:-} != true ||
      ! ${GITHUB_SHA:-} =~ ^([0-9a-f]{40}|[0-9a-f]{64})$ ||
      ( ${GITHUB_EVENT_NAME:-} != push && ${GITHUB_EVENT_NAME:-} != workflow_dispatch ) ]]; then
  printf '%s\n' 'Refusing deployment context.' >&2
  exit 1
fi

# Explicit repository configuration, wired into this job by the workflow. Never
# infer a region from SDK defaults or silently fall back to a previous app.
# IAM remains the authorization boundary; these variables do not grant access.
if [[ ! ${AWS_REGION:-} =~ ^[a-z]{2}(-[a-z0-9]+)+-[0-9]+$ ||
      ! ${AMPLIFY_APP_NAME:-} =~ ^[a-z][a-z0-9-]{0,62}$ ]]; then
  printf '%s\n' 'Invalid deployment target configuration: set AWS_REGION and AMPLIFY_APP_NAME.' >&2
  exit 1
fi

umask 077
: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${GITHUB_STEP_SUMMARY:?GITHUB_STEP_SUMMARY is required}"
log_dir="$(mktemp -d "$RUNNER_TEMP/amplify-preview.XXXXXX")"

# Do not dump AWS output into public Actions logs. These files remain only on
# this ephemeral runner and are never uploaded as artifacts.
fail() {
  printf '%s\n' "$1 Inspect Amplify in the authenticated AWS console." >&2
  exit 1
}
aws amplifygen3 app get --app "$AMPLIFY_APP_NAME" --region "$AWS_REGION" --no-cli-pager \
  >"$log_dir/app" 2>&1 || fail 'App preflight failed.'
aws amplifygen3 env get --app "$AMPLIFY_APP_NAME" --env preview --region "$AWS_REGION" --no-cli-pager \
  >"$log_dir/environment" 2>&1 || fail 'Preview preflight failed.'
aws amplifygen3 deploy --app "$AMPLIFY_APP_NAME" --env preview --region "$AWS_REGION" --no-cli-pager --no-wait \
  >"$log_dir/create" 2>&1 || fail 'Preview deployment request failed.'

deployment_id=''
while IFS= read -r line; do
  if [[ $line =~ ^DeploymentID\ ([A-Za-z0-9_-]+)\ created\ in\ Environment\ preview!$ ]]; then
    [[ -z $deployment_id ]] || fail 'Ambiguous deployment identity.'
    deployment_id=${BASH_REMATCH[1]}
  fi
done <"$log_dir/create"
[[ -n $deployment_id ]] || fail 'Deployment identity was not returned.'

aws amplifygen3 deployment get --id "$deployment_id" --app "$AMPLIFY_APP_NAME" --env preview \
  --watch --region "$AWS_REGION" --no-cli-pager >"$log_dir/watch" 2>&1 \
  || fail 'Preview deployment did not complete successfully.'
status="$(aws amplifygen3 deployment get --id "$deployment_id" --app "$AMPLIFY_APP_NAME" --env preview \
  --region "$AWS_REGION" --no-cli-pager --query Status --output text 2>"$log_dir/readback-error")" \
  || fail 'Exact deployment readback failed.'
[[ $status == SUCCEEDED ]] || fail 'Exact deployment status was not SUCCEEDED.'
printf 'Preview deployment succeeded for commit `%s`.\n' "$GITHUB_SHA" >>"$GITHUB_STEP_SUMMARY"
