import express from 'express'
import { z } from 'zod'
import { googleAuth, currentAccount } from './google-auth.mjs'
import { connect } from './database.mjs'
import { catalog } from './catalog.mjs'
import { orders, usable } from './orders.mjs'
import { payments } from './payments.mjs'
import { reports } from './reports.mjs'
import { id, name, ensure, publicRecord } from './common.mjs'

export async function registerAccount(db, { id, legalName, email }) {
  const user = await db.collection('users').findOneAndUpdate(
    { _id: id },
    {
      $set: { legalName, email },
      $setOnInsert: { role: 'CUSTOMER', status: 'ACTIVE', createdAt: new Date() },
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
  app.locals.close = async () => {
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

  app.use(googleAuth(env, async profile => registerAccount(await database(), profile)))
  const router = express.Router({ caseSensitive: true })
  app.use('/api/v1', router)
  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    res.set('X-Content-Type-Options', 'nosniff')
    if (!['GET', 'HEAD'].includes(req.method))
      ensure(req.get('origin') === origin, 'Invalid request origin.', 403)
    const isPublic = req.method === 'GET' &&
      ['/products', '/categories', '/health'].includes(req.path)
    const session = currentAccount(req)
    if (!isPublic) ensure(session, 'Sign in with Google to continue.', 401)
    req.db = await database()
    if (!isPublic) {
      const user = await req.db.collection('users').findOne({ _id: session.id })
      ensure(user?.status === 'ACTIVE' && ['OWNER', 'CUSTOMER'].includes(user.role),
        'Sign in with Google to continue.', 401)
      const { role, legalName, email, phone } = user
      req.account = { id: session.id, role, legalName, email, phone, expiresAt: session.expiresAt }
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
  catalog(router)
  orders(router)
  payments(router)
  reports(router)
  router.get('/me/credit', async (req, res) => {
    const account = await req.db
      .collection('credit')
      .findOne({ _id: req.account.id })
    if (!account) return res.json(null)
    const { approvedLimit, outstanding, dueDate, status, cycleId } = account
    res.json({
      approvedLimit: approvedLimit / 100,
      outstanding: outstanding / 100,
      availableCredit: (approvedLimit - outstanding) / 100,
      usableCredit: usable(account) / 100,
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
    '/owner/customers': 'users',
    '/owner/credit/applications': 'applications',
    '/me/notifications': 'notifications',
    '/owner/notifications': 'notifications',
  })) {
    router.get(path, async (req, res) => {
      const filter = path.startsWith('/me/') ? { userId: req.account.id } : {}
      if (table === 'users') filter.role = 'CUSTOMER'
      if (path === '/owner/notifications') filter.userId = 'OWNER'
      const rows = await req.db
        .collection(table)
        .find(filter, { projection: { pdf: 0 } })
        .sort({ createdAt: -1 })
        .toArray()
      res.json(rows.map(publicRecord))
    })
  }
  for (const scope of ['owner', 'me']) {
    router.patch('/' + scope + '/notifications/:id/read', async (req, res) => {
      const result = await req.db
        .collection('notifications')
        .updateOne(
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
