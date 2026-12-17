import { ensure, name, notify, once } from './common.mjs'

export function cancellations(router) {
  router.post('/owner/orders/:id/cancel', async (req, res) => {
    const reason = name.parse(req.body?.reason)
    const db = req.db
    res.json(
      await once(req, async (session) => {
        const order = await db.collection('orders').findOneAndUpdate(
          {
            _id: req.params.id,
            fulfillmentStatus: { $in: ['PLACED', 'PREPARING', 'READY'] },
            $or: [
              { mode: 'CASH', paymentStatus: 'UNPAID' },
              { mode: 'UTANG', paymentStatus: 'ON_CREDIT' },
            ],
          },
          {
            $set: {
              fulfillmentStatus: 'CANCELLED',
              paymentStatus: 'VOID',
              cancelledBy: req.account.id,
              cancelledAt: new Date(),
              cancellationReason: reason,
            },
          },
          { session },
        )
        ensure(order, 'Only open unpaid orders can be cancelled.', 409)
        if (order.mode === 'UTANG') {
          const ledger = db.collection('ledger')
          const charge = await ledger.findOne(
            { orderId: order._id, kind: 'CHARGE', userId: order.userId },
            { session },
          )
          ensure(
            charge?.cycleId && charge.amount === order.total,
            'Charge requires manual review.',
            409,
          )
          const scope = { userId: order.userId, cycleId: charge.cycleId }
          // Repayments are cycle-level, so a payment since this charge may apply to it.
          const repayment = await ledger.findOne(
            {
              ...scope,
              kind: 'REPAYMENT',
              createdAt: { $gte: charge.createdAt },
            },
            { session },
          )
          const pending = await db.collection('payments').findOne(
            {
              userId: order.userId,
              targetId: charge.cycleId,
              status: 'PENDING',
            },
            { session },
          )
          ensure(
            !repayment && !pending,
            'Review repayments before cancellation.',
            409,
          )
          const result = await db.collection('credit').updateOne(
            {
              _id: order.userId,
              cycleId: charge.cycleId,
              outstanding: { $gte: order.total },
            },
            { $inc: { outstanding: -order.total } },
            { session },
          )
          ensure(
            result.modifiedCount,
            'Credit changed. Review this order.',
            409,
          )
          await ledger.insertOne(
            {
              ...scope,
              kind: 'REVERSAL',
              amount: order.total,
              orderId: order._id,
              createdAt: new Date(),
            },
            { session },
          )
        }
        for (const item of order.items) {
          const result = await db
            .collection('products')
            .updateOne(
              {
                variants: {
                  $elemMatch: {
                    _id: item.variantId,
                    stockQty: { $lte: 1000000 - item.quantity },
                  },
                },
              },
              { $inc: { 'variants.$.stockQty': item.quantity } },
              { session },
            )
          ensure(
            result.modifiedCount,
            'Stock item unavailable. No changes made.',
            409,
          )
          await db
            .collection('movements')
            .insertOne(
              {
                variantId: item.variantId,
                orderId: order._id,
                actor: req.account.id,
                delta: item.quantity,
                reason: 'Order cancellation',
                createdAt: new Date(),
              },
              { session },
            )
        }
        await notify(
          db,
          session,
          order.userId,
          'ORDER_CANCELLED',
          order.reference + ' was cancelled.',
        )
        return { id: order._id, status: 'CANCELLED' }
      }),
    )
  })
}
