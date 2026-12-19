import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const root = new URL('../..', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

test('AWS trust accepts only this immutable repository identity in protected preview', () => {
  const policy = JSON.parse(read('infra/ci/preview-trust.json'));
  assert.deepEqual(policy, {
    Version: '2012-10-17',
    Statement: [{
      Effect: 'Allow',
      Principal: { Federated: 'arn:aws:iam::${AWS_ACCOUNT_ID}:oidc-provider/token.actions.githubusercontent.com' },
      Action: 'sts:AssumeRoleWithWebIdentity',
      Condition: { StringEquals: {
        'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
        'token.actions.githubusercontent.com:sub':
          'repo:Javokhir2001@112633116/Citylore@1492270282:environment:preview',
      } },
    }],
  });
});

test('deployment policy grants no production, IAM, secret-read or backend data access', () => {
  const policy = JSON.parse(read('infra/ci/preview-permissions.json'));
  const app = 'arn:aws:amplifygen3:us-east-2:${AWS_ACCOUNT_ID}:app/citylore-ai';
  const resources = new Map([
    ['amplifygen3:GetApp', app],
    ['amplifygen3:ListEnvironments', app],
    ['amplifygen3:GetEnvironment', `${app}/environment/preview`],
    ['amplifygen3:CreateDeployment', `${app}/environment/preview`],
    ['amplifygen3:ListAliases', `${app}/environment/preview`],
    ['amplifygen3:GetBranch', `${app}/environment/preview/branch/source-upload`],
    ['amplifygen3:GetDeployment', `${app}/environment/preview/deployment/*`],
    ['amplifygen3:TagResource', `${app}/environment/preview/deployment/*`],
    ['amplifygen3:GetAlias', `${app}/environment/preview/alias/*`],
    ['amplifygen3:CreateSourceUpload', '*'],
  ]);
  const seen = new Set();
  for (const statement of policy.Statement) {
    assert.equal(statement.Effect, 'Allow');
    assert.deepEqual(statement.Condition, { StringEquals: { 'aws:RequestedRegion': 'us-east-2' } });
    for (const action of statement.Action) {
      assert.equal(statement.Resource, resources.get(action), action);
      seen.add(action);
    }
  }
  assert.deepEqual([...seen].sort(), [...resources.keys()].sort());
});

const script = new URL('scripts/ci/deploy-preview.sh', root).pathname;
const tempRoot = new URL('artifacts/ci-contract/', root).pathname;
function invocation(change = {}) {
  mkdirSync(tempRoot, { recursive: true });
  const dir = mkdtempSync(join(tempRoot, 'case-'));
  const result = spawnSync('/bin/bash', [script], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, RUNNER_TEMP: dir,
      GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'Javokhir2001/Citylore',
      GITHUB_REPOSITORY_ID: '1492270282', GITHUB_REPOSITORY_OWNER_ID: '112633116',
      GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'push',
      GITHUB_SHA: 'a'.repeat(40), AMPLIFY_PREVIEW_ENABLED: 'true',
      AWS_REGION: 'eu-north-1', AMPLIFY_APP_NAME: 'citylore-ai-stockholm', ...change },
  });
  return { result, dir };
}

