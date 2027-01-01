import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

// `deploy-host.sh --canary`, driven through fake docker and curl boundaries:
// real shell control flow, no host, registry, network or mail.
const script = resolve('scripts/deploy-host.sh');
const sha = `sha-${'a'.repeat(40)}`;
const prev = `sha-${'b'.repeat(40)}`;
const key = 'rm_live_SECRET_canary_key_value';
const fakeDocker = `#!/usr/bin/env node
const fs = require('fs');
let a = process.argv.slice(2), tag = '';
fs.appendFileSync('calls', JSON.stringify(a)+'\\n');
if(a[0]==='env') { tag=a.find(x=>x.startsWith('TAG=')).slice(4); a=a.slice(a.indexOf('docker')+1); }
else if(a[0]==='docker') a=a.slice(1);
const svc = a.includes('worker') ? 'worker' : 'api';
const st = (s) => fs.existsSync('state-'+s) ? fs.readFileSync('state-'+s,'utf8') : 'old';
if(a.includes('src/cli/canary-key.ts')) {
  if(a.includes('mint')) { if(process.env.SCENARIO==='mint-fails') process.exit(1); console.log('key_minted1 rm_live_MINTED_secret_value'); }
  if(a.includes('revoke')) { fs.writeFileSync('revoked', a[a.length-1]); if(process.env.SCENARIO==='revoke-fails') process.exit(1); }
  process.exit(0);
}
if(a.includes('src/cli/signup-probe.ts')) {
  const cmd=a[a.indexOf('src/cli/signup-probe.ts')+1];
  fs.appendFileSync('probe-calls', cmd+'\\n');
  if(cmd==='new-email') console.log('success+signup-probe-20261222140000-abcdef01@simulator.amazonses.com');
  if(cmd==='verify-link') { if(process.env.SCENARIO==='open-no-mail') { console.log('status queued'); process.exit(1); } console.log('status sent'); console.log('link /verify-email?token=tok_abc123'); }
  if(cmd==='sandbox') console.log('workspace ws_sandbox1');
  if(cmd==='delete') fs.writeFileSync('probe-deleted', a[a.length-1]);
  process.exit(0);
}
if(a[0]==='compose') {
  const op=a.find(x=>['config','ps','up','run','down'].includes(x));
  if(op==='ps') console.log('cid-'+svc);
  if(op==='up') fs.writeFileSync('state-'+svc, tag===${JSON.stringify(sha)}?'new':'old');
  if(op==='run' && a.includes('-d')) fs.writeFileSync('canary', a[a.indexOf('--name')+1]);
} else if(a[0]==='inspect') {
  const f=a[2], s=(a[3]||'').replace('cid-','');
  if(a[1]!=='--format') process.exit(fs.existsSync('canary')?0:1);
  else if(f==='{{.Config.Image}}') console.log('pachal/rootmail-'+s+':'+${JSON.stringify(prev)});
  else if(f==='{{.Image}}') console.log(st(s)+'-image');
  else if(f==='{{.State.Status}}') console.log('running');
  else if(f==='{{.RestartCount}}') console.log('0');
  else console.log('healthy');
} else if(a[0]==='image') console.log((a[a.length-1].endsWith(${JSON.stringify(sha)})?'new':'old')+'-image');
else if(a[0]==='create') console.log('rollback-holder');
else if(a[0]==='rm' && a[1]==='-f') fs.rmSync('canary',{force:true});
else if(a[0]==='logs') {
  if(a.includes('--tail')) console.log('canary log line');
  else { console.log('rootmail worker ready'); if(process.env.SCENARIO==='worker-log-error' && st('worker')==='new') console.log('worker error: boom'); }
}
`;
const fakeCurl = `#!/usr/bin/env node
const fs = require('fs');
const a = process.argv.slice(2);
fs.appendFileSync('curl-calls', JSON.stringify(a)+'\\n');
const out = a[a.indexOf('-o')+1], method = a[a.indexOf('-X')+1], url = a[a.length-1];
const canary = url.includes(':4100/'), S = process.env.SCENARIO;
let code = 200, body = {};
const data = a.includes('--data') ? a[a.indexOf('--data')+1] : '';
const sent = data.startsWith('@') ? fs.readFileSync(data.slice(1),'utf8') : data;
const open = (S||'').startsWith('open');
if(url.endsWith('/v1/beta/status')) body = { closed: true, open_try: open, seats_total: 8, seats_left: 8, accepting: true };
else if(open && url.endsWith('/v1/auth/signup') && sent.includes('signup-probe')) { fs.writeFileSync('signup-body', sent); code = 201; body = { user: { email_verified: false }, session_token: 'rms_SECRET_session_value' }; }
else if(open && url.includes('/verify-email?token=')) { fs.writeFileSync(out, '<h3>Confirm your email</h3>'); process.stdout.write('200'); process.exit(0); }
else if(open && url.endsWith('/v1/auth/verify-email')) body = { verified: true };
else if(open && url.endsWith('/v1/auth/me')) body = { user: { email_verified: true } };
else if(open && url.endsWith('/onboarding')) { fs.writeFileSync(out, '<li>Send your first email</li>'); process.stdout.write(S==='open-dashboard-down'?'500 ':'200 '); process.exit(0); }
else if(open && (url.endsWith('/messages') || url.endsWith('/compose')) && !url.includes('/v1/')) { fs.writeFileSync(out, '<main>Mail</main>'); process.stdout.write('307 https://app.rootmail.io/onboarding'); process.exit(0); }
else if(open && method==='DELETE' && url.endsWith('/v1/account')) { if(S==='open-delete-fails') { code = 500; body = { error: { message: 'boom' } }; } else body = { object: 'account', deleted: true }; }
else if(open && url.endsWith('/v1/auth/login')) code = 401;
else if(open && url.endsWith('/v1/billing')) body = { object: 'billing', purchases_open: false, plan: { standing: 'free' }, limits: { clients: S==='open-no-clients' ? 0 : 3 } };
else if(open && url.endsWith('/v1/sub-tenants')) { code = S==='open-clients-locked' ? 402 : 422; body = { error: { message: 'x' } }; }
else if(url.endsWith('/health')) body = { status: S==='canary-unhealthy'&&canary ? 'degraded' : 'ok', service: 'rootmail-api' };
else if(url.includes('/v1/messages?limit=1')) { code = fs.existsSync('revoked') && S!=='key-still-live' ? 401 : 200; }
else if(url.endsWith('/v1/auth/signup') && (a[a.indexOf('--data')+1]||'').includes('not-an-address')) { code = 422; body = { error: { message: 'Request validation failed' } }; }
else if(url.endsWith('/v1/auth/signup')) { code = 409; body = { error: { message: 'An account with that email already exists.' } }; }
else if(method==='POST' && url.endsWith('/v1/messages')) {
  if(S==='send-fails'&&canary) { code = 500; body = { error: { message: 'boom' } }; }
  else { code = 202; body = { id: 'msg_1', object: 'message', status: 'queued' }; }
}
else if(url.endsWith('/audit')) body = { message_id: 'msg_1', status: 'delivered', trail: [{ event: 'delivered' }] };
else body = { id: 'msg_1', status: 'delivered', provider_message_id: 'pm-1', rendered_html: '<p>x <a href="https://rootmail.io/">r</a></p>' };
fs.writeFileSync(out, JSON.stringify(body));
process.stdout.write(String(code));
`;

