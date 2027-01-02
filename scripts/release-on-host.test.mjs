import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = resolve('scripts/release-on-host.sh');
const SHA = 'b'.repeat(40);

// The staged deploy-host.sh is a fake that records how it was called and what
// the env files held at that moment, then exits as the scenario says.
const fakeDeployHost = `#!/usr/bin/env bash
{ printf 'args=%s\\n' "$*"; printf 'TAG=%s CANARY_TO=%s CANARY_KEY=%s MIGRATE=%s MBC=%s\\n' \\
  "$TAG" "\${CANARY_TO:-}" "\${CANARY_KEY:-}" "\${MIGRATE:-}" "\${MIGRATION_BACKWARD_COMPATIBLE:-}"
  for f in .env.api.prod .env.worker.prod; do [[ -f $f ]] && printf '%s:%s\\n' "$f" "$(tr '\\n' '|' < $f)"; done
} >> deploy-calls
[[ "\${SCENARIO:-}" == fail ]] && exit 1
exit 0
`;

function setup({ envFiles = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rootmail-release-test-'));
  const stage = join(dir, 'stage');
  mkdirSync(stage);
  writeFileSync(join(dir, '.env.prod'), 'SECRET=do-not-print\n');
  writeFileSync(join(dir, 'docker-compose.prod.yml'), 'old-compose\n');
  writeFileSync(join(dir, 'deploy-host.sh'), '#!/bin/sh\necho old\n', { mode: 0o755 });
  writeFileSync(join(dir, 'deploy-canary.sh'), '#!/bin/sh\necho old\n', { mode: 0o755 });
  if (envFiles) {
    writeFileSync(join(dir, '.env.api.prod'), 'API_SECRET=hunter2\nOPEN_TRY=false\n', { mode: 0o600 });
    writeFileSync(join(dir, '.env.worker.prod'), 'WORKER_SECRET=hunter3\n', { mode: 0o600 });
  }
  writeFileSync(join(stage, 'deploy-host.sh'), fakeDeployHost, { mode: 0o755 });
  writeFileSync(join(stage, 'deploy-canary.sh'), '#!/bin/sh\necho new\n', { mode: 0o755 });
  writeFileSync(join(stage, 'docker-compose.prod.yml'), 'new-compose\n');
  writeFileSync(join(dir, 'sudo'), '#!/bin/sh\necho "rootmail-api-1 pachal/rootmail-api:sha-x Up"\n', { mode: 0o755 });
  return { dir, stage };
}

function run(dir, stage, env) {
  return spawnSync('bash', [script], {
    cwd: dir, encoding: 'utf8', timeout: 30000,
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, RELEASE_STAGE: stage, RELEASE_SHA: SHA, ...env },
  });
}
const read = (dir, f) => readFileSync(join(dir, f), 'utf8');