test('deployment refuses PRs, forks, non-main refs and disabled setup before AWS access', () => {
  assert.ok(read('scripts/ci/deploy-preview.sh'));
  for (const change of [
    { GITHUB_EVENT_NAME: 'pull_request' }, { GITHUB_EVENT_NAME: 'pull_request_target' },
    { GITHUB_REPOSITORY: 'attacker/Citylore' }, { GITHUB_REPOSITORY_ID: '1' },
    { GITHUB_REPOSITORY_OWNER_ID: '1' }, { GITHUB_REF: 'refs/heads/topic' },
    { AMPLIFY_PREVIEW_ENABLED: 'false' }, { GITHUB_ACTIONS: 'false' },
    { GITHUB_SHA: 'b'.repeat(41) }, { GITHUB_SHA: 'b'.repeat(63) },
    { GITHUB_SHA: 'b'.repeat(65) }, { GITHUB_SHA: 'z'.repeat(64) },
  ]) {
    const { result } = invocation({ ...change, PATH: '/nonexistent' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Refusing deployment context/);
    assert.doesNotMatch(result.stderr, /command not found/);
  }
});

function simulatedAws(change = {}) {
  mkdirSync(tempRoot, { recursive: true });
  const dir = mkdtempSync(join(tempRoot, 'aws-'));
  const calls = join(dir, 'calls');
  const summary = join(dir, 'summary');
  writeFileSync(join(dir, 'aws'), `#!/bin/bash
printf '%s\\n' "$*" >> "$CI_CALLS"
if [[ $2 == deploy ]]; then
  printf '%s\\n' 'PRIVATE_DETAIL_SENTINEL'
  [[ \${CI_BAD_ID:-} == true ]] || printf '%s\\n' 'DeploymentID fixture123 created in Environment preview!'
fi
if [[ $* == *--watch* && \${CI_FAIL_WATCH:-} == true ]]; then
  printf '%s\\n' 'PRIVATE_DETAIL_SENTINEL' >&2
  exit 1
fi
if [[ $* == *'--query Status'* ]]; then printf '%s\\n' "\${CI_STATUS:-SUCCEEDED}"; fi
`, { mode: 0o700 });
  const { result } = invocation({ PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: dir,
    CI_CALLS: calls, GITHUB_STEP_SUMMARY: summary, ...change });
  return { result, calls: existsSync(calls) ? readFileSync(calls, 'utf8') : '', summary };
}

test('missing or malformed target configuration is rejected before any AWS call', () => {
  for (const change of [
    { AWS_REGION: undefined }, { AWS_REGION: '' }, { AWS_REGION: 'eu-north-1\n' },
    { AWS_REGION: '--region=us-east-2' }, { AWS_REGION: 'not-a-region' },
    { AMPLIFY_APP_NAME: undefined }, { AMPLIFY_APP_NAME: '' },
    { AMPLIFY_APP_NAME: '--env production' }, { AMPLIFY_APP_NAME: 'bad/name' },
    { AMPLIFY_APP_NAME: 'citylore-ai-stockholm\n' },
  ]) {
    const { result, calls, summary } = simulatedAws(change);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid deployment target configuration/);
    assert.equal(calls, '');
    assert.equal(existsSync(summary), false);
  }
});

test('every AWS command uses the explicitly configured region and app without a fallback', () => {
  for (const [region, app] of [['eu-north-1', 'citylore-ai-stockholm'], ['eu-central-1', 'citylore-preview-fixture']]) {
    const { result, calls } = simulatedAws({ AWS_REGION: region, AMPLIFY_APP_NAME: app });
    assert.equal(result.status, 0, result.stderr);
    const commands = calls.trim().split('\n');
    assert.equal(commands.length, 5);
    for (const command of commands) {
      assert.ok(command.includes(`--region ${region}`), command);
      assert.ok(command.includes(`--app ${app}`), command);
    }
    assert.doesNotMatch(calls, /us-east-2|--app citylore-ai(?: |$)/);
  }
});

test('preview deploy reads back the exact newly created deployment without publishing raw AWS output', () => {
  const { result, calls, summary } = simulatedAws();
  assert.equal(result.status, 0, result.stderr);
  assert.match(calls, /deploy .*--env preview .*--no-wait/);
  assert.match(calls, /deployment get --id fixture123 .*--watch/);
  assert.match(calls, /deployment get --id fixture123 .*--query Status/);
  assert.doesNotMatch(calls, /production|--logs|var list/);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_DETAIL_SENTINEL/);
  assert.match(readFileSync(summary, 'utf8'), /Preview deployment succeeded/);
});

