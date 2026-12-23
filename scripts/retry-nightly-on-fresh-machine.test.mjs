// The nightly is repeated once, and only when the web host never answered its machine. Shapes copied from the real
// run 51232906186 (23.12.2026), including GitHub's masking of the word "staging" in the step name.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { ALIVE_STEP, NIGHTLY_JOB, hostNeverAnswered, inTheWay, notAHostDrop, retryNightly } from './retry-nightly-on-fresh-machine.mjs'

const RUN = { id: 51232906186, event: 'schedule', head_branch: 'main', status: 'completed', conclusion: 'failure', run_attempt: 1, workflow_id: 283505569 }
const ALIVE = 'Verify *** is alive (catches .htaccess errors)'
const jobsWith = (steps, extra = []) => [
  { id: 1, name: 'gate-integration', conclusion: 'success', steps: [] },
  { id: 2, name: 'gate-e2e', conclusion: 'failure', steps: [{ name: 'Set up job', conclusion: 'success' }, ...steps.map((name) => ({ name, conclusion: 'failure' }))] },
  { id: 3, name: 'deploy', conclusion: 'skipped', steps: [] },
  ...extra,
]
const JOBS = jobsWith([ALIVE])
// The step's own source is echoed into the log first; it must never count as a try.
const ECHO = '\u001b[36;1m  echo "::warning::Staging check attempt $i/6 got HTTP $STATUS - retrying in 15s..."\u001b[0m\n'
const line = (number, code, total = 6) => `2026-12-23T02:59:43.9443637Z ##[warning]Staging check attempt ${number}/${total} got HTTP ${code} - retrying in 15s...`
const logOf = (codes) => ECHO + codes.map((code, i) => line(i + 1, code)).join('\n')
const SILENT = logOf(Array(6).fill('000000'))

test('the log counts only when all six tries got no answer at all', () => {
  assert.equal(hostNeverAnswered(SILENT), true)
  assert.equal(hostNeverAnswered(logOf(Array(6).fill('000'))), true)
  assert.equal(hostNeverAnswered(logOf(['000000', '000000', '500', '000000', '000000', '000000'])), false, 'one real answer')
  assert.equal(hostNeverAnswered(logOf(Array(6).fill('401'))), false, 'a refused password')
  assert.equal(hostNeverAnswered(logOf(Array(5).fill('000000'))), false, 'a log cut short')
  assert.equal(hostNeverAnswered([1, 2, 4, 4, 5, 6].map((n) => line(n, '000')).join('\n')), false, 'try 3 missing, 4 twice')
  assert.equal(hostNeverAnswered([1, 2, 3, 4, 5, 6].map((n) => line(n, '000', n === 6 ? 7 : 6)).join('\n')), false, 'two totals')
  assert.equal(hostNeverAnswered(ECHO), false, 'only the echoed source')
  assert.equal(hostNeverAnswered(''), false)
})

test('only a first-attempt nightly of main that failed at that one check qualifies', () => {
  assert.equal(notAHostDrop(RUN, JOBS), null)
  assert.equal(notAHostDrop(RUN, jobsWith(['Verify staging is alive (catches .htaccess errors)'])), null, 'unmasked name')
  for (const [change, why] of [
    [{ event: 'push' }, /not the nightly/],
    [{ event: 'workflow_dispatch' }, /not the nightly/],
    [{ head_branch: 'feature' }, /not on main/],
    [{ status: 'in_progress', conclusion: null }, /not failed/],
    [{ conclusion: 'cancelled' }, /not failed/],
    [{ run_attempt: 2 }, /attempt 2/],
  ]) assert.match(notAHostDrop({ ...RUN, ...change }, JOBS), why)
  assert.match(notAHostDrop(RUN, jobsWith(['Run staging E2E tests'])), /not only at the check/)
  assert.match(notAHostDrop(RUN, jobsWith([ALIVE, 'Upload test results'])), /not only at the check/)
  assert.match(notAHostDrop(RUN, jobsWith([])), /not only at the check/)
  for (const conclusion of ['failure', 'cancelled', 'timed_out']) {
    assert.match(notAHostDrop(RUN, jobsWith([ALIVE], [{ id: 4, name: 'gate-security', conclusion, steps: [] }])), /gate-security/)
  }
})

