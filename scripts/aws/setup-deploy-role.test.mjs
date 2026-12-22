import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = resolve('scripts/aws/setup-deploy-role.sh');

function policies(stdout) {
  const parts = stdout.split(/^# .*$/m).map(s => s.trim()).filter(Boolean);
  return parts.map(p => JSON.parse(p));
}

test('--print: the role can only be assumed from this repo\'s production environment', () => {
  const r = spawnSync('bash', [script, '--print'], { encoding: 'utf8', env: { ...process.env, AWS_ACCOUNT_ID: '130299713609' } });
  assert.equal(r.status, 0, r.stderr);
  const [trust] = policies(r.stdout);
  const st = trust.Statement;
  assert.equal(st.length, 1);
  assert.equal(st[0].Action, 'sts:AssumeRoleWithWebIdentity');
  assert.equal(st[0].Principal.Federated, 'arn:aws:iam::130299713609:oidc-provider/token.actions.githubusercontent.com');
  assert.deepEqual(st[0].Condition, { StringEquals: {
    'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
    'token.actions.githubusercontent.com:sub': 'repo:Robertpaschal/rootmail:environment:production',
  } });
});

test('--print: permissions are RunShellScript on the one host plus reading results, nothing else', () => {
  const r = spawnSync('bash', [script, '--print'], { encoding: 'utf8', env: { ...process.env, AWS_ACCOUNT_ID: '130299713609' } });
  const [, perms] = policies(r.stdout);
  const actions = perms.Statement.flatMap(s => [].concat(s.Action));
  assert.deepEqual(actions.sort(), ['ssm:GetCommandInvocation', 'ssm:ListCommandInvocations', 'ssm:SendCommand']);
  for (const s of perms.Statement) assert.equal(s.Effect, 'Allow');
  const send = perms.Statement.find(s => s.Action === 'ssm:SendCommand');
  assert.deepEqual(send.Resource, [
    'arn:aws:ec2:us-east-1:130299713609:instance/i-0b7b3474488dc906b',
    'arn:aws:ssm:us-east-1::document/AWS-RunShellScript',
  ]);
  assert.ok(!actions.some(a => a.includes('*')), 'no wildcard actions');
});

test('rejects malformed inputs before calling AWS', () => {
  for (const env of [{ DEPLOY_INSTANCE_ID: 'i-x; rm' }, { GITHUB_REPO: 'a/b:environment:*' }, { AWS_REGION: 'us east' }]) {
    const r = spawnSync('bash', [script, '--print'], { encoding: 'utf8', env: { ...process.env, ...env } });
    assert.equal(r.status, 2, JSON.stringify(env));
  }
  assert.equal(spawnSync('bash', [script], { encoding: 'utf8' }).status, 2);
});

test('--apply: creates the provider and role once, then updates in place', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rootmail-iam-test-'));
  try {
    writeFileSync(join(dir, 'aws'), `#!/usr/bin/env bash
echo "$*" >> "${dir}/calls"
case "$1 $2" in
  "sts get-caller-identity") echo 130299713609 ;;
  "iam get-open-id-connect-provider"|"iam get-role") [[ -f "${dir}/exists" ]] || exit 254 ;;
esac
`, { mode: 0o755 });
    const env = { ...process.env, PATH: `${dir}:${process.env.PATH}` };
    let r = spawnSync('bash', [script, '--apply'], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /AWS_DEPLOY_ROLE_ARN=arn:aws:iam::130299713609:role\/rootmail-github-deploy/);
    let calls = readFileSync(join(dir, 'calls'), 'utf8');
    assert.match(calls, /iam create-open-id-connect-provider/);
    assert.match(calls, /iam create-role --role-name rootmail-github-deploy --max-session-duration 3600/);
    assert.match(calls, /iam put-role-policy --role-name rootmail-github-deploy/);
    assert.doesNotMatch(calls, /create-access-key|attach-role-policy/);
    writeFileSync(join(dir, 'exists'), '');
    writeFileSync(join(dir, 'calls'), '');
    r = spawnSync('bash', [script, '--apply'], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    calls = readFileSync(join(dir, 'calls'), 'utf8');
    assert.doesNotMatch(calls, /create-open-id-connect-provider|create-role/);
    assert.match(calls, /iam update-assume-role-policy/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
