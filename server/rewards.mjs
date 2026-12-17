import { z } from 'zod'
import { day, ensure, id, name, notify, once, transaction } from './common.mjs'

export function rewards(router) {
  router.post('/owner/campaigns', async (req, res) => {
    const input = z
      .object({
        campaignName: name,
        minimumStars: z.int().min(1).max(10000),
        endDate: z.iso.date().refine((d) => d >= day()),
      })
      .parse(req.body)
    res.json(
      await once(req, async (session) => {
        const row = { ...input, _id: id(), createdAt: new Date() }
        await req.db.collection('campaigns').insertOne(row, { session })
        return { id: row._id }
      }),
    )
  })
  router.get('/owner/campaigns', async (req, res) => {
    const rows = await req.db
      .collection('campaigns')
      .find({ endDate: { $gte: day() } })
      .sort({ endDate: 1 })
      .toArray()
    res.json(rows.map(({ _id, ...row }) => ({ ...row, id: _id })))
  })
  router.post('/owner/campaigns/:id/stars', async (req, res) => {
    const { userId, stars } = z
      .object({ userId: name, stars: z.int().min(1).max(10000) })
      .parse(req.body)
    res.json(
      await once(req, async (session) => {
        const campaign = await req.db
          .collection('campaigns')
          .findOne(
            { _id: req.params.id, endDate: { $gte: day() } },
            { session },
          )
        ensure(
          campaign &&
            (await req.db
              .collection('users')
              .findOne(
                { _id: userId, role: 'CUSTOMER', status: 'ACTIVE' },
                { session },
              )),
        )
        const {
          _id: campaignId,
          campaignName,
          endDate,
          minimumStars,
        } = campaign
        const key = JSON.stringify([campaignId, userId])
        const row = await req.db
          .collection('gifts')
          .findOneAndUpdate(
            { _id: key },
            {
              $inc: { stars },
              $setOnInsert: {
                campaignId,
                campaignName,
                userId,
                endDate,
                minimumStars,
                createdAt: new Date(),
                status: 'EARNING',
              },
            },
            { session, upsert: true, returnDocument: 'after' },
          )
        ensure(row.status === 'EARNING', 'Gift already earned.', 409)
        const status = row.stars >= minimumStars ? 'ELIGIBLE' : 'EARNING'
        await req.db
          .collection('gifts')
          .updateOne({ _id: key }, { $set: { status } }, { session })
        await notify(
          req.db,
          session,
          userId,
          'GIFT_STARS',
          campaignName + ' · ' + row.stars + ' stars',
        )
        return { status, stars: row.stars }
      }),
    )
  })
  router.post('/owner/campaigns/:id/claim', async (req, res) => {
    const userId = name.parse(req.body?.userId)
    await transaction(req, async (session) => {
      const result = await req.db.collection('gifts').updateOne(
        {
          userId,
          campaignId: req.params.id,
          status: 'ELIGIBLE',
          endDate: { $gte: day() },
        },
        {
          $set: {
            status: 'CLAIMED',
            claimedAt: new Date(),
            claimedBy: req.account.id,
          },
        },
        { session },
      )
      ensure(
        result.modifiedCount,
        'Not eligible, expired or already claimed.',
        409,
      )
      await notify(
        req.db,
        session,
        userId,
        'GIFT_CLAIMED',
        'Gift collected in store.',
      )
    })
    res.sendStatus(204)
  })
  router.post('/owner/payment-methods', async (req, res) => {
    const data = z
      .object({
        type: z.enum(['GCASH', 'BANK_TRANSFER']),
        recipientDisplay: name,
        active: z.boolean(),
      })
      .parse(req.body)
    await transaction(req, async (session) => {
      await req.db
        .collection('methods')
        .updateOne(
          { type: data.type },
          {
            $set: data,
            $setOnInsert: { _id: data.type, createdAt: new Date() },
          },
          { session, upsert: true },
        )
    })
    res.sendStatus(204)
  })
}