function run(scenario, to = 'admin@rootmail.io', withKey = true, extraEnv = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rootmail-canary-test-'));
  writeFileSync(join(dir, '.env.prod'), '');
  writeFileSync(join(dir, 'docker-compose.prod.yml'), '');
  writeFileSync(join(dir, 'docker-compose.host.yml'), '');
  writeFileSync(join(dir, 'sudo'), fakeDocker, { mode: 0o755 });
  writeFileSync(join(dir, 'curl'), fakeCurl, { mode: 0o755 });
  writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const r = spawnSync('bash', [script, '--canary'], {
    cwd: dir, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, SCENARIO: scenario, TAG: sha, CANARY_TO: to, CANARY_API_KEY: withKey ? key : '', CANARY_EVENT_WAIT: '3', ...extraEnv },
  });
  const read = (f) => existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '';
  const res = { ...r, dir, revoked: read('revoked'), probe: read('probe-calls'), probeDeleted: read('probe-deleted'), signupBody: read('signup-body'), docker: read('calls'), curl: read('curl-calls'), api: read('state-api') || 'old', worker: read('state-worker') || 'old', canary: existsSync(join(dir, 'canary')) };
  for (const l of ['.deploy-canary.lock', '.deploy-api.lock', '.deploy-worker.lock']) assert.equal(existsSync(join(dir, l)), false, l);
  rmSync(dir, { recursive: true, force: true });
  return res;
}

