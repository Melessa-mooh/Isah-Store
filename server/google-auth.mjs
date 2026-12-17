import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const random = () => randomBytes(32).toString('base64url')
const sessions = new Map()
const attempts = new Map()
const cookie = (req, name) =>
  (req.headers.cookie || '')
    .split('; ')
    .find((s) => s.startsWith(name + '='))
    ?.slice(name.length + 1)
const timer = setInterval(() => {
  for (const map of [sessions, attempts])
    for (const [key, value] of map)
      if (value.expires <= Date.now()) map.delete(key)
}, 60000)
timer.unref()

export function googleAuth(env) {
  const origin = new URL(env.APP_ORIGIN || 'http://127.0.0.1:5173').origin
  const callback = origin + '/api/v1/auth/google/callback'
  const secure = origin.startsWith('https:')
  if (!secure && !['localhost', '127.0.0.1'].includes(new URL(origin).hostname))
    throw Error('HTTPS required for Google authentication')
  const setCookie = (name, value, seconds) =>
    name +
    '=' +
    value +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
    seconds +
    (secure ? '; Secure' : '')
  return async (req, res, next) => {
    const url = new URL(req.url, origin)
    const path = url.pathname
    if (
      ![
        '/api/v1/auth/google',
        '/api/v1/auth/google/callback',
        '/api/v1/me',
        '/api/v1/auth/logout',
      ].includes(path)
    )
      return next()
    res.setHeader('Cache-Control', 'no-store')
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    const redirect = (target) => {
      res.writeHead(303, { Location: target, 'Referrer-Policy': 'no-referrer' })
      res.end()
    }
    if (req.method !== (path.endsWith('/logout') ? 'POST' : 'GET'))
      return json(405, { message: 'Method unavailable' })
    const sid = cookie(req, 'isah_session')
    if (path.endsWith('/me')) {
      const session = sessions.get(sid)
      return session && session.expires > Date.now()
        ? json(200, session.account)
        : json(401, { message: 'Sign in with Google to continue.' })
    }
    if (path.endsWith('/logout')) {
      if (req.headers.origin !== origin)
        return json(403, { message: 'Invalid origin' })
      sessions.delete(sid)
      res.setHeader('Set-Cookie', setCookie('isah_session', '', 0))
      res.writeHead(204)
      return res.end()
    }
    const fail = (reason) => redirect('/signin?google=' + reason)
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)
      return fail('configuration')
    if (path.endsWith('/google')) {
      const state = random(),
        verifier = random(),
        browser = random()
      attempts.set(browser, { state, verifier, expires: Date.now() + 600000 })
      res.setHeader('Set-Cookie', setCookie('isah_google_flow', browser, 600))
      const params = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: callback,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        code_challenge: createHash('sha256')
          .update(verifier)
          .digest('base64url'),
        code_challenge_method: 'S256',
      })
      return redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params)
    }
    const browser = cookie(req, 'isah_google_flow')
    const flow = attempts.get(browser)
    attempts.delete(browser)
    res.setHeader('Set-Cookie', setCookie('isah_google_flow', '', 0))
    const state = url.searchParams.get('state') || ''
    if (
      !flow ||
      flow.expires <= Date.now() ||
      Buffer.byteLength(state) !== flow.state.length ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(flow.state))
    )
      return fail('expired')
    if (!url.searchParams.get('code')) return fail('cancelled')
    try {
      const exchange = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        signal: AbortSignal.timeout(12000),
        body: new URLSearchParams({
          code: url.searchParams.get('code'),
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: callback,
          grant_type: 'authorization_code',
          code_verifier: flow.verifier,
        }),
      })
      if (!exchange.ok) return fail('failed')
      const token = await exchange.json()
      if (!token.access_token) return fail('failed')
      const response = await fetch(
        'https://openidconnect.googleapis.com/v1/userinfo',
        {
          signal: AbortSignal.timeout(12000),
          headers: { Authorization: 'Bearer ' + token.access_token },
        },
      )
      if (!response.ok) return fail('failed')
      const profile = await response.json()
      if (!profile.sub || profile.email_verified !== true || !profile.email)
        return fail('failed')
      const id = random()
      sessions.delete(sid)
      const role = env.GOOGLE_OWNER_SUB === profile.sub ? 'OWNER' : 'CUSTOMER'
      sessions.set(id, {
        expires: Date.now() + 28800000,
        account: {
          id: 'google:' + profile.sub,
          legalName: profile.name || profile.email,
          email: profile.email,
          role,
        },
      })
      res.setHeader('Set-Cookie', [
        setCookie('isah_google_flow', '', 0),
        setCookie('isah_session', id, 28800),
      ])
      redirect(role === 'OWNER' ? '/owner' : '/')
    } catch {
      fail('failed')
    }
  }
}

export function currentAccount(req) {
  const session = sessions.get(cookie(req, 'isah_session'))
  return session && session.expires > Date.now() ? session.account : undefined
}