test('preview deployment accepts a SHA-256 Git revision without rewriting it', () => {
  const sha = 'b'.repeat(64);
  const { result, summary } = simulatedAws({ GITHUB_SHA: sha });
  assert.equal(result.status, 0, result.stderr);
  assert.match(readFileSync(summary, 'utf8'), new RegExp(sha));
});

test('deployment fails closed on missing identity, failed watch or failed exact readback', () => {
  for (const change of [{ CI_BAD_ID: 'true' }, { CI_FAIL_WATCH: 'true' }, { CI_STATUS: 'FAILED' }]) {
    const { result, summary } = simulatedAws(change);
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_DETAIL_SENTINEL/);
    assert.equal(existsSync(summary), false);
  }
});

test('workflow separates credential-free checks from disabled-by-default main-only OIDC deployment', () => {
  const currentWorkflow = read('.github/workflows/preview.yml');
  const proposedSecretsWiring = currentWorkflow
    .replace('aws-region: us-east-2', 'aws-region: ${{ secrets.AWS_REGION }}')
    .replace('    env:\n      AWS_ACCOUNT_ID:', '    env:\n      AWS_REGION: ${{ secrets.AWS_REGION }}\n      AMPLIFY_APP_NAME: ${{ secrets.AMPLIFY_APP_NAME }}\n      AWS_ACCOUNT_ID:');
  for (const workflow of [currentWorkflow, proposedSecretsWiring]) {
  const validate = workflow.split('\n  validate:\n')[1].split('\n  deploy:\n')[0];
  const deploy = workflow.split('\n  deploy:\n')[1];
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /head.repo.full_name == github.repository/);
  assert.match(workflow, /pull_request.user.login == github.repository_owner/);
  assert.doesNotMatch(workflow, /pull_request_target|workflow_run|upload-artifact|self-hosted|write-all/);
  const secretNames = [...new Set([...workflow.matchAll(/secrets\.([A-Z_]+)/g)].map(match => match[1]))];
  const allowedSecrets = new Set(['AMPLIFY_PREVIEW_ROLE_ARN', 'AWS_ACCOUNT_ID', 'AWS_REGION', 'AMPLIFY_APP_NAME']);
  for (const name of secretNames) assert.ok(allowedSecrets.has(name), `Unexpected workflow secret: ${name}`);
  assert.ok(secretNames.includes('AMPLIFY_PREVIEW_ROLE_ARN'));
  assert.ok(secretNames.includes('AWS_ACCOUNT_ID'));
  assert.doesNotMatch(workflow, /vars\.(AWS_ACCOUNT_ID|AMPLIFY_PREVIEW_ROLE_ARN)/);
  assert.match(validate, /npm run build:amplify/);
  assert.match(validate, /npm run test:auth/);
  assert.doesNotMatch(validate, /id-token|configure-aws-credentials|role-to-assume|secrets\./);
  assert.doesNotMatch(workflow.split('\njobs:\n')[0], /secrets\./);
  assert.match(deploy, /needs: validate/);
  assert.match(deploy, /^    environment: preview$/m);
  assert.doesNotMatch(validate, /^    environment:/m);
  assert.match(deploy, /github.ref == 'refs\/heads\/main'/);
  assert.match(deploy, /vars.AMPLIFY_PREVIEW_ENABLED == 'true'/);
  assert.match(deploy, /id-token: write/);
  assert.match(deploy, /mask-aws-account-id: true/);
  assert.match(deploy, /allowed-account-ids:/);
  assert.doesNotMatch(deploy, /npm |npx |node_modules|cancel-in-progress: true/);
  assert.equal((workflow.match(/persist-credentials: false/g) ?? []).length, 2);
  assert.match(workflow, /package-manager-cache: false/);
  const actions = [...workflow.matchAll(/uses: ([^\s]+)@([0-9a-f]{40})/g)];
  assert.equal(actions.length, 4);
  assert.equal((workflow.match(/uses:/g) ?? []).length, actions.length);
  }
});