// The canary never shares a port, compose project, name or alias with prod.
function isolation(r) {
  const calls = r.docker.trim().split('\n').map(JSON.parse).filter((c) => c.includes('compose'));
  const project = (c) => (c.includes('-p') && c[c.indexOf('-p') - 1] === 'compose') ? c[c.indexOf('-p') + 1] : 'rootmail';
  const runs = calls.filter((c) => c.includes('run') && c.includes('-d'));
  assert.equal(runs.length, 1);
  const run = runs[0];
  assert.equal(project(run), 'rootmail-canary', 'own compose project, so its own network');
  assert.equal(run.slice(run.indexOf('compose') + 1, run.indexOf('compose') + 7).join(' '), '-p rootmail-canary --env-file .env.prod -f docker-compose.prod.yml', 'same files and env as prod');
  assert.ok(run.includes('docker-compose.host.yml'), 'host overlay (.env.api.prod) too');
  assert.match(run[run.indexOf('--name') + 1], /^rootmail-canary-api-\d+$/);
  const published = run.filter((x, i) => run[i - 1] === '-p' && x.includes(':'));
  assert.deepEqual(published, ['127.0.0.1:4100:4000'], 'only its own loopback port; never 4000 on the host');
  for (const f of ['--service-ports', '--use-aliases', '--network', '--network-alias']) assert.equal(run.includes(f), false, f);
  for (const c of calls.filter((c) => c.includes('up'))) assert.equal(project(c), 'rootmail', 'prod swaps stay in the prod project');
  for (const c of calls.filter((c) => c.includes('down'))) assert.equal(project(c), 'rootmail-canary', 'teardown only touches the canary project');
  assert.ok(calls.some((c) => c.includes('down')), 'canary network removed');
}

test('refuses any recipient outside the hard allowlist before touching docker or the network', () => {
  for (const to of ['someone@example.com', 'admin@rootmail.io.evil.test', 'nnamani.odinakarobert+x@gmail.com', '']) {
    const r = run('healthy', to);
    assert.equal(r.status, 2, to);
    assert.match(r.stderr, /Refusing to send anywhere else/);
    assert.equal(r.docker, ''); assert.equal(r.curl, '');
  }
});

test('healthy: canary on 127.0.0.1, smoke, swap api then worker, rollback printed, no secrets', () => {
  const r = run('healthy');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.api, 'new'); assert.equal(r.worker, 'new'); assert.equal(r.canary, false);
  assert.match(r.docker, /"run","-d","--no-deps","--name","rootmail-canary-api-\d+","-p","127\.0\.0\.1:4100:4000","api"/);
  assert.match(r.docker, /docker-compose\.host\.yml/);
  isolation(r);
  assert.match(r.stdout, new RegExp(`TAG=${prev} \\./deploy-host\\.sh api`));
  assert.match(r.stdout, /Inbound reply check/);
  for (const out of [r.stdout, r.stderr, r.docker, r.curl]) assert.equal(out.includes(key), false);
  for (const call of r.curl.trim().split('\n').map(JSON.parse)) {
    const data = call[call.indexOf('--data') + 1] ?? '';
    if (call.includes('--data')) assert.match(data, /"(to|email)":"admin@rootmail\.io"/);
  }
});

for (const scenario of ['canary-unhealthy', 'send-fails']) {
  test(`${scenario}: canary torn down, prod untouched, non-zero with logs`, () => {
    const r = run(scenario);
    assert.equal(r.status, 1);
    assert.equal(r.api, 'old'); assert.equal(r.worker, 'old'); assert.equal(r.canary, false);
    assert.doesNotMatch(r.docker, /force-recreate/);
    isolation(r);
    assert.match(r.stderr, /canary log line/);
  });
}

test('worker log check fails: worker rolled back automatically, api rollback printed', () => {
  const r = run('worker-log-error');
  assert.equal(r.status, 1);
  assert.equal(r.api, 'new'); assert.equal(r.worker, 'old');
  assert.match(r.stderr, new RegExp(`Rolling the worker back to ${prev}`));
  assert.doesNotMatch(r.stderr, /URGENT/);
  assert.match(r.stderr, new RegExp(`TAG=${prev} \\./deploy-host\\.sh api`));
});

