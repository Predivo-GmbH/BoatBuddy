// The nightly moves to a fresh GitHub machine when the web host never answered the first one, and only then.
// The check itself is taken out of deploy.yml and really run in bash, with a curl and a sleep that are stand-ins.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const deploy = fs.readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n')

/** One job's text without its comments. */
function job(name) {
  const after = deploy.split(`\n  ${name}:\n`)
  assert.equal(after.length, 2, `deploy.yml must have exactly one job ${name}`)
  return after[1].split(/\n {2}[\w-]+:\n/)[0].replace(/^\s*#.*\n/gm, '')
}

/** The shell script of the step "Verify staging is alive", as GitHub would run it. */
function aliveScript() {
  const step = job('gate-e2e').split(/\n(?= {6}- )/).find((part) => part.includes('- name: Verify staging is alive'))
  assert.ok(step, 'gate-e2e has no step "Verify staging is alive"')
  assert.match(step, /\n {8}id: alive\n/)
  const [, body] = step.split('\n        run: |\n')
  return body.split('\n').map((line) => line.slice(10)).join('\n').replace(/\$\{\{[^}]*\}\}/g, 'x')
}

/** Run it: `codes` are what curl prints per try; a code of "000" also makes curl fail, as the real one does. */
function run(codes, follows) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alive-'))
  try {
    const stubs = [
      'n=0',
      'sleep() { :; }',
      'curl() { local c; read -r c < codes; tail -n +2 codes > rest; mv rest codes; printf %s "$c"; [ "$c" != 000 ]; }',
    ].join('\n')
    fs.writeFileSync(path.join(dir, 'codes'), codes.join('\n') + '\n')
    fs.writeFileSync(path.join(dir, 'output'), '')
    fs.writeFileSync(path.join(dir, 'step.sh'), `${stubs}\n${aliveScript()}`)
    const { status, stdout, stderr } = spawnSync('bash', ['-e', 'step.sh'], {
      cwd: dir, encoding: 'utf8', timeout: 30_000, env: { ...process.env, GITHUB_OUTPUT: 'output', NEXT_MACHINE_FOLLOWS: follows },
    })
    return { status, output: fs.readFileSync(path.join(dir, 'output'), 'utf8').trim(), log: stdout + stderr }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const SILENT = Array(6).fill('000')

test('a host that answers lets the tests run', () => {
  for (const codes of [['200'], ['000', '000', '200']]) {
    const { status, output, log } = run(codes, 'true')
    assert.equal(status, 0, log)
    assert.equal(output, '')
    assert.match(log, /health check passed/)
  }
})

test('no answer at all hands over to the next machine, when there is one', () => {
  const { status, output, log } = run(SILENT, 'true')
  assert.equal(status, 0, log)
  assert.equal(output, 'host_silent=true')
})

test('no answer at all is red on a release and on the last machine', () => {
  const { status, output, log } = run(SILENT, 'false')
  assert.equal(status, 1, log)
  assert.equal(output, '')
  assert.match(log, /::error::The web host did not answer/)
})

test('any real answer keeps the run on its machine: green with a later 200, else red, never handed over', () => {
  const recovered = run(['000', '500', '200'], 'true')
  assert.equal(recovered.status, 0, recovered.log)
  assert.equal(recovered.output, '')
  for (const code of ['500', '401', '403']) {
    for (const codes of [Array(6).fill(code), ['000', '000', code, '000', '000', '000']]) {
      const { status, output, log } = run(codes, 'true')
      assert.equal(status, 1, log)
      assert.equal(output, '')
      assert.match(log, /::error::Staging returned HTTP/)
    }
  }
})

test('only the nightly has spare machines, two of them, and the last one has no successor', () => {
  assert.match(job('gate-e2e'), /\n {6}NEXT_MACHINE_FOLLOWS: \$\{\{ github\.event_name == 'schedule' \}\}\n/)
  // Without this output a silent host would leave the first job green, both spare jobs skipped and no test run.
  assert.ok(job('gate-e2e').includes('\n    outputs:\n      host_silent: ${{ steps.alive.outputs.host_silent }}\n'), 'gate-e2e must export host_silent')
  for (const [name, before, follows] of [
    ['gate-e2e-machine-2', 'gate-e2e', 'true'],
    ['gate-e2e-machine-3', 'gate-e2e-machine-2', 'false'],
  ]) {
    const text = job(name)
    assert.match(text, new RegExp(`^ {4}needs: ${before}\n`))
    assert.ok(text.includes(`\n    if: \${{ !cancelled() && github.event_name == 'schedule' && needs.${before}.outputs.host_silent == 'true' }}\n`), name)
    assert.ok(text.includes(`\n      NEXT_MACHINE_FOLLOWS: '${follows}'\n`), name)
    assert.match(text, /\n {6}group: staging-site-\$\{\{ github\.ref \}\}\n {6}cancel-in-progress: false\n/)
    assert.match(text, /\n {4}steps: \*gate-e2e-steps\n/)
    assert.equal(text.includes('host_silent: ${{ steps.alive.outputs.host_silent }}'), follows === 'true', name)
  }
  assert.doesNotMatch(deploy, /gate-e2e-machine-4/)
  for (const name of ['gate-e2e', 'gate-e2e-machine-2', 'gate-e2e-machine-3']) assert.doesNotMatch(job(name), /continue-on-error/)
})

test('a machine without an answer runs no test, and a release still needs gate-e2e itself', () => {
  const steps = job('gate-e2e').split(/\n(?= {6}- )/)
  const step = (name) => steps.find((part) => part.includes(`- name: ${name}`))
  assert.match(step('Run staging E2E tests'), /\n {8}if: steps\.alive\.outputs\.host_silent != 'true'\n/)
  assert.match(step('Upload test results'), /\n {8}if: always\(\) && steps\.alive\.outputs\.host_silent != 'true'\n/)
  assert.match(job('deploy'), /if: github\.event_name == 'workflow_dispatch' && [^\n]*\n {4}needs: \[main-pr-guard, gate-integration, gate-e2e, gate-security\]\n/)
})
