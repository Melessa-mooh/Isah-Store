import { verify } from 'otplib'
import { ensure } from './common.mjs'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const random = () => randomBytes(32).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const cookie = (req, name) =>
  (req.headers.cookie || '')
    .split('; ')
    .find((s) => s.startsWith(name + '='))
    ?.slice(name.length + 1)
export function needsFactor(env, accountId) {
  return (
    env.NODE_ENV === 'production' ||
    Boolean(env['OWNER_TOTP_' + accountId.replace(/^google:/, '')])
  )
}

export async function verifyOwner(req, res, env, database) {
  const origin = new URL(env.APP_ORIGIN || 'http://127.0.0.1:5173').origin
  ensure(req.get('origin') === origin, 'Invalid request origin.', 403)
  const sid = cookie(req, 'isah_session')
  const db = await database()
  const session = await currentAccount(req, database)
  ensure(session?.pending, 'Restart Google sign-in.', 401)
  const secret = env['OWNER_TOTP_' + session.id.replace(/^google:/, '')]
  ensure(secret, 'Owner authenticator is not configured.', 503)
  const token = req.body?.token
  ensure(
    typeof token === 'string' && /^\d{6}$/.test(token),
    'Enter the six-digit code.',
    400,
  )
  const result = await verify({ secret, token })
  ensure(result.valid, 'Invalid or expired code.', 403)
  const owner = await db
    .collection('users')
    .updateOne(
      {
        _id: session.id,
        role: 'OWNER',
        status: 'ACTIVE',
        $or: [
          { lastFactorStep: { $exists: false } },
          { lastFactorStep: { $lt: result.timeStep } },
        ],
      },
      { $set: { lastFactorStep: result.timeStep } },
    )
  ensure(owner.modifiedCount, 'Wait for a new code and try again.', 403)
  const consumed = await db
    .collection('sessions')
    .deleteOne({
      _id: digest(sid),
      pending: true,
      expires: { $gt: new Date() },
    })
  ensure(consumed.deletedCount, 'Restart Google sign-in.', 401)
  res.cookie(
    'isah_session',
    await startSession(db, session.id, { verified: true }),
    {
      httpOnly: true,
      secure: origin.startsWith('https:'),
      sameSite: 'lax',
      path: '/',
      maxAge: 28800000,
    },
  )
  res.sendStatus(204)
}

export function googleAuth(env, register, database) {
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
    if (path.endsWith('/logout')) {
      if (req.headers.origin !== origin)
        return json(403, { message: 'Invalid origin' })
      if (sid)
        await (
          await database()
        )
          .collection('sessions')
          .deleteOne({ _id: digest(sid) })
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
      await (await database()).collection('oauthAttempts').insertOne({
        _id: digest(browser),
        state,
        verifier,
        expires: new Date(Date.now() + 600000),
      })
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
    const flow =
      browser &&
      (await (
        await database()
      )
        .collection('oauthAttempts')
        .findOneAndDelete({ _id: digest(browser) }))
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
      const account = {
        id: 'google:' + profile.sub,
        legalName: profile.name || profile.email,
        email: profile.email,
      }
      const role = await register(account)
      const pending = role === 'OWNER' && needsFactor(env, account.id)
      const id = await startSession(await database(), account.id, { pending })
      if (sid)
        await (
          await database()
        )
          .collection('sessions')
          .deleteOne({ _id: digest(sid) })
      res.setHeader('Set-Cookie', [
        setCookie('isah_google_flow', '', 0),
        setCookie('isah_session', id, pending ? 300 : 28800),
      ])
      redirect(
        pending ? '/signin?factor=owner' : role === 'OWNER' ? '/owner' : '/',
      )
    } catch {
      fail('failed')
    }
  }
}

// Called only after Google verification and database registration.
export async function startSession(
  db,
  accountId,
  { pending = false, verified = false } = {},
) {
  const id = random()
  await db.collection('sessions').insertOne({
    _id: digest(id),
    accountId,
    pending,
    verified,
    expires: new Date(Date.now() + (pending ? 300000 : 28800000)),
  })
  return id
}

export async function currentAccount(req, database) {
  const sid = cookie(req, 'isah_session')
  if (!sid) return
  const session = await (await database()).collection('sessions').findOne({
    _id: digest(sid),
    expires: { $gt: new Date() },
  })
  if (session)
    return {
      pending: session.pending,
      verified: session.verified,
      id: session.accountId,
      expiresAt: session.expires.getTime(),
    }
}
