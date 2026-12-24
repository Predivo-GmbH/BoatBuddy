import { expect, type Page } from '@playwright/test'

// The app waits 4 s for the error report. When no answer comes in that time it shows the pre-filled
// mail instead, which is right: it must never claim a report it did not get. On a release the staging
// database is busy (the staging gates run beside the staging suite), and on 24.12.2026 a report that
// took longer than 4 s stopped release run 51501213196, twice in a row. So when the report got NO
// answer the same step is done again, as a person would, three times at most. Any answer other than
// 200 is a real fault and fails at once.
export const TRIES = 3

/** Does `step` until the screen shows the reference of a stored report. Tested in e2e/local/reported-in-time.spec.ts. */
export async function reportedInTime(page: Page, step: () => Promise<unknown>) {
  const answers: number[] = []
  page.on('response', r => {
    if (r.url().endsWith('/functions/v1/report-client-error') && r.request().method() === 'POST') answers.push(r.status())
  })
  const final = page.locator('[data-server-error="notified"], [data-server-error="fallback"]')
  for (let attempt = 1; ; attempt++) {
    await step()
    await expect(final).toBeVisible({ timeout: 20_000 })
    expect(answers.filter(status => status !== 200), 'report-client-error answered with an error').toEqual([])
    if (await final.getAttribute('data-server-error') === 'notified') break
    expect(attempt, `report-client-error gave no usable answer within the app's 4 s, ${TRIES} times in a row`).toBeLessThan(TRIES)
    console.log(`error report: no answer within 4 s (try ${attempt} of ${TRIES}), doing the step again`)
  }
  expect(answers.at(-1), 'the screen shows a reference, but report-client-error did not answer 200').toBe(200)
}
