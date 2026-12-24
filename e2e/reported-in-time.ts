import { expect, type Page, type Request } from '@playwright/test'

// The app waits 4 s for the error report. When no answer comes in that time it shows the pre-filled
// mail instead, which is right: it must never claim a report it did not get. On a release the staging
// database is busy (the staging gates run beside the staging suite), and on 24.12.2026 a report that
// took longer than 4 s stopped release run 51501213196, twice in a row. So when the report got NO
// answer the same step is done again, as a person would, three times at most. An answer the screen
// could not use (an error, or a 200 without a reference) is a real fault and fails at once.
export const TRIES = 3

/**
 * The status a report was answered with; null when no answer, or only the start of one, arrived.
 * Asked once the screen shows its final notice, so a complete answer is already here. The wait is
 * bounded because Playwright can wait for ever on a body the browser gave up on.
 */
function answerTo(report: Request): Promise<number | null> {
  const complete = async () => {
    const response = await report.response()
    if (!response) return null
    if (response.status() !== 200) return response.status()
    return await response.finished() === null ? 200 : null
  }
  return Promise.race([complete(), new Promise<null>(resolve => setTimeout(() => resolve(null), 2000))])
}

/** Does `step` until the screen shows the reference of a stored report. Tested in e2e/local/reported-in-time.spec.ts. */
export async function reportedInTime(page: Page, step: () => Promise<unknown>) {
  let reports: Request[] = []
  page.on('request', r => {
    if (r.url().endsWith('/functions/v1/report-client-error') && r.method() === 'POST') reports.push(r)
  })
  const final = page.locator('[data-server-error="notified"], [data-server-error="fallback"]')
  for (let attempt = 1; ; attempt++) {
    reports = []
    await step()
    await expect(final).toBeVisible({ timeout: 20_000 })
    const shown = await final.getAttribute('data-server-error')
    const answers = await Promise.all(reports.map(answerTo))
    if (shown === 'notified') {
      expect(answers, 'the screen shows a reference, but not from exactly one report answered with 200').toEqual([200])
      return
    }
    expect(answers, 'report-client-error answered, and the screen could not use the answer').toEqual([null])
    expect(attempt, `report-client-error gave no answer within the app's 4 s, ${TRIES} times in a row`).toBeLessThan(TRIES)
    console.log(`error report: no answer within 4 s (try ${attempt} of ${TRIES}), doing the step again`)
  }
}
