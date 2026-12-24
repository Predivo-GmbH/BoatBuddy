import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test, expect, type Page } from '@playwright/test'
import { reportedInTime, TRIES } from '../reported-in-time'

// Proves the helper the staging release test leans on (e2e/staging/error-notice.spec.ts), offline and
// against the real sign-in screen: a slow report is tried again, a broken one is never excused.
type Answer = 'silent' | { status: number, json: object } | { goesTo: string }
const STORED: Answer = { status: 200, json: { reference: 'E-ABCDEF' } }
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }

/** The offline sign-in screen. Report number n gets answers[n]; the last answer repeats. */
async function brokenSignIn(page: Page, answers: Answer[]) {
  let reports = 0
  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === 'http://127.0.0.1:4178') return route.continue()
    if (url.origin !== 'http://127.0.0.1:59999') return route.abort()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    if (url.pathname.endsWith('/member-session')) return route.fulfill({ status: 503, headers: CORS, json: { error: 'planted' } })
    if (!url.pathname.endsWith('/report-client-error')) return route.fulfill({ status: 404, headers: CORS, json: {} })
    const answer = answers[Math.min(reports++, answers.length - 1)]
    // Silent: never answered, so the app itself gives up after its 4 s.
    if (answer === 'silent') return
    if ('goesTo' in answer) return route.continue({ url: answer.goesTo })
    await route.fulfill({ status: answer.status, headers: CORS, json: answer.json })
  })
  await page.goto('/dashboard')
  await page.getByLabel('Passwort').fill('offline-only fixture password')
  return { press: () => page.getByRole('button', { name: 'Weiter' }).click(), reports: () => reports }
}

test('a report that is answered in time needs one try', async ({ page }) => {
  const screen = await brokenSignIn(page, [STORED])
  await reportedInTime(page, screen.press)
  expect(screen.reports()).toBe(1)
})

test('a report without an answer is tried again, and the next one counts', async ({ page }) => {
  const screen = await brokenSignIn(page, ['silent', STORED])
  await reportedInTime(page, screen.press)
  expect(screen.reports()).toBe(2)
  await expect(page.getByRole('alert')).toContainText('Referenz: E-ABCDEF')
})

test('an answer that starts and then stalls counts as no answer', async ({ page }) => {
  let stalled = 0
  const server = createServer((_request, response) => {
    stalled++
    response.writeHead(200, { ...CORS, 'content-type': 'application/json' })
    response.write('{"refer')
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const goesTo = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
    const screen = await brokenSignIn(page, [{ goesTo }, STORED])
    await reportedInTime(page, screen.press)
    expect(stalled).toBe(1)
    expect(screen.reports()).toBe(2)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

test('a report that is never answered fails after the last try', async ({ page }) => {
  const screen = await brokenSignIn(page, ['silent'])
  await expect(reportedInTime(page, screen.press)).rejects.toThrow(/no answer within the app's 4 s/)
  expect(screen.reports()).toBe(TRIES)
})

test('an error answer fails at once and is never tried again', async ({ page }) => {
  const screen = await brokenSignIn(page, [{ status: 503, json: { error: 'Report not stored' } }, STORED])
  await expect(reportedInTime(page, screen.press)).rejects.toThrow(/answered, and the screen could not use the answer/)
  expect(screen.reports()).toBe(1)
})

test('a 200 without a reference fails at once and is never tried again', async ({ page }) => {
  const screen = await brokenSignIn(page, [{ status: 200, json: { stored: true } }, STORED])
  await expect(reportedInTime(page, screen.press)).rejects.toThrow(/answered, and the screen could not use the answer/)
  expect(screen.reports()).toBe(1)
})
