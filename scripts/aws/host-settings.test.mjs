import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const script = resolve('scripts/aws/host-settings.sh');
const FILES = ['.env.prod', '.env.api.prod', '.env.worker.prod', '.env.queue.prod'];

/** A stand-in for the aws command: "the host" is this machine, and every call is logged. */
const fakeAws = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE/calls"
arg() { local want=$1; shift; while (($#)); do [[ $1 == "$want" ]] && { echo "$2"; return; }; shift; done; }
case "$2" in
  send-command) jq -r '.commands[0]' <<<"$(arg --parameters "$@")" > "$FAKE/cmd"; if sh "$FAKE/cmd" > "$FAKE/out" 2> "$FAKE/err"; then echo Success; else echo Failed; fi > "$FAKE/status"; echo cmd-1 ;;
  get-command-invocation) if [[ $(arg --query "$@") == Status ]]; then cat "$FAKE/status"; else cat "$FAKE/out"; echo; fi ;;
  put-parameter) f=$FAKE/params$(arg --name "$@"); mkdir -p "$(dirname "$f")"; v=$(arg --value "$@"); cat "\${v#file://}" > "$f" ;;
  get-parameter) cat "$FAKE/params$(arg --name "$@")"; echo ;;
  describe-instances) echo arn:aws:iam::1:instance-profile/app ;;
  get-instance-profile) echo arn:aws:iam::1:role/app ;;
  simulate-principal-policy) cat "$FAKE/decision" ;;
  *) exit 9 ;;
esac
`;

function setup(t, size = 40) {
  const dir = mkdtempSync(join(tmpdir(), 'host-settings-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'bin')); mkdirSync(join(dir, 'old')); 
  writeFileSync(join(dir, 'bin/aws'), fakeAws, { mode: 0o755 });
  writeFileSync(join(dir, 'decision'), 'explicitDeny\texplicitDeny\n');
  const secrets = {};
  for (const f of FILES) {
    secrets[f] = randomBytes(size).toString('hex');
    writeFileSync(join(dir, 'old', f), `A_KEY=${secrets[f]}\nPEM="-----BEGIN\\nx"\n`);
  }
  const run = (mode, root) => spawnSync('bash', [script, mode, 'i-0abc'], {
    encoding: 'utf8', env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, FAKE: dir, ROOT: join(dir, root), POLL: '0' },
  });
  return { dir, secrets, run };
}

test('saves, checks and restores the four files exactly, and never shows a value', t => {
  const { dir, secrets, run } = setup(t);
  const results = [run('save', 'old'), run('check', 'old'), run('restore', 'new')];
  for (const r of results) assert.equal(r.status, 0, r.stderr);
  for (const f of FILES) {
    assert.equal(readFileSync(join(dir, 'new', f), 'utf8'), readFileSync(join(dir, 'old', f), 'utf8'));
    assert.equal(statSync(join(dir, 'new', f)).mode & 0o777, 0o600);
  }
  assert.deepEqual(readdirSync(join(dir, 'new')).sort(), [...FILES].sort(), 'the one-run key is gone');
  const seen = readFileSync(join(dir, 'calls'), 'utf8') + results.map(r => r.stdout + r.stderr).join('');
  for (const f of FILES) assert.ok(!seen.includes(secrets[f]), `${f} leaked`);
  assert.match(seen, /--type SecureString --tier Standard/);
});

test('a changed host is reported, and check changes nothing', t => {
  const { dir, run } = setup(t);
  run('save', 'old');
  writeFileSync(join(dir, 'old/.env.prod'), 'A_KEY=new\n');
  const r = run('check', 'old');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /\.env\.prod: the copy does NOT match/);
  assert.equal(run('check', 'old').status, 1);
});

test('never overwrites a host that already has settings', t => {
  const { run } = setup(t);
  run('save', 'old');
  assert.notEqual(run('restore', 'old').status, 0);
});

test('stops before the paid tier', t => {
  const { dir, run } = setup(t, 4000);
  const r = run('save', 'old');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /too large for the free tier/);
  assert.ok(!existsSync(join(dir, 'params')));
});

test('saves nothing while the host could read its own copy', t => {
  const { dir, run } = setup(t);
  writeFileSync(join(dir, 'decision'), 'allowed\tallowed\n');
  const r = run('save', 'old');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /deny-host-settings/);
  assert.ok(!existsSync(join(dir, 'params')));
});
