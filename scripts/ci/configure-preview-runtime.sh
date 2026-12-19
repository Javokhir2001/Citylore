#!/bin/bash
set -Eeuo pipefail

# Configure the non-secret runtime values required by the Stockholm preview.
# AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY are injected by
# Amplify at deployment time and are intentionally never written or exposed here.

readonly expected_region='eu-north-1'
readonly expected_app='citylore-ai-stockholm'
readonly expected_site_origin='https://preview-m4cm--citylore-ai-stockholm.amplify.app'
readonly environment='preview'

fail_target() {
  printf '%s\n' 'Invalid preview runtime target: require AWS_REGION=eu-north-1 and AMPLIFY_APP_NAME=citylore-ai-stockholm.' >&2
  exit 1
}

mode='--check'
if [[ $# -gt 1 ]]; then
  printf '%s\n' 'Usage: configure-preview-runtime.sh [--check|--apply]' >&2
  exit 1
elif [[ $# -eq 1 ]]; then
  case "$1" in
    --check|--apply) mode="$1" ;;
    *) printf '%s\n' 'Usage: configure-preview-runtime.sh [--check|--apply]' >&2; exit 1 ;;
  esac
fi

[[ "${AWS_REGION:-}" == "$expected_region" ]] || fail_target
[[ "${AMPLIFY_APP_NAME:-}" == "$expected_app" ]] || fail_target
command -v aws >/dev/null 2>&1 || { printf '%s\n' 'AWS CLI is required.' >&2; exit 1; }
command -v node >/dev/null 2>&1 || { printf '%s\n' 'Node.js is required.' >&2; exit 1; }

site_url="$(aws amplifygen3 env get --app "$expected_app" --region "$expected_region" --env "$environment" \
  --query "Url" --output text 2>/dev/null)" || {
  printf '%s\n' 'Could not read the preview app environment.' >&2
  exit 1
}

# Require the known app URL, never a caller-provided URL or another branch.
site_origin="$(node --input-type=module -e '
const value = process.argv[1];
const expected = process.argv[2];
try {
  const url = new URL(value);
  if (url.origin !== expected || url.pathname !== "/" || url.search || url.hash) throw new Error("invalid");
  process.stdout.write(url.origin);
} catch {
  process.exit(1);
}
' "$site_url" "$expected_site_origin")" || {
  printf '%s\n' 'The preview app did not return an approved HTTPS origin.' >&2
  exit 1
}

backend_ready="$(aws amplifygen3 backend info --app "$expected_app" --region "$expected_region" --env "$environment" \
  --query "length(PublishableKey) > \`20\` && ends_with(BackendUrl, '.backend.amplify.app')" \
  --output text 2>/dev/null)" || {
  printf '%s\n' 'Could not verify the preview managed backend.' >&2
  exit 1
}
[[ "$backend_ready" == 'True' || "$backend_ready" == 'true' ]] || {
  printf '%s\n' 'The preview backend is missing its deployment-injected URL or publishable key.' >&2
  exit 1
}

printf 'Preview backend: deployment-injected URL and publishable key present.\n'
printf 'Preview application origin: %s\n' "$site_origin"

if [[ "$mode" == '--check' ]]; then
  printf '%s\n' 'Check only: no runtime values were changed. Use --apply to set the non-secret runtime value.'
  exit 0
fi

aws amplifygen3 var set CITYLORE_APP_ORIGIN "$site_origin" --env "$environment" \
  --app "$expected_app" --region "$expected_region" >/dev/null || {
  printf '%s\n' 'Failed to set CITYLORE_APP_ORIGIN.' >&2
  exit 1
}

printf '%s\n' 'Runtime value set for preview: CITYLORE_APP_ORIGIN.'
printf '%s\n' 'AWS_REGION is reserved and is not written; verify its runtime value after deployment.'
printf '%s\n' 'Deploy the latest main revision, then run scripts/ci/smoke-preview.mjs against the preview origin.'
