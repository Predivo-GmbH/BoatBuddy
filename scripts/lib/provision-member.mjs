import { createHash, randomBytes } from 'node:crypto'

export const MEMBER_ID = '07a91df9-55d7-42b4-9944-82f5b88dcf7e'
export const MEMBER_EMAIL = 'members@boatbuddy.invalid'

// Called only after configure-auth's exact release-context guard. Never logs an
// API response, hash, generated password, service key or fetch exception.
// `retry` repeats a temporary fault (5xx or no answer). Only the two member lookups use it: the
// creation is sent once, and a later release finds the member if it was created after all.
export async function provisionMember({ ref, passwordHash, request, fetchImpl, retry = once => once() }) {
  const keys = await request('GET', '/api-keys?reveal=true')
  const key = keys.find(k => k.type === 'secret' && k.api_key)?.api_key ??
    keys.find(k => k.name === 'service_role')?.api_key
  if (!key) throw new Error('Member provisioning: server API key unavailable')
  const temporary = message => Object.assign(new Error(message), { temporary: true })
  const lookup = allowMissing => retry(() => auth('GET', `/${MEMBER_ID}`, undefined, allowMissing))
  async function auth(method, suffix, body, allowMissing = false) {
    let response
    try {
      response = await fetchImpl(`https://${ref}.supabase.co/auth/v1/admin/users${suffix}`, {
        method, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: 'error', signal: AbortSignal.timeout(60_000),
      })
    } catch { throw temporary('Member provisioning: transport failure') }
    if (!response.ok) {
      // Best effort: a body that cannot be cancelled must not hide the status.
      await response.body?.cancel().catch(() => {})
      if (allowMissing && response.status === 404) return null
      const message = `Member provisioning: HTTP ${response.status}`
      throw response.status >= 500 ? temporary(message) : new Error(message)
    }
    let text
    try { text = await response.text() } catch { throw temporary('Member provisioning: transport failure') }
    try { return JSON.parse(text) } catch { throw new Error('Member provisioning: invalid JSON') }
  }
  let user = await lookup(true)
  if (!user) {
    user = await auth('POST', '', {
      id: MEMBER_ID, email: MEMBER_EMAIL, email_confirm: true,
      // A random unused Auth password is unrelated to the existing boat password.
      // The public email/password provider remains disabled.
      password: randomBytes(48).toString('base64url'),
      app_metadata: { boatbuddy_member: true },
    })
  }
  // Do not silently reactivate a revoked identity, change its email or adopt an
  // existing unrelated account. Deliberate revocation must survive releases.
  if (user.id !== MEMBER_ID || user.email !== MEMBER_EMAIL ||
      user.app_metadata?.boatbuddy_member !== true || user.deleted_at ||
      (user.banned_until && Date.parse(user.banned_until) > Date.now())) {
    throw new Error('Member provisioning: identity not verified')
  }
  // The write answers 201 with an empty body; its result is proven by the read-back below.
  await request('POST', '/secrets', [{ name: 'MEMBER_PASSWORD_HASH', value: passwordHash }])
  const secrets = await request('GET', '/secrets')
  // Management API exposes only SHA-256 digests here (CLI's DIGEST column): the secret must be
  // LISTED by name and carry the digest of what was written. Neither is ever printed.
  const expected = createHash('sha256').update(passwordHash).digest('hex')
  if (!Array.isArray(secrets) || !secrets.some(s => s?.name === 'MEMBER_PASSWORD_HASH' && s.value === expected)) {
    throw new Error('Member provisioning: function secret not verified')
  }
  const verified = await lookup(false)
  if (verified.id !== MEMBER_ID || verified.email !== MEMBER_EMAIL || verified.app_metadata?.boatbuddy_member !== true) {
    throw new Error('Member provisioning: identity readback failed')
  }
}
