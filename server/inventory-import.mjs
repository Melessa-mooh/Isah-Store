import multer from 'multer'
import { Worker } from 'node:worker_threads'
import { z } from 'zod'
import { ensure, id, name, once } from './common.mjs'

const upload = multer({
  limits: { files: 1, fileSize: 3 * 1024 * 1024, fields: 0 },
})
function extract(buffer) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./pdf-worker.mjs', import.meta.url), {
      workerData: buffer,
      resourceLimits: { maxOldGenerationSizeMb: 128 },
      execArgv: [],
    })
    const timer = setTimeout(() => {
      void worker.terminate()
      reject(Error('Timeout'))
    }, 8000)
    worker.once('error', reject)
    worker.once('exit', () => {
      clearTimeout(timer)
      reject(Error('Closed'))
    })
    worker.once('message', (lines) => {
      clearTimeout(timer)
      resolve(lines)
      void worker.terminate()
    })
  })
}

export function imports(router) {
  router.post(
    '/owner/inventory/import',
    upload.single('file'),
    async (req, res) => {
      const buffer = req.file?.buffer
      ensure(
        buffer?.subarray(0, 5).toString() === '%PDF-',
        'Choose a text PDF.',
        400,
      )
      const lines = await extract(buffer).catch(() => [])
      ensure(
        lines.shift() === 'Variant ID | Quantity received' &&
          lines.length &&
          lines.length <= 100,
        'Use the delivery PDF template, 1 to 100 rows.',
        400,
      )
      const seen = new Set()
      const rows = []
      for (const line of lines) {
        const [variantId, value] = z
          .tuple([z.uuid(), z.string().regex(/^[1-9][0-9]{0,5}$/)])
          .parse(line.split('|').map((v) => v.trim()))
        ensure(!seen.has(variantId), 'Duplicate variant.', 400)
        seen.add(variantId)
        const product = await req.db
          .collection('products')
          .findOne({ active: true, 'variants._id': variantId })
        ensure(product, 'Unknown variant.', 400)
        const variant = product.variants.find((v) => v._id === variantId)
        rows.push({
          variantId,
          product: product.name,
          variant: variant.label,
          quantity: Number(value),
        })
      }
      const token = id()
      await req.db
        .collection('imports')
        .insertOne({
          _id: token,
          userId: req.account.id,
          rows,
          expires: new Date(Date.now() + 600000),
        })
      res.json({ token, rows })
    },
  )
  router.post('/owner/inventory/import/confirm', async (req, res) => {
    const token = name.parse(req.body?.token)
    res.json(
      await once(req, async (session) => {
        const batch = await req.db
          .collection('imports')
          .findOneAndDelete(
            {
              _id: token,
              userId: req.account.id,
              expires: { $gt: new Date() },
            },
            { session },
          )
        ensure(batch, 'Preview expired or already received.', 409)
        for (const row of batch.rows) {
          const updated = await req.db.collection('products').updateOne(
            {
              active: true,
              variants: {
                $elemMatch: {
                  _id: row.variantId,
                  stockQty: { $lte: 1000000 - row.quantity },
                },
              },
            },
            { $inc: { 'variants.$.stockQty': row.quantity } },
            { session },
          )
          ensure(
            updated.modifiedCount,
            'Review delivery. No changes made.',
            409,
          )
          await req.db
            .collection('movements')
            .insertOne(
              {
                variantId: row.variantId,
                actor: req.account.id,
                reason: 'PDF delivery',
                delta: row.quantity,
                batchId: token,
                createdAt: new Date(),
              },
              { session },
            )
        }
        return { received: batch.rows.length }
      }),
    )
  })
}
