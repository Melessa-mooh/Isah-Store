import { randomUUID, createHash } from 'node:crypto'
import { z } from 'zod'

export const id = randomUUID
export const name = z.string().trim().min(1).max(160)
export const count = z.int().min(0).max(1000000)
export const amount = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,9}(\.\d{1,2})?$/))
  .transform((value) => {
    const [pesos, fraction = ''] = value.split('.')
    return Number(pesos) * 100 + Number(fraction.padEnd(2, '0'))
  })
  .pipe(z.int().positive())
export const day = (date = new Date()) =>
  new Date(date.getTime() + 28800000).toISOString().slice(0, 10)
export function ensure(
  condition,
  message = 'Record unavailable.',
  status = 404,
) {
  if (!condition)
    throw Object.assign(new Error(message), { status, expose: true })
}
export function publicRecord({ _id, ...fields }) {
  return { id: _id, ...fields }
}
export const search = (value) =>
  new RegExp(name.parse(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
export function dates(query) {
  const { from, to } = z
    .object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
    .parse(query)
  ensure(!from || !to || from <= to, 'Invalid date range.', 400)
  return from || to
    ? { businessDay: { ...(from && { $gte: from }), ...(to && { $lte: to }) } }
    : {}
}
export function paging(query) {
  const index = z.coerce
    .number()
    .int()
    .min(0)
    .max(100000)
    .parse(query.page ?? 0)
  const size = z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .parse(query.size ?? 20)
  return { index, size }
}
export async function page(
  collection,
  filter,
  query,
  map = publicRecord,
  projection = {},
) {
  const { index, size } = paging(query)
  const rows = await collection
    .find(filter, { projection })
    .sort({ createdAt: -1, _id: 1 })
    .skip(index * size)
    .limit(size)
    .toArray()
  return {
    content: rows.map(map),
    totalPages: Math.ceil((await collection.countDocuments(filter)) / size),
  }
}
export async function notify(db, session, userId, type, message) {
  await db
    .collection('notifications')
    .insertOne(
      { _id: id(), userId, type, message, createdAt: new Date() },
      { session },
    )
}
export async function transaction(req, action) {
  const db = req.db
  return db.client.withSession((session) =>
    session.withTransaction(
      async () => {
        const result = await action(session)
        await db
          .collection('audit')
          .insertOne(
            { actor: req.account.id, action: req.path, createdAt: new Date() },
            { session },
          )
        return result
      },
      { writeConcern: { w: 'majority' }, readConcern: { level: 'snapshot' } },
    ),
  )
}
export async function once(req, action) {
  const key = name.parse(req.get('Idempotency-Key'))
  const _id = JSON.stringify([req.account.id, req.path, key])
  const hash = createHash('sha256')
    .update(JSON.stringify(req.body))
    .digest('hex')
  const records = req.db.collection('requests')
  function replay(record) {
    ensure(
      record.hash === hash,
      'Request key already used for different data.',
      409,
    )
    return record.result
  }
  try {
    return await transaction(req, async (session) => {
      const existing = await records.findOne({ _id }, { session })
      if (existing) return replay(existing)
      await records.insertOne({ _id, hash }, { session })
      const result = await action(session)
      await records.updateOne({ _id }, { $set: { result } }, { session })
      return result
    })
  } catch (error) {
    if (error.code !== 11000) throw error
    const existing = await records.findOne({ _id })
    if (existing) return replay(existing)
    throw error
  }
}
