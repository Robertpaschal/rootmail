import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('./prod-sizing-preflight.sh', import.meta.url));
const docker = '#!/usr/bin/env bash\n' + [
  'case "$1" in',
  'ps) [[ "$*" == "ps --filter label=com.docker.compose.project=rootmail --format {{.ID}}" ]] || exit 88',
  '  n=$(cat "$STATE" 2>/dev/null || echo 0); n=$((n+1)); echo "$n" > "$STATE"',
  '  [[ "$SCENARIO" == docker-error ]] && exit 3',
  '  [[ "$SCENARIO" == boot && "$n" == 1 ]] && exit 0',
  '  if [[ "$SCENARIO" == oom && "$n" == 3 ]]; then',
  '    printf "pswpin 0\\npswpout 0\\noom_kill 1\\n" > "$ROOTMAIL_SIZING_PROC_ROOT/vmstat"',
  '  fi',
  "  printf '000000000001\\n000000000002\\n000000000003\\n000000000004\\n000000000005\\n000000000006\\n';;",
  'inspect) n=$(cat "$STATE"); i=0',
  '  for svc in api worker marketing developers dashboard admin; do',
  '    i=$((i+1)); id=$i; count=0',
  '    [[ "$svc" == api && "$SCENARIO" == deploy && "$n" -ge 3 ]] && id=8',
  '    [[ "$svc" == worker && "$SCENARIO" == restart && "$n" -ge 3 ]] && count=1',
  "    printf '%s %012d running healthy false %s\\n' \"$svc\" \"$id\" \"$count\"",
  '  done;;',
  '*) exit 88;;',
  'esac',
].join('\n');

function run(scenario, args, {total = 1960, available = 600} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sizing-evidence-'));
  try {
    mkdirSync(join(dir, 'pressure'));
    mkdirSync(join(dir, 'bin'));
    writeFileSync(join(dir, 'uptime'), '20.0 70.0\n');
    writeFileSync(join(dir, 'meminfo'), 'MemTotal: ' + total * 1024 + ' kB\nMemAvailable: ' + available * 1024 + ' kB\n');
    writeFileSync(join(dir, 'vmstat'), 'pswpin 0\npswpout 0\noom_kill 0\n');
    writeFileSync(join(dir, 'pressure/memory'), 'full avg10=0.00 avg60=0.00 avg300=0.00 total=0\n');
    // Advance Bash's monotonic elapsed counter, rather than wait five minutes in CI.
    writeFileSync(join(dir, 'bash-env'), 'sleep() { SECONDS=$((SECONDS+75)); }\n');
    for (const [name, contents] of [['docker', docker], ['timeout', '#!/usr/bin/env bash\nshift; exec "$@"\n']]) {
      const path = join(dir, 'bin', name);
      writeFileSync(path, contents);
      chmodSync(path, 0o755);
    }
    return spawnSync('bash', [script, ...args], {encoding:'utf8', timeout:8000, env:{
      ...process.env, PATH: join(dir, 'bin') + ':' + process.env.PATH,
      BASH_ENV:join(dir,'bash-env'), STATE:join(dir,'state'), SCENARIO:scenario, ROOTMAIL_SIZING_PROC_ROOT:dir,
    }});
  } finally { rmSync(dir, {recursive:true, force:true}); }
}

for (const [scenario, phase] of [['steady','steady'], ['boot','boot'], ['deploy','deploy']]) {
  test('passes a healthy candidate ' + phase + ' capture', () => {
    const r = run(scenario, ['--phase', phase, '--gate']);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.stdout, /PASS: this candidate observation window passed/);
  });
}
for (const [scenario, phase, metrics, reason] of [
  ['steady','boot',{},/start within two minutes/],
  ['steady','deploy',{},/no container transition/],
  ['steady','steady',{total:3824,available:2410},/not the expected 2 GiB candidate/],
  ['steady','steady',{available:470},/512 MiB reserve/],
  ['oom','steady',{},/swap, OOM, restarts/],
  ['restart','steady',{},/container_restart=1/],
  ['docker-error','steady',{},/failed Docker samples/],
]) {
  test('holds for ' + scenario + ' in ' + phase + ' with ' + JSON.stringify(metrics), () => {
    const r = run(scenario, ['--phase',phase,'--gate'], metrics);
    assert.equal(r.status, 1, r.stderr + r.stdout);
    assert.match(r.stdout, reason);
  });
}
test('does not present report-only on current host as a pass', () => {
  const r = run('steady', ['--seconds','1','--interval','1'], {total:3824,available:2410});
  assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/max_observed_nonavailable_mib=1414/);
  assert.match(r.stdout,/OBSERVED only/);
  assert.doesNotMatch(r.stdout,/PASS:/);
});
test('rejects invalid sampling settings', () => {
  const r=run('steady',['--interval','40']);
  assert.equal(r.status,2,r.stderr);
});