test('backend: installs the staged files, sets OPEN_TRY before the canary, minted key and simulator only', () => {
  const { dir, stage } = setup();
  try {
    const r = run(dir, stage, { RELEASE_TARGET: 'backend', SET_OPEN_TRY: 'true' });
    assert.equal(r.status, 0, r.stderr);
    const calls = read(dir, 'deploy-calls');
    assert.match(calls, /^args=--canary$/m);
    assert.match(calls, new RegExp(`TAG=sha-${SHA} CANARY_TO=delivered@test\\.rootmail\\.dev CANARY_KEY=mint MIGRATE= MBC=`));
    // The canary saw the new setting, once per file, other lines untouched.
    assert.match(calls, /\.env\.api\.prod:API_SECRET=hunter2\|OPEN_TRY=true\|/);
    assert.match(calls, /\.env\.worker\.prod:WORKER_SECRET=hunter3\|OPEN_TRY=true\|/);
    assert.equal(read(dir, 'docker-compose.prod.yml'), 'new-compose\n');
    assert.equal(read(dir, 'deploy-canary.sh'), '#!/bin/sh\necho new\n');
    assert.equal(statSync(join(dir, '.env.api.prod')).mode & 0o777, 0o600);
    assert.equal(statSync(join(dir, 'deploy-host.sh')).mode & 0o111, 0o111);
    for (const secret of ['hunter2', 'hunter3', 'do-not-print']) {
      assert.doesNotMatch(r.stderr + r.stdout, new RegExp(secret));
    }
    const backups = readdirSync(join(dir, '.release-backup'));
    assert.equal(backups.length, 1);
    assert.equal(statSync(join(dir, '.release-backup', backups[0])).mode & 0o777, 0o700);
    assert.equal(read(dir, join('.release-backup', backups[0], 'docker-compose.prod.yml')), 'old-compose\n');
    assert.equal(readdirSync(dir).filter(f => f.startsWith('.release-tmp')).length, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('backend failure restores the release files and the env files (fails closed)', () => {
  const { dir, stage } = setup();
  try {
    const r = run(dir, stage, { RELEASE_TARGET: 'backend', SET_OPEN_TRY: 'true', SCENARIO: 'fail' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Restored the previous release files and env files/);
    assert.equal(read(dir, '.env.api.prod'), 'API_SECRET=hunter2\nOPEN_TRY=false\n');
    assert.equal(read(dir, '.env.worker.prod'), 'WORKER_SECRET=hunter3\n');
    assert.equal(read(dir, 'docker-compose.prod.yml'), 'old-compose\n');
    assert.equal(read(dir, 'deploy-host.sh'), '#!/bin/sh\necho old\n');
    assert.equal(statSync(join(dir, '.env.api.prod')).mode & 0o777, 0o600);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('backend with migrations passes the reviewed-compatible flag; without a flag the env files are not touched', () => {
  const { dir, stage } = setup();
  try {
    const r = run(dir, stage, { RELEASE_TARGET: 'backend', MIGRATE: '1' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(read(dir, 'deploy-calls'), /MIGRATE=1 MBC=1/);
    assert.equal(read(dir, '.env.api.prod'), 'API_SECRET=hunter2\nOPEN_TRY=false\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('web target runs deploy-host.sh for that one service', () => {
  const { dir, stage } = setup();
  try {
    const r = run(dir, stage, { RELEASE_TARGET: 'marketing' });
    assert.equal(r.status, 0, r.stderr);
    const calls = read(dir, 'deploy-calls');
    assert.match(calls, /^args=marketing$/m);
    assert.match(calls, /CANARY_KEY= /);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

for (const [name, env, pattern] of [
  ['short sha', { RELEASE_SHA: 'abc', RELEASE_TARGET: 'backend' }, /full 40-character/],
  ['unknown target', { RELEASE_TARGET: 'database' }, /RELEASE_TARGET must be/],
  ['flag on a web target', { RELEASE_TARGET: 'admin', SET_OPEN_TRY: 'true' }, /backend release only/],
  ['migration on a web target', { RELEASE_TARGET: 'admin', MIGRATE: '1' }, /backend release only/],
  ['flag value outside true/false', { RELEASE_TARGET: 'backend', SET_OPEN_TRY: 'yes\nEVIL=1' }, /only be true or false/],
]) {
  test(`refuses ${name} before changing anything`, () => {
    const { dir, stage } = setup();
    try {
      const r = run(dir, stage, env);
      assert.equal(r.status, 2);
      assert.match(r.stderr, pattern);
      assert.equal(existsSync(join(dir, '.release-backup')), false);
      assert.equal(existsSync(join(dir, 'deploy-calls')), false);
      assert.equal(read(dir, 'docker-compose.prod.yml'), 'old-compose\n');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

test('refuses to create env files that do not exist', () => {
  const { dir, stage } = setup({ envFiles: false });
  try {
    const r = run(dir, stage, { RELEASE_TARGET: 'backend', SET_OPEN_TRY: 'true' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /refusing to create it/);
    assert.equal(existsSync(join(dir, '.env.api.prod')), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('keeps only the ten newest backups', () => {
  const { dir, stage } = setup();
  try {
    mkdirSync(join(dir, '.release-backup'));
    for (let i = 0; i < 12; i++) mkdirSync(join(dir, '.release-backup', `2026010${String(i).padStart(2, '0')}T000000Z-old`));
    const r = run(dir, stage, { RELEASE_TARGET: 'dashboard' });
    assert.equal(r.status, 0, r.stderr);
    const left = readdirSync(join(dir, '.release-backup')).sort();
    assert.equal(left.length, 10);
    assert.ok(left.some(n => n.includes(SHA.slice(0, 8))), 'the new backup is kept');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A docker with one running image, one rollback holder's image and old ones.
const A = 'a'.repeat(40), C = 'c'.repeat(40), D = 'd'.repeat(40);
const fakeDocker = `#!/usr/bin/env bash
shift
case "$1 $2" in
  "ps -aq") [[ "\${SCENARIO:-}" == nocontainers ]] || printf 'c1\nc2\n' ;;
  "ps --format") echo 'rootmail-api-1 pachal/rootmail-api:sha-x Up' ;;
  "inspect --format") printf 'sha256:run\nsha256:hold\n' ;;
  "image ls") printf '%s\n' \
    'pachal/rootmail-api:sha-${A} sha256:run' \
    'pachal/rootmail-api:sha-${C} sha256:hold' \
    'pachal/rootmail-api:sha-${D} sha256:old1' \
    'pachal/rootmail-dashboard:rollback-dashboard-20260101T000000Z-7 sha256:old2' \
    'pachal/rootmail-worker:sha-${SHA} sha256:incoming' \
    'valkey/valkey:7.2 sha256:queue' \
    'caddy:2 sha256:caddy' \
    'someone/rootmail-api:latest sha256:other' ;;
  *) echo "$*" >> docker-writes ;;
esac
`;
const OLD = [`image rm pachal/rootmail-api:sha-${D}`, 'image rm pachal/rootmail-dashboard:rollback-dashboard-20260101T000000Z-7'];

test('makes room first: removes only release images no container uses, never forced', () => {
  const { dir, stage } = setup();
  try {
    writeFileSync(join(dir, 'sudo'), fakeDocker, { mode: 0o755 });
    const r = run(dir, stage, { RELEASE_TARGET: 'dashboard' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(read(dir, 'docker-writes').trim().split('\n'), OLD);
    assert.match(r.stderr, /Removed 2 old release images/);
    assert.match(r.stderr, /Free disk: \d+ MB/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

for (const [name, prepare, env] of [
  ['another deployment is running', dir => mkdirSync(join(dir, '.deploy-api.lock')), {}],
  ['the container list comes back empty', () => {}, { SCENARIO: 'nocontainers' }],
]) {
  test(`removes no image when ${name}`, () => {
    const { dir, stage } = setup();
    try {
      writeFileSync(join(dir, 'sudo'), fakeDocker, { mode: 0o755 });
      prepare(dir);
      const r = run(dir, stage, { RELEASE_TARGET: 'dashboard', ...env });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(existsSync(join(dir, 'docker-writes')), false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

test('stops before changing anything when the disk is still too full', () => {
  const { dir, stage } = setup();
  try {
    const r = run(dir, stage, { RELEASE_TARGET: 'backend', RELEASE_MIN_FREE_MB: '999999999' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /nothing was changed/);
    assert.equal(existsSync(join(dir, '.release-backup')), false);
    assert.equal(existsSync(join(dir, 'deploy-calls')), false);
    assert.equal(read(dir, 'docker-compose.prod.yml'), 'old-compose\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