// Keyless (copy-only) deploys: health-only canary, sends skipped loudly.
const curlCalls = (r) => r.curl.trim().split('\n').filter(Boolean).map(JSON.parse);

test('key unset, healthy: health-only canary, both sends skipped, swaps done, exit 0', () => {
  const r = run('healthy', 'admin@rootmail.io', false);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.api, 'new'); assert.equal(r.worker, 'new'); assert.equal(r.canary, false);
  isolation(r);
  const calls = curlCalls(r);
  assert.equal(calls.some((c) => c.at(-1).endsWith('/v1/messages')), false, 'no test send');
  assert.equal(calls.some((c) => c.includes('-H') && c.some((x) => x.startsWith('@'))), false, 'no auth header');
  assert.ok(calls.some((c) => c.at(-1) === 'http://127.0.0.1:4100/v1/beta/status'));
  assert.ok(calls.some((c) => c.at(-1) === 'http://127.0.0.1:4100/v1/auth/signup'));
  assert.match(r.stderr, /SKIPPED \(canary api\): test send, delivery event and tracking checks \(no CANARY_API_KEY\)/);
  assert.match(r.stderr, /SKIPPED \(worker\)/);
  assert.match(r.stderr, /manual inbound\/send check/);
  assert.match(r.stderr + r.stdout, /\[canary\] beta status ok \(seats_left=8\)/);
  assert.match(r.stdout, /HEALTH-ONLY/);
  assert.match(r.stdout, new RegExp(`TAG=${prev} \\./deploy-host\\.sh api`));
});

test('key unset, canary unhealthy: torn down, prod untouched, non-zero', () => {
  const r = run('canary-unhealthy', 'admin@rootmail.io', false);
  assert.equal(r.status, 1);
  assert.equal(r.api, 'old'); assert.equal(r.worker, 'old'); assert.equal(r.canary, false);
  isolation(r);
  assert.match(r.stderr, /canary log line/);
  assert.doesNotMatch(r.stderr, /SKIPPED/);
});

test('key unset still enforces the hard allowlist', () => {
  const r = run('healthy', 'someone@example.com', false);
  assert.equal(r.status, 2);
  assert.equal(r.docker, ''); assert.equal(r.curl, '');
});

test('key set: no keyless probe or skip banner (behaviour unchanged)', () => {
  const r = run('healthy');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(curlCalls(r).some((c) => c.at(-1).endsWith('/v1/beta/status')), false);
  assert.doesNotMatch(r.stderr + r.stdout, /SKIPPED|HEALTH-ONLY/);
  assert.equal(curlCalls(r).filter((c) => c.at(-1).endsWith('/v1/messages')).length, 2, 'canary + worker sends');
});

// CANARY_KEY=mint: the hands-off mode the deploy workflow uses.
const SIM = 'delivered@test.rootmail.dev';
const minted = 'rm_live_MINTED_secret_value';