test('a re-run never gets in the way of another Deploy run', () => {
  const me = RUN
  assert.equal(inTheWay(RUN, [me, { id: RUN.id - 1, status: 'completed' }]), null)
  assert.match(inTheWay(RUN, [{ id: RUN.id + 1, status: 'completed' }, me]), /newer/)
  assert.match(inTheWay(RUN, [me, { id: RUN.id - 1, status: 'in_progress' }]), /in_progress/)
  assert.match(inTheWay(RUN, []), /does not contain/)
  assert.match(inTheWay(RUN, [{ ...RUN, run_attempt: 2, status: 'in_progress', conclusion: null }]), /attempt 2, in_progress/)
  assert.match(inTheWay(RUN, [{ ...RUN, run_attempt: 2 }]), /attempt 2, completed\/failure/)
})

/** A GitHub that answers from fixtures and records what was sent. */
function fakeGitHub({ log = SILENT, second = RUN, runs = [RUN] } = {}) {
  const sent = []
  let reads = 0
  const api = async (path, { method = 'GET' } = {}) => {
    if (method !== 'GET') { sent.push(`${method} ${path}`); return '' }
    if (path === `actions/runs/${RUN.id}`) return reads++ === 0 ? RUN : second
    if (path.startsWith(`actions/runs/${RUN.id}/jobs`)) return { jobs: JOBS }
    if (path === 'actions/jobs/2/logs') return log
    if (path.startsWith(`actions/workflows/${RUN.workflow_id}/runs`)) return { workflow_runs: runs }
    throw new Error(`unexpected read ${path}`)
  }
  return { api, sent }
}

test('the real case of 23.12.2026 is sent again, exactly once, failed jobs only', async () => {
  const { api, sent } = fakeGitHub()
  assert.equal((await retryNightly(RUN.id, api)).rerun, true)
  assert.deepEqual(sent, [`POST actions/runs/${RUN.id}/rerun-failed-jobs`])
})

test('nothing is sent when anything speaks against it, or a read fails', async () => {
  for (const world of [
    { log: logOf(Array(6).fill('500')) },
    { second: { ...RUN, run_attempt: 2, status: 'queued', conclusion: null } }, // a person was faster
    { runs: [{ id: RUN.id + 5, status: 'queued' }, RUN] },
    { runs: [{ ...RUN, run_attempt: 2, status: 'in_progress', conclusion: null }] }, // the two last reads disagree
    { runs: [{ ...RUN, run_attempt: 2 }] }, // a person's re-run has already failed too
    { runs: [] },
  ]) {
    const { api, sent } = fakeGitHub(world)
    assert.equal((await retryNightly(RUN.id, api)).rerun, false)
    assert.deepEqual(sent, [])
  }
  const { sent } = fakeGitHub()
  await assert.rejects(retryNightly(RUN.id, async () => { throw new Error('GET answered 502') }), /502/)
  assert.deepEqual(sent, [])
})

test('deploy.yml and retry-nightly.yml still say what this script reads', () => {
  const read = (name) => readFileSync(new URL('../.github/workflows/' + name, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const jobsOf = (text) => text.split(/\n(?= {2}[\w-]+:\n)/)
  const deploy = jobsOf(read('deploy.yml'))
  const jobNamed = (name) => deploy.find((part) => part.startsWith('  ' + name + ':\n'))
  const nightly = jobNamed(NIGHTLY_JOB)
  assert.ok(nightly, 'deploy.yml has no job ' + NIGHTLY_JOB)
  const names = [...nightly.matchAll(/^ {6}- name: (.+)$/gm)].map((match) => match[1].trim())
  assert.equal(names.filter((name) => ALIVE_STEP.test(name)).length, 1)
  assert.ok(nightly.includes('echo "::warning::Staging check attempt $i/6 got HTTP $STATUS - retrying in 15s..."'))
  // The nightly must stay the lane that deploys nothing: that is why repeating it is safe.
  assert.match(jobNamed('deploy-staging'), /\n {4}if: github\.event_name == 'push'\n/)
  assert.match(jobNamed('deploy'), /\n {4}if: github\.event_name == 'workflow_dispatch' && /)
  const retry = read('retry-nightly.yml')
  assert.match(retry, /workflow_run\.event == 'schedule'/)
  assert.match(retry, /run: node scripts\/retry-nightly-on-fresh-machine\.mjs/)
})
