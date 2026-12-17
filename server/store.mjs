import { credit } from './credit.mjs'
import { rewards } from './rewards.mjs'
import { imports } from './inventory-import.mjs'
import { startMail } from './mail.mjs'
import { cancellations } from './cancellation.mjs'
import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import {
  googleAuth,
  currentAccount,
  needsFactor,
  verifyOwner,
} from './google-auth.mjs'
import { connect } from './database.mjs'
import { catalog } from './catalog.mjs'
import { orders, usable } from './orders.mjs'
import { payments } from './payments.mjs'
import { reports } from './reports.mjs'
import { id, name, ensure, publicRecord, page } from './common.mjs'

export async function registerAccount(db, { id, legalName, email }) {
  const user = await db.collection('users').findOneAndUpdate(
    { _id: id },
    {
      $set: { legalName, email },
      $setOnInsert: {
        role: 'CUSTOMER',
        status: 'ACTIVE',
        createdAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' },
  )
  ensure(user.status === 'ACTIVE', 'Account unavailable.', 403)
  return user.role
}

export function createStore(env) {
  const app = express()
  app.disable('x-powered-by')
  app.enable('case sensitive routing')
  const origin = new URL(env.APP_ORIGIN || 'http://127.0.0.1:5173').origin
  let connection
  let stopMail
  app.locals.close = async () => {
    stopMail?.()
    if (connection) await (await connection).client.close()
  }
  async function database() {
    ensure(
      env.MONGODB_URI,
      'Set MONGODB_URI to connect the store database.',
      503,
    )
    connection ??= connect(env.MONGODB_URI, env.MONGODB_DB).catch(() => {
      connection = undefined
      ensure(
        false,
        'MongoDB unavailable. Check the connection and replica set.',
        503,
      )
    })
    return connection
  }

  const production = env.NODE_ENV === 'production'
  if (
    production &&
    (!env.MONGODB_URI ||
      !env.APP_ORIGIN ||
      !env.GOOGLE_CLIENT_ID ||
      !env.GOOGLE_CLIENT_SECRET)
  )
    throw Error(
      'Production needs persistent MongoDB and Google OAuth configuration.',
    )
  if (production && !origin.startsWith('https:'))
    throw Error('Set an HTTPS APP_ORIGIN in production')
  if (env.TRUST_LOOPBACK_PROXY === 'true') app.set('trust proxy', 'loopback')
  app.use(
    helmet({
      strictTransportSecurity: production,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: production ? [] : null,
        },
      },
    }),
  )
  const budget = (limit) =>
    rateLimit({
      windowMs: 60000,
      limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { message: 'Too many requests. Try again in a minute.' },
    })
  app.use(
    '/api/v1',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      next()
    },
    budget(600),
  )
  app.use('/api/v1/auth/google', budget(30))
  app.post('/api/v1/files', budget(20))
  app.post(
    [
      '/api/v1/me/credit/apply',
      '/api/v1/me/credit/applications/:id/sign',
      '/api/v1/owner/inventory/import',
      '/api/v1/owner/inventory/restock-plan',
    ],
    budget(10),
  )
  stopMail = startMail(env, database)
  app.post(
    '/api/v1/auth/owner-factor',
    budget(6),
    express.json({ limit: '1kb' }),
    (req, res) => verifyOwner(req, res, env, database),
  )
  app.use(
    googleAuth(
      env,
      async (profile) => registerAccount(await database(), profile),
      database,
    ),
  )
  const router = express.Router({ caseSensitive: true })
  app.use('/api/v1', router)
  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    res.set('X-Content-Type-Options', 'nosniff')
    if (!['GET', 'HEAD'].includes(req.method))
      ensure(req.get('origin') === origin, 'Invalid request origin.', 403)
    const isPublic =
      req.method === 'GET' &&
      ['/products', '/categories', '/health'].includes(req.path)
    const session = !isPublic && (await currentAccount(req, database))
    if (!isPublic)
      ensure(
        session && !session.pending,
        'Sign in with Google to continue.',
        401,
      )
    req.db = await database()
    if (!isPublic) {
      const user = await req.db.collection('users').findOne({ _id: session.id })
      ensure(
        user?.status === 'ACTIVE' && ['OWNER', 'CUSTOMER'].includes(user.role),
        'Sign in with Google to continue.',
        401,
      )
      if (user.role === 'OWNER' && needsFactor(env, user._id))
        ensure(
          session.verified,
          'Sign in again to verify your authenticator.',
          401,
        )
      const { role, legalName, email, phone } = user
      req.account = {
        id: session.id,
        role,
        legalName,
        email,
        phone,
        expiresAt: session.expiresAt,
      }
    }
    next()
  })
  router.use('/owner', (req, res, next) => {
    ensure(req.account.role === 'OWNER', 'Access denied.', 403)
    next()
  })
  router.get('/me', (req, res) => res.json(req.account))
  router.use(express.json({ limit: '128kb' }))
  router.get('/health', async (req, res) => {
    await req.db.command({ ping: 1 })
    res.json({ status: 'ready' })
  })
  credit(router, env)
  rewards(router)
  imports(router)
  catalog(router, env)
  orders(router, env)
  cancellations(router)
  payments(router)
  reports(router)
  router.get('/me/credit', async (req, res) => {
    const account = await req.db
      .collection('credit')
      .findOne({ _id: req.account.id })
    if (!account) return res.json(null)
    const { approvedLimit, outstanding, dueDate, status, cycleId } = account
    const agreement =
      usable(account) &&
      (await req.db
        .collection('agreements')
        .findOne(
          {
            _id: account.agreementId,
            userId: req.account.id,
            status: 'ACTIVE',
          },
          { projection: { _id: 1 } },
        ))
    res.json({
      approvedLimit: approvedLimit / 100,
      outstanding: outstanding / 100,
      availableCredit: (approvedLimit - outstanding) / 100,
      usableCredit: agreement ? usable(account) / 100 : 0,
      dueDate,
      status,
      cycleId,
    })
  })
  router.post('/recommendations', async (req, res) => {
    const input = z
      .object({
        productName: name,
        variant: z.string().max(160).optional(),
        reason: z.string().max(1500).optional(),
      })
      .parse(req.body)
    const row = {
      _id: id(),
      ...input,
      userId: req.account.id,
      createdAt: new Date(),
      status: 'PENDING',
    }
    await req.db.collection('recommendations').insertOne(row)
    res.status(201).json(publicRecord(row))
  })
  router.get('/me/agreements/:id/download', async (req, res) => {
    const agreement = await req.db
      .collection('agreements')
      .findOne({ _id: req.params.id, userId: req.account.id })
    ensure(agreement?.pdf)
    res
      .attachment('agreement.pdf')
      .type('application/pdf')
      .send(Buffer.from(agreement.pdf.buffer))
  })
  for (const [path, table] of Object.entries({
    '/me/recommendations': 'recommendations',
    '/owner/recommendations': 'recommendations',
    '/me/agreements': 'agreements',
    '/me/gifts': 'gifts',
    '/owner/gifts': 'gifts',
    '/owner/customers': 'users',
    '/owner/credit/applications': 'applications',
    '/me/notifications': 'notifications',
    '/owner/notifications': 'notifications',
  })) {
    router.get(path, async (req, res) => {
      const filter = path.startsWith('/me/') ? { userId: req.account.id } : {}
      if (table === 'users') filter.role = 'CUSTOMER'
      if (path === '/owner/notifications') filter.userId = 'OWNER'
      if (path === '/owner/gifts' && req.query.userId)
        filter.userId = name.parse(req.query.userId)
      if (path === '/owner/gifts' && req.query.campaignId)
        filter.campaignId = name.parse(req.query.campaignId)
      const map = (row) =>
        table === 'applications'
          ? { ...publicRecord(row), requestedLimit: row.requestedLimit / 100 }
          : publicRecord(row)
      const fields =
        table === 'users'
          ? { legalName: 1, email: 1, phone: 1, status: 1 }
          : { pdf: 0, photo: 0 }
      const data = await page(
        req.db.collection(table),
        filter,
        req.query,
        map,
        fields,
      )
      if (table === 'notifications') {
        const notices = req.db.collection(table)
        data.unread = await notices.countDocuments({ ...filter, readAt: null })
        data.unreadOrders = await notices.countDocuments({
          ...filter,
          readAt: null,
          type: /^ORDER/,
        })
      }
      res.json(data)
    })
  }
  for (const scope of ['owner', 'me']) {
    router.patch('/' + scope + '/notifications/:id/read', async (req, res) => {
      const result = await req.db.collection('notifications').updateOne(
        {
          _id: req.params.id,
          userId: scope === 'owner' ? 'OWNER' : req.account.id,
        },
        { $set: { readAt: new Date() } },
      )
      ensure(result.matchedCount)
      res.sendStatus(204)
    })
  }
  router.use((req, res) =>
    res.status(404).json({ message: 'Unknown store endpoint.' }),
  )
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (
      error instanceof z.ZodError ||
      error.type === 'entity.parse.failed' ||
      error.name === 'MulterError'
    )
      return res
        .status(400)
        .json({ message: 'Invalid request. Check the supplied fields.' })
    if (error.code === 11000)
      return res
        .status(409)
        .json({ message: 'Duplicate record or payment reference.' })
    if (error.expose && error.status)
      return res.status(error.status).json({ message: error.message })
    console.error('Store API error', error.name, error.code)
    res
      .status(500)
      .json({ message: 'The store could not complete this request.' })
  })
  return app
}
