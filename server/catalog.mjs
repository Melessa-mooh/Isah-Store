import { explain } from './restock.mjs'
import { z } from 'zod'
import {
  name,
  count,
  amount,
  id,
  ensure,
  page,
  paging,
  publicRecord,
  search,
  once,
  transaction,
} from './common.mjs'

const variantDetails = z
  .object({
    label: name,
    unit: name,
    price: amount,
    criticalThreshold: count,
    lowThreshold: count,
    targetStock: count.optional(),
  })
  .refine(
    (v) =>
      v.criticalThreshold <= v.lowThreshold &&
      (v.targetStock === undefined || v.targetStock >= v.lowThreshold),
  )
const variant = variantDetails.safeExtend({ stockQty: count })

function save(req, action) {
  return req.get('Idempotency-Key')
    ? once(req, action)
    : transaction(req, action)
}
function product(row) {
  return {
    ...publicRecord(row),
    variants: row.variants.map((v) => ({
      ...publicRecord(v),
      price: v.price / 100,
      inStock: v.stockQty > 0,
    })),
  }
}
export async function inventory(db, category) {
  const products = await db
    .collection('products')
    .find({
      active: true,
      ...(category && { categoryId: name.parse(category) }),
    })
    .toArray()
  return products.flatMap((p) => p.variants.map((v) => stockRow(p, v)))
}
function stockRow(p, v) {
  return {
    variantId: v._id,
    price: v.price / 100,
    version: v.version ?? 0,
    productName: p.name,
    variantLabel: v.label,
    unit: v.unit,
    categoryName: p.categoryName,
    categoryId: p.categoryId,
    quantity: v.stockQty,
    criticalThreshold: v.criticalThreshold,
    lowThreshold: v.lowThreshold,
    targetStock: v.targetStock,
    status:
      v.stockQty <= v.criticalThreshold
        ? 'CRITICAL'
        : v.stockQty <= v.lowThreshold
          ? 'LOW'
          : 'HEALTHY',
  }
}
export function catalog(router, env) {
  router.get('/categories', async (req, res) => {
    const rows = await req.db
      .collection('categories')
      .find({ active: true })
      .sort({ name: 1 })
      .toArray()
    res.json(rows.map(publicRecord))
  })
  router.get('/products', async (req, res) => {
    const filter = { active: true }
    if (req.query.q) filter.name = search(req.query.q)
    if (req.query.category) {
      const category = name.parse(req.query.category)
      const children = await req.db
        .collection('categories')
        .distinct('_id', { parentId: category, active: true })
      filter.categoryId = { $in: [category, ...children] }
    }
    res.json(
      await page(req.db.collection('products'), filter, req.query, product),
    )
  })
  router.post('/owner/categories', async (req, res) => {
    const data = z.object({ name, parentId: name.optional() }).parse(req.body)
    if (data.parentId)
      ensure(
        await req.db
          .collection('categories')
          .findOne({ _id: data.parentId, parentId: null, active: true }),
      )
    const row = { _id: id(), ...data, active: true }
    const result = await save(req, async (session) => {
      await req.db.collection('categories').insertOne(row, { session })
      return publicRecord(row)
    })
    res.status(201).json(result)
  })
  router.post('/owner/products', async (req, res) => {
    const data = z
      .object({
        name,
        categoryId: name,
        description: z.string().max(1500).optional(),
        imageUrl: z.url({ protocol: /^https$/ }).optional(),
        variants: z.array(variant).min(1).max(100),
      })
      .parse(req.body)
    const category = await req.db
      .collection('categories')
      .findOne({ _id: data.categoryId, active: true })
    ensure(category)
    ensure(
      !['medicine', 'alcohol'].includes(category._id) &&
        category.parentId !== 'medicine',
      'Restricted category requires review.',
      403,
    )
    const row = {
      ...data,
      _id: id(),
      categoryName: category.name,
      active: true,
      createdAt: new Date(),
      variants: data.variants.map((v) => ({ ...v, _id: id() })),
    }
    const result = await save(req, async (session) => {
      await req.db.collection('products').insertOne(row, { session })
      await req.db.collection('movements').insertMany(
        row.variants.map((v) => ({
          variantId: v._id,
          delta: v.stockQty,
          reason: 'Opening stock',
          actor: req.account.id,
          createdAt: new Date(),
        })),
        { session },
      )
      return product(row)
    })
    res.status(201).json(result)
  })
  router.patch('/owner/variants/:id', async (req, res) => {
    const { version, ...fields } = variantDetails
      .safeExtend({
        version: z.int().nonnegative(),
      })
      .parse(req.body)
    const match = { _id: req.params.id, version: version || { $in: [0, null] } }
    const changes = Object.fromEntries(
      Object.entries(fields).map(([key, value]) => [
        'variants.$.' + key,
        value,
      ]),
    )
    await transaction(req, async (session) => {
      const result = await req.db.collection('products').updateOne(
        { active: true, variants: { $elemMatch: match } },
        {
          $set: changes,
          $inc: { 'variants.$.version': 1 },
          ...(fields.targetStock === undefined && {
            $unset: { 'variants.$.targetStock': '' },
          }),
        },
        { session },
      )
      ensure(
        result.modifiedCount,
        'Variant changed. Reload the inventory and try again.',
        409,
      )
    })
    res.sendStatus(204)
  })
  router.get('/owner/variants/:id/movements', async (req, res) => {
    const rows = await req.db
      .collection('movements')
      .find(
        { variantId: req.params.id },
        { projection: { delta: 1, reason: 1, createdAt: 1 } },
      )
      .sort({ createdAt: -1 })
      .limit(30)
      .toArray()
    res.json(rows.map(publicRecord))
  })
  router.post('/owner/inventory/adjustments', async (req, res) => {
    const { variantId, delta, reason } = z
      .object({
        variantId: name,
        delta: z
          .int()
          .min(-1000000)
          .max(1000000)
          .refine((n) => n !== 0),
        reason: name,
      })
      .parse(req.body)
    await save(req, async (session) => {
      const result = await req.db.collection('products').updateOne(
        {
          active: true,
          variants: {
            $elemMatch: {
              _id: variantId,
              stockQty: { $gte: -delta, $lte: 1000000 - delta },
            },
          },
        },
        { $inc: { 'variants.$.stockQty': delta } },
        { session },
      )
      ensure(result.modifiedCount, 'Invalid stock adjustment.', 409)
      await req.db.collection('movements').insertOne(
        {
          variantId,
          delta,
          reason,
          actor: req.account.id,
          createdAt: new Date(),
        },
        { session },
      )
      return { variantId, delta }
    })
    res.sendStatus(204)
  })
  router.get('/owner/inventory', async (req, res) => {
    const { size, index } = paging(req.query)
    const filter = { active: true }
    if (req.query.category) filter.categoryId = name.parse(req.query.category)
    const status =
      req.query.status &&
      z.enum(['HEALTHY', 'CRITICAL', 'LOW']).parse(req.query.status)
    const result = await req.db
      .collection('products')
      .aggregate([
        { $match: filter },
        { $sort: { _id: 1 } },
        { $unwind: '$variants' },
        {
          $set: {
            status: {
              $cond: [
                { $lte: ['$variants.stockQty', '$variants.criticalThreshold'] },
                'CRITICAL',
                {
                  $cond: [
                    { $lte: ['$variants.stockQty', '$variants.lowThreshold'] },
                    'LOW',
                    'HEALTHY',
                  ],
                },
              ],
            },
          },
        },
        ...(status ? [{ $match: { status } }] : []),
        {
          $facet: {
            count: [{ $count: 'total' }],
            rows: [{ $skip: index * size }, { $limit: size }],
          },
        },
      ])
      .next()
    const content = result.rows.map((p) => stockRow(p, p.variants))
    res.json({
      content,
      totalPages: Math.ceil((result.count[0]?.total ?? 0) / size),
    })
  })
  router.post('/owner/inventory/restock-plan', async (req, res) => {
    const { categoryIds, useAi } = z
      .object({
        categoryIds: z.array(name).default([]),
        useAi: z.boolean().default(false),
      })
      .parse(req.body)
    const rows = await inventory(req.db)
    const items = rows
      .filter(
        (row) =>
          row.status !== 'HEALTHY' &&
          (!categoryIds.length || categoryIds.includes(row.categoryId)),
      )
      .sort(
        (a, b) => a.status.localeCompare(b.status) || a.quantity - b.quantity,
      )
      .map((row) => ({
        ...row,
        priority: row.status,
        suggestedQuantity:
          row.targetStock == null
            ? null
            : Math.max(0, row.targetStock - row.quantity),
        reason:
          row.quantity +
          ' ' +
          row.unit +
          ' left. Low threshold ' +
          row.lowThreshold +
          '.',
      }))
    const assisted = useAi && (await explain(items, env))
    res.json({
      items,
      summary: assisted
        ? 'AI reason codes checked against stock levels for up to 30 items.'
        : useAi
          ? 'AI is unavailable. Priorities use stock thresholds.'
          : 'Priorities use stock thresholds.',
    })
  })
}