test('mint: key minted in the new image, both sends to the simulator, revoked and 401-checked, secret never shown', () => {
  const r = run('healthy', SIM, false, { CANARY_KEY: 'mint' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.api, 'new'); assert.equal(r.worker, 'new'); assert.equal(r.canary, false);
  isolation(r);
  assert.equal(r.revoked, 'key_minted1');
  const calls = curlCalls(r);
  assert.equal(calls.filter((c) => c.at(-1).endsWith('/v1/messages')).length, 2, 'canary + worker sends');
  for (const c of calls.filter((c) => c.includes('--data'))) {
    const data = c[c.indexOf('--data') + 1];
    if (c.at(-1).endsWith('/v1/messages')) assert.match(data, /"to":"delivered@test\.rootmail\.dev"/);
    if (c.at(-1).endsWith('/v1/auth/signup')) assert.match(data, /not-an-address/, 'signup probe creates nothing');
  }
  assert.ok(calls.some((c) => c.at(-1).endsWith('/v1/messages?limit=1')), 'revocation verified against prod');
  assert.match(r.stderr, /canary key key_minted1 revoked; the prod API rejects it \(401\)/);
  assert.match(r.stdout, /SES mailbox simulator/);
  assert.doesNotMatch(r.stdout, /Inbound reply check/);
  for (const out of [r.stdout, r.stderr, r.docker, r.curl]) assert.equal(out.includes(minted), false, 'minted key never printed or on a command line');
});

test('mint: a failed canary still revokes the key, prod untouched', () => {
  const r = run('send-fails', SIM, false, { CANARY_KEY: 'mint' });
  assert.equal(r.status, 1);
  assert.equal(r.api, 'old'); assert.equal(r.worker, 'old');
  assert.equal(r.revoked, 'key_minted1');
  assert.match(r.stderr, /revoked; the prod API rejects it/);
});

test('mint: a key that still answers after revoke fails the run loudly', () => {
  const r = run('key-still-live', SIM, false, { CANARY_KEY: 'mint' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /URGENT: canary key key_minted1 still answers HTTP 200/);
});

test('mint: refuses any recipient but the simulator, and refuses a supplied key too', () => {
  let r = run('healthy', 'admin@rootmail.io', false, { CANARY_KEY: 'mint' });
  assert.equal(r.status, 2); assert.match(r.stderr, /sends only to the SES simulator/); assert.equal(r.docker, '');
  r = run('healthy', SIM, true, { CANARY_KEY: 'mint' });
  assert.equal(r.status, 2); assert.match(r.stderr, /not both/); assert.equal(r.docker, '');
  r = run('healthy', SIM, false, { CANARY_KEY: 'yes' });
  assert.equal(r.status, 2); assert.equal(r.docker, '');
});

test('mint: a failed mint stops before the canary starts, prod untouched', () => {
  const r = run('mint-fails', SIM, false, { CANARY_KEY: 'mint' });
  assert.equal(r.status, 1);
  assert.equal(r.api, 'old'); assert.equal(r.worker, 'old'); assert.equal(r.canary, false);
  assert.match(r.stderr, /Could not mint the canary key/);
  assert.equal(r.revoked, '');
});

// The stranger check: only in mint mode, only while signup is open.
const session = 'rms_SECRET_session_value';

test('mint + open signup: stranger check signs up, follows the email link, opens the dashboard, sends, deletes', () => {
  const r = run('open', SIM, false, { CANARY_KEY: 'mint' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.api, 'new'); assert.equal(r.worker, 'new');
  assert.match(r.stderr, /stranger check: signed up with no invite code/);
  assert.match(r.stderr, /verification email sent and its link confirmed the address/);
  assert.match(r.stderr, /the dashboard opens for the new account \(lands on onboarding\)/);
  assert.match(r.stderr, /first send msg_1 delivered/);
  assert.match(r.stderr, /the plan has room for clients; paid plans are closed/);
  assert.match(r.stderr, /stranger check passed/);
  assert.doesNotMatch(r.signupBody, /invite_code/, 'no invite code');
  assert.match(r.signupBody, /"email":"success\+signup-probe-\d{14}-[0-9a-f]{8}@simulator\.amazonses\.com"/);
  const calls = curlCalls(r);
  const del = calls.find((c) => c.includes('DELETE') && c.at(-1).endsWith('/v1/account'));
  assert.ok(del, 'account deleted through the API');
  assert.equal(r.probeDeleted, '', 'no clean-up needed when the API deleted it');
  assert.ok(calls.some((c) => c.at(-1) === 'https://app.rootmail.io/verify-email?token=tok_abc123'), 'opens the email link on the dashboard');
  const pw = (r.signupBody.match(/"password":"([^"]+)"/) || [])[1];
  assert.ok(pw && pw.length >= 30);
  for (const out of [r.stdout, r.stderr, r.docker, r.curl]) {
    assert.equal(out.includes(pw), false, 'password never shown or on a command line');
    assert.equal(out.includes(session), false, 'session token never shown or on a command line');
  }
});

test('mint + signup closed: stranger check skipped, nothing created', () => {
  const r = run('healthy', SIM, false, { CANARY_KEY: 'mint' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /stranger check skipped: signup needs an invite code/);
  assert.equal(r.probe, '');
});

for (const scenario of ['open-no-mail', 'open-dashboard-down', 'open-no-clients', 'open-clients-locked', 'open-delete-fails']) {
  test(`mint + ${scenario}: release stops before the swap and the probe account is removed`, () => {
    const r = run(scenario, SIM, false, { CANARY_KEY: 'mint' });
    assert.equal(r.status, 1);
    assert.equal(r.api, 'old'); assert.equal(r.worker, 'old'); assert.equal(r.canary, false);
    assert.equal(r.probeDeleted, 'success+signup-probe-20261222140000-abcdef01@simulator.amazonses.com');
    assert.equal(r.revoked, 'key_minted1');
    assert.doesNotMatch(r.stderr, /URGENT/);
  });
}
