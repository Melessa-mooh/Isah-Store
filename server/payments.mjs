import { z } from 'zod'
import multer from 'multer'
import sharp from 'sharp'
import {
  name,
  day,
  amount,
  ensure,
  id,
  notify,
  publicRecord,
  page,
  once,
} from './common.mjs'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 2 },
})
const method = z.enum(['GCASH', 'BANK_TRANSFER'])
function view(row) {
  const {
    id,
    reference,
    amount,
    method,
    status,
    purpose,
    createdAt,
    proofFileId,
  } = publicRecord(row)
  return {
    id,
    reference,
    amount: amount / 100,
    method,
    status,
    purpose,
    createdAt,
    proofFileId,
  }
}
async function evidence(req, session, fileId, userId) {
  const record = await req.db
    .collection('files')
    .findOneAndUpdate(
      { _id: fileId, userId, used: { $ne: true } },
      { $set: { used: true }, $unset: { expires: 1 } },
      { session },
    )
  ensure(record, 'A new receipt image is required.', 409)
}
export function payments(router) {
  router.post('/files', upload.single('file'), async (req, res) => {
    ensure(
      req.file && req.body.purpose === 'PAYMENT_PROOF',
      'Payment receipt required.',
      400,
    )
    let image
    try {
      const source = sharp(req.file.buffer, { limitInputPixels: 25000000 })
      const metadata = await source.metadata()
      if (['jpeg', 'png', 'webp'].includes(metadata.format))
        image = await source
          .rotate()
          .resize({
            width: 2400,
            height: 2400,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg()
          .toBuffer()
    } catch {}
    ensure(image, 'Upload a valid JPEG, PNG or WebP receipt.', 400)
    const _id = id()
    await req.db
      .collection('files')
      .insertOne({
        _id,
        userId: req.account.id,
        image,
        createdAt: new Date(),
        expires: new Date(Date.now() + 86400000),
      })
    res.status(201).json({ id: _id })
  })
  router.get('/files/:id/download', async (req, res) => {
    const filter = { _id: req.params.id }
    if (req.account.role !== 'OWNER') filter.userId = req.account.id
    const row = await req.db.collection('files').findOne(filter)
    ensure(row)
    res.type('image/jpeg').send(Buffer.from(row.image.buffer))
  })
  router.get('/payment-methods', async (req, res) => {
    const rows = await req.db
      .collection('methods')
      .find({ active: true })
      .toArray()
    res.json(
      rows.map(({ _id, type, recipientDisplay, qrUrl }) => ({
        id: _id,
        type,
        recipientDisplay,
        qrUrl,
      })),
    )
  })
  for (const scope of ['me', 'owner']) {
    router.get('/' + scope + '/payments', async (req, res) => {
      const filter =
        scope === 'owner'
          ? { status: { $ne: 'AWAITING_PROOF' } }
          : { userId: req.account.id }
      res.json(
        await page(req.db.collection('payments'), filter, req.query, view),
      )
    })
  }
  router.post('/payments', async (req, res) => {
    const input = z
      .object({
        targetId: name,
        amount,
        method,
        purpose: z.literal('DEBT_REPAYMENT'),
      })
      .parse(req.body)
    const userId = req.account.id
    res.json(
      await once(req, async (session) => {
        ensure(
          await req.db
            .collection('methods')
            .findOne({ active: true, type: input.method }, { session }),
          'Payment method unavailable.',
          409,
        )
        ensure(
          await req.db.collection('credit').findOne(
            {
              _id: userId,
              cycleId: input.targetId,
              outstanding: { $gte: input.amount },
            },
            { session },
          ),
          'Check your balance.',
          409,
        )
        const row = {
          _id: id(),
          userId,
          ...input,
          status: 'AWAITING_PROOF',
          createdAt: new Date(),
        }
        await req.db.collection('payments').insertOne(row, { session })
        return view(row)
      }),
    )
  })
  router.post('/payments/:id/proof', async (req, res) => {
    const { fileId, reference } = z
      .object({ fileId: name, reference: name })
      .parse(req.body)
    const userId = req.account.id
    res.json(
      await once(req, async (session) => {
        await evidence(req, session, fileId, userId)
        const row = await req.db.collection('payments').findOneAndUpdate(
          { _id: req.params.id, userId, status: 'AWAITING_PROOF' },
          {
            $set: {
              status: 'PENDING',
              proofFileId: fileId,
              reference: reference.toUpperCase(),
            },
          },
          { session, returnDocument: 'after' },
        )
        ensure(row, 'Payment unavailable for submission.', 409)
        await notify(
          req.db,
          session,
          'OWNER',
          'PAYMENT_RECEIVED',
          'A payment receipt needs review.',
        )
        return view(row)
      }),
    )
  })
  router.post('/owner/payments/:id/:decision', async (req, res) => {
    const confirm =
      z.enum(['confirm', 'reject']).parse(req.params.decision) === 'confirm'
    const match = confirm
      ? z
          .object({
            settlementReference: name,
            receivedAmount: amount,
            checkedStatement: z.literal(true),
          })
          .parse(req.body)
      : null
    const db = req.db
    res.json(
      await once(req, async (session) => {
        const row = await db
          .collection('payments')
          .findOne({ _id: req.params.id, status: 'PENDING' }, { session })
        ensure(
          row?.proofFileId,
          'Payment already processed or missing evidence.',
          409,
        )
        const fields = {
          status: confirm ? 'VERIFIED' : 'REJECTED',
          reviewedBy: req.account.id,
        }
        if (confirm) {
          ensure(
            match.settlementReference.toUpperCase() === row.reference &&
              match.receivedAmount === row.amount,
            'The receiving statement does not match this payment.',
            409,
          )
          fields.reconciliation = { source: 'OWNER_STATEMENT', matched: true }
          fields.confirmedAt = new Date()
          fields.businessDay = day(fields.confirmedAt)
          const account = await db.collection('credit').findOneAndUpdate(
            {
              _id: row.userId,
              cycleId: row.targetId,
              outstanding: { $gte: row.amount },
            },
            { $inc: { outstanding: -row.amount } },
            { session, returnDocument: 'after' },
          )
          ensure(account, 'Balance changed. Review the payment.', 409)
          // Paying down an active revolving line does not terminate its agreement.
          // Inactive lines and expired due dates stay restricted by the credit policy.
          await db.collection('ledger').insertOne(
            {
              userId: row.userId,
              cycleId: row.targetId,
              paymentId: row._id,
              kind: 'REPAYMENT',
              amount: row.amount,
              createdAt: fields.confirmedAt,
            },
            { session },
          )
        }
        await db
          .collection('payments')
          .updateOne({ _id: row._id }, { $set: fields }, { session })
        await notify(
          db,
          session,
          row.userId,
          'PAYMENT_' + fields.status,
          'Payment ' + fields.status.toLowerCase() + '.',
        )
        return view({ ...row, ...fields })
      }),
    )
  })
  router.post('/owner/orders/:id/cash-payment', async (req, res) => {
    const input = z
      .object({ amount, evidenceFileId: name, note: name })
      .parse(req.body)
    res.json(
      await once(req, async (session) => {
        const order = await req.db.collection('orders').findOneAndUpdate(
          {
            _id: req.params.id,
            mode: 'CASH',
            paymentStatus: 'UNPAID',
            total: input.amount,
            fulfillmentStatus: { $ne: 'CANCELLED' },
          },
          { $set: { paymentStatus: 'PAID' } },
          { session },
        )
        ensure(order, 'Check order amount and payment status.', 409)
        await evidence(req, session, input.evidenceFileId, req.account.id)
        const now = new Date()
        const row = {
          _id: id(),
          userId: order.userId,
          method: 'CASH',
          purpose: 'CASH_ORDER',
          targetId: order._id,
          amount: input.amount,
          proofFileId: input.evidenceFileId,
          note: input.note,
          status: 'VERIFIED',
          reviewedBy: req.account.id,
          createdAt: now,
          confirmedAt: now,
          businessDay: day(now),
        }
        await req.db.collection('payments').insertOne(row, { session })
        return view(row)
      }),
    )
  })
}
