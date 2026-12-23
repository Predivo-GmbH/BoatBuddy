// Run the nightly's failed E2E job once more, on a fresh GitHub machine, when the web host did not answer the first one.
//
// WHY. Since 17.12.2026 the web host (Metanet) now and then does not answer some of GitHub's machines at all, while the
// next machine connects at once. BoatBuddy is public and must use GitHub's machines (SR-SUP-08). The nightly drew such
// a machine on 19.12 (run 50434655672, green on attempt 3) and on 23.12 (run 51232906186): gate-e2e got HTTP 000 six
// times from a staging site that was up. Trying again on the SAME machine never helps; a re-run draws another one.
//
// ONLY THE NIGHTLY. It deploys nothing (deploy-staging and deploy are skipped on a schedule), so a re-run cannot put an
// older commit on a site. Staging deploys and production releases are not touched here: for them that ordering has to be
// decided inside deploy.yml first (the review on pull request 64).
//
// ONCE. Only attempt 1 is ever repeated. A host that is really down fails attempt 2 as well, and that red stays.
import { pathToFileURL } from 'node:url'

export const NIGHTLY_JOB = 'gate-e2e'
// GitHub masks the word "staging" even in step names (it is a secret's value), so the API answers "Verify *** is alive".
export const ALIVE_STEP = /^Verify \S+ is alive \(catches \.htaccess errors\)$/
const ATTEMPT_LINE = /##\[warning\]Staging check attempt (\d+)\/(\d+) got HTTP (\d+) /g

/** True only when the log holds each of the step's tries exactly once, in order, and none got an HTTP answer (000). */
export function hostNeverAnswered(log) {
  const tries = [...String(log).matchAll(ATTEMPT_LINE)]
  return tries.length > 0 && tries.every(([, number, total, code], index) =>
    Number(number) === index + 1 && Number(total) === tries.length && /^0+$/.test(code))
}

/** Why this run is not a nightly that failed only because its machine got no answer; null when it is one. */
export function notAHostDrop(run, jobs) {
  if (run.event !== 'schedule') return `it is a ${run.event} run, not the nightly`
  if (run.head_branch !== 'main') return `it ran on ${run.head_branch}, not on main`
  if (run.status !== 'completed' || run.conclusion !== 'failure') return `it is ${run.status}/${run.conclusion}, not failed`
  if (run.run_attempt !== 1) return `it is attempt ${run.run_attempt}, and only the first attempt is repeated`
  const bad = jobs.filter((job) => !['success', 'skipped'].includes(job.conclusion))
  if (bad.length !== 1 || bad[0].name !== NIGHTLY_JOB) {
    return `the jobs that did not pass are [${bad.map((job) => job.name).join(', ')}], not only ${NIGHTLY_JOB}`
  }
  const steps = (bad[0].steps ?? []).filter((step) => step.conclusion === 'failure').map((step) => step.name)
  if (steps.length !== 1 || !ALIVE_STEP.test(steps[0])) {
    return `${NIGHTLY_JOB} failed at [${steps.join(', ')}], not only at the check that staging answers`
  }
  return null
}

/**
 * Why a re-run would get in the way of another Deploy run; null when it would not. The nightly shares its queue with
 * staging deploys, and GitHub keeps one waiting run per queue: a re-run sent while one runs and one waits would push the
 * waiting deploy out. A newer run may also have changed the staging site this commit's tests were written for.
 * Fails closed: the list must show the run itself as the same failed first attempt. If it is missing, or somebody has
 * just started it again, nothing is sent.
 */
export function inTheWay(run, recentRuns) {
  const listed = recentRuns.find((other) => other.id === run.id)
  if (!listed) return 'the list of Deploy runs does not contain this run'
  if (listed.status !== 'completed' || listed.conclusion !== 'failure' || listed.run_attempt !== 1) {
    return `the list of Deploy runs shows it as attempt ${listed.run_attempt}, ${listed.status}/${listed.conclusion}`
  }
  const newer = recentRuns.find((other) => other.id > run.id)
  if (newer) return `a newer Deploy run exists (${newer.id})`
  const going = recentRuns.find((other) => other.id !== run.id && other.status !== 'completed')
  if (going) return `another Deploy run is ${going.status} (${going.id})`
  return null
}

/** Decide, and send the re-run when every check holds. `api(path, {method, text})` talks to GitHub for one repository. */
export async function retryNightly(runId, api) {
  const run = await api(`actions/runs/${runId}`)
  const { jobs } = await api(`actions/runs/${runId}/jobs?filter=latest&per_page=100`)
  const other = notAHostDrop(run, jobs)
  if (other) return { rerun: false, why: other }

  const job = jobs.find((candidate) => candidate.name === NIGHTLY_JOB)
  const log = await api(`actions/jobs/${job.id}/logs`, { text: true })
  if (!hostNeverAnswered(log)) return { rerun: false, why: 'staging gave this machine an answer, so this is a real finding' }

  // Last, right before sending: the attempt and the queue are read again, so nothing older than a second decides.
  const [now, recent] = await Promise.all([
    api(`actions/runs/${runId}`),
    api(`actions/workflows/${run.workflow_id}/runs?per_page=100`),
  ])
  const late = notAHostDrop(now, jobs) ?? inTheWay(now, recent.workflow_runs)
  if (late) return { rerun: false, why: late }

  await api(`actions/runs/${runId}/rerun-failed-jobs`, { method: 'POST', text: true })
  return { rerun: true, why: `the web host never answered the machine ${NIGHTLY_JOB} ran on` }
}

function githubApi(repo, token) {
  return async (path, { method = 'GET', text = false } = {}) => {
    const response = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(60_000),
    })
    if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}`)
    return text ? response.text() : response.json()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GH_TOKEN, GITHUB_REPOSITORY, RUN_ID } = process.env
  if (!GH_TOKEN || !GITHUB_REPOSITORY || !/^\d+$/.test(RUN_ID ?? '')) throw new Error('GH_TOKEN, GITHUB_REPOSITORY and RUN_ID are required')
  const { rerun, why } = await retryNightly(Number(RUN_ID), githubApi(GITHUB_REPOSITORY, GH_TOKEN))
  console.log(rerun
    ? `::notice::Nightly ${RUN_ID} runs again on a fresh machine: ${why}.`
    : `Nightly ${RUN_ID} is left as it is: ${why}.`)
}
