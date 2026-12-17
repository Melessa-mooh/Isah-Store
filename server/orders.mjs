import { enqueue } from './mail.mjs'
import { z } from 'zod'
import {
  day,
  dates,
  name,
  id,
  ensure,
  notify,
  once,
  page,
  publicRecord,
  search,
  transaction,
} from './common.mjs'

const mode = z.enum(['CASH', 'UTANG'])
const quoteInput = z.object({
  mode,
  items: z
    .array(
      z.object({ variantId: name, quantity: z.int().positive().max(1000000) }),
    )
    .min(1)
    .max(100),
})
function view(row) {
  const { userId, ...order } = publicRecord(row)
  return {
    ...order,
    total: row.total / 100,
    items: row.items.map((item) => ({
      ...item,
      unitPrice: item.unitPrice / 100,
      subtotal: item.subtotal / 100,
    })),
  }
}
export function usable(account) {
  return (account?.status === 'ACTIVE' ||
    (account?.status === 'SETTLED' && account.outstanding === 0)) &&
    account.dueDate >= day() &&
    account.cycleId &&
    account.agreementId
    ? Math.max(0, account.approvedLimit - account.outstanding)
    : 0
}
async function price(db, input, userId, session) {
  const variants = new Set()
  let total = 0
  const items = []
  for (const { variantId, quantity } of input.items) {
    ensure(!variants.has(variantId), 'Duplicate variant.', 400)
    variants.add(variantId)
    const product = await db
      .collection('products')
      .findOne({ active: true, 'variants._id': variantId }, { session })
    const variant = product?.variants.find((v) => v._id === variantId)
    ensure(
      variant && variant.stockQty >= quantity,
      'Insufficient stock. Review your cart.',
      409,
    )
    const subtotal = quantity * variant.price
    total += subtotal
    ensure(
      Number.isSafeInteger(total) && total <= 99999999999,
      'Order total exceeds the supported amount.',
      400,
    )
    items.push({
      variantId,
      quantity,
      productName: product.name,
      variantLabel: variant.label,
      unit: variant.unit,
      unitPrice: variant.price,
      subtotal,
    })
  }
  if (input.mode === 'UTANG') {
    const account = await db
      .collection('credit')
      .findOne({ _id: userId }, { session })
    ensure(usable(account) >= total, 'Insufficient usable credit.', 409)
    ensure(
      await db
        .collection('agreements')
        .findOne(
          { _id: account.agreementId, userId, status: 'ACTIVE' },
          { session },
        ),
      'Active agreement required.',
      409,
    )
  }
  return { items, total, mode: input.mode }
}
export function orders(router, env) {
  router.post('/orders/quote', async (req, res) => {
    const userId = req.account.id
    const data = await price(req.db, quoteInput.parse(req.body), userId)
    const quote = {
      _id: id(),
      userId,
      ...data,
      expires: new Date(Date.now() + 600000),
    }
    await req.db.collection('quotes').insertOne(quote)
    res.json({ ...view(quote), quoteId: quote._id })
  })
  router.post('/orders', async (req, res) => {
    const {
      quoteId,
      mode: purchaseMode,
      paymentMethod,
    } = z
      .object({
        quoteId: name,
        mode,
        paymentMethod: z.literal('CASH').optional(),
      })
      .parse(req.body)
    ensure(
      purchaseMode === 'CASH' || !paymentMethod,
      'Invalid payment method.',
      400,
    )
    const db = req.db,
      userId = req.account.id
    const result = await once(req, async (session) => {
      const quote = await db.collection('quotes').findOneAndDelete(
        {
          _id: quoteId,
          userId,
          mode: purchaseMode,
          expires: { $gt: new Date() },
        },
        { session },
      )
      ensure(quote, 'Quote expired or already used. Review your orders.', 409)
      const priced = await price(db, quote, userId, session)
      ensure(
        priced.items.every(
          (item, i) => item.unitPrice === quote.items[i].unitPrice,
        ),
        'Price changed. Request another quote.',
        409,
      )
      const createdAt = new Date(),
        orderId = id()
      const order = {
        _id: orderId,
        userId,
        ...priced,
        customerName: req.account.legalName,
        createdAt,
        businessDay: day(createdAt),
        reference: 'IS-' + orderId,
        fulfillmentStatus: 'PLACED',
        paymentStatus: purchaseMode === 'CASH' ? 'UNPAID' : 'ON_CREDIT',
      }
      for (const item of priced.items) {
        const update = await db.collection('products').updateOne(
          {
            variants: {
              $elemMatch: {
                _id: item.variantId,
                stockQty: { $gte: item.quantity },
              },
            },
          },
          { $inc: { 'variants.$.stockQty': -item.quantity } },
          { session },
        )
        ensure(update.modifiedCount, 'Stock changed.', 409)
        await db.collection('movements').insertOne(
          {
            variantId: item.variantId,
            delta: -item.quantity,
            orderId,
            createdAt,
            reason: 'Checkout',
          },
          { session },
        )
      }
      if (purchaseMode === 'UTANG') {
        const account = await db
          .collection('credit')
          .findOneAndUpdate(
            { _id: userId },
            { $inc: { outstanding: priced.total }, $set: { status: 'ACTIVE' } },
            { session },
          )
        await db.collection('ledger').insertOne(
          {
            userId,
            cycleId: account.cycleId,
            orderId,
            kind: 'CHARGE',
            amount: priced.total,
            createdAt,
          },
          { session },
        )
      }
      await db.collection('orders').insertOne(order, { session })
      await notify(
        db,
        session,
        userId,
        'ORDER_PLACED',
        'Order ' + order.reference + ' placed.',
      )
      await notify(
        db,
        session,
        'OWNER',
        'ORDER_PLACED',
        'New pickup order ' + order.reference,
      )
      if (env.MAIL_ENABLED === 'true')
        await enqueue(
          db,
          session,
          'OWNER',
          'New Isah Store pickup order',
          '/owner/orders/' + orderId,
        )
      return view(order)
    })
    res.status(201).json(result)
  })
  for (const scope of ['owner', 'me']) {
    const filter = (req) =>
      scope === 'owner' ? {} : { userId: req.account.id }
    router.get('/' + scope + '/orders', async (req, res) => {
      const where = { ...filter(req), ...dates(req.query) }
      if (req.query.status)
        where.fulfillmentStatus = name.parse(req.query.status)
      if (req.query.mode) where.mode = mode.parse(req.query.mode)
      if (req.query.q) where.customerName = search(req.query.q)
      res.json(await page(req.db.collection('orders'), where, req.query, view))
    })
    router.get('/' + scope + '/orders/:id', async (req, res) => {
      const row = await req.db
        .collection('orders')
        .findOne({ ...filter(req), _id: req.params.id })
      ensure(row)
      res.json(view(row))
    })
  }
  router.patch('/owner/orders/:id/status', async (req, res) => {
    const status = z
      .enum(['PREPARING', 'READY', 'COMPLETED'])
      .parse(req.body?.status)
    const previous = {
      PREPARING: 'PLACED',
      READY: 'PREPARING',
      COMPLETED: 'READY',
    }
    await transaction(req, async (session) => {
      const filter = { _id: req.params.id, fulfillmentStatus: previous[status] }
      if (status === 'COMPLETED')
        filter.paymentStatus = { $in: ['PAID', 'ON_CREDIT'] }
      const row = await req.db
        .collection('orders')
        .findOneAndUpdate(
          filter,
          { $set: { fulfillmentStatus: status, updatedAt: new Date() } },
          { session },
        )
      ensure(row, 'Check the current pickup and payment status.', 409)
      await notify(
        req.db,
        session,
        row.userId,
        'ORDER_' + status,
        row.reference + ' · ' + status,
      )
    })
    res.sendStatus(204)
  })
}
