import { z } from 'zod'
import multer from 'multer'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { amount, day, ensure, id, notify, transaction } from './common.mjs'
import { enqueue } from './mail.mjs'

const upload = multer({
  limits: { files: 1, fileSize: 5 * 1024 * 1024, fields: 6 },
})
const deadline = z.iso.date().refine((date) => date >= day())
const terms =
  'Revolving credit. No interest. Repay by the due date. Only verified payments restore credit. No purchases after the due date.'
async function photo(file) {
  try {
    const input = sharp(file.buffer, { limitInputPixels: 16000000 })
    if (['png', 'webp', 'jpeg'].includes((await input.metadata()).format))
      return await input
        .rotate()
        .resize({
          width: 1200,
          height: 1200,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .flatten({ background: 'white' })
        .jpeg()
        .toBuffer()
  } catch {
    /* Invalid image */
  }
  ensure(false, 'Provide a valid JPEG, PNG or WebP image.', 400)
}

async function agreementPdf(application, signature, signedAt) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([595, 842])
  const lines = [
    'Isah Store | Credit agreement v1',
    'Agreement ' + application._id,
    'Customer ' + application.customerName,
    'Approved limit PHP ' + (application.approvedLimit / 100).toFixed(2),
    'Due ' + application.dueDate,
    ...terms.split('. ').map((s) => s.replace(/\.$/, '') + '.'),
    'Signed ' + signedAt.toISOString(),
  ]
  let y = 780
  for (const line of lines) {
    for (const chunk of line.match(/.{1,68}/gu) ?? []) {
      page.drawText(chunk.replace(/[^\x20-\xff]/gu, '?'), {
        x: 45,
        y,
        size: 12,
      })
      y -= 25
    }
  }
  const image = await pdf.embedJpg(signature)
  page.drawImage(image, { x: 45, y: 140, ...image.scaleToFit(300, 145) })
  return Buffer.from(await pdf.save())
}

export function credit(router, env) {
  router.get('/me/credit/application', async (req, res) => {
    const row = await req.db
      .collection('applications')
      .findOne(
        { userId: req.account.id },
        { projection: { photo: 0 }, sort: { createdAt: -1 } },
      )
    if (row?.status === 'OFFERED' && row.dueDate < day()) row.status = 'EXPIRED'
    res.json(
      row
        ? {
            id: row._id,
            status: row.status,
            terms,
            approvedLimit: row.approvedLimit / 100 || null,
            dueDate: row.dueDate,
          }
        : null,
    )
  })
  router.post('/me/credit/apply', upload.single('photo'), async (req, res) => {
    const input = z
      .object({
        requestedLimit: amount,
        requestedDueDate: deadline,
        consent: z.literal('yes'),
      })
      .parse(req.body)
    ensure(
      req.account.role === 'CUSTOMER' && req.account.email,
      'Use a verified customer account.',
      403,
    )
    const image = await photo(req.file)
    const userId = req.account.id
    await transaction(req, async (session) => {
      ensure(
        !(await req.db
          .collection('credit')
          .findOne({ _id: userId }, { session })),
        'An agreement already exists. Contact the store.',
        409,
      )
      await req.db
        .collection('applications')
        .updateOne(
          { userId, status: 'OFFERED', dueDate: { $lt: day() } },
          { $set: { open: false, status: 'EXPIRED' } },
          { session },
        )
      await req.db
        .collection('applications')
        .insertOne(
          {
            _id: id(),
            userId,
            customerName: req.account.legalName,
            ...input,
            open: true,
            status: 'PENDING',
            photo: image,
            createdAt: new Date(),
          },
          { session },
        )
      await notify(
        req.db,
        session,
        'OWNER',
        'CREDIT_REQUEST',
        'Credit application received.',
      )
    })
    res.sendStatus(204)
  })
  router.get('/owner/credit/applications/:id/photo', async (req, res) => {
    const row = await req.db
      .collection('applications')
      .findOne({ _id: req.params.id, status: 'PENDING' })
    ensure(row?.photo)
    res.type('image/jpeg').send(Buffer.from(row.photo.buffer))
  })
  router.post('/owner/credit/applications/:id/review', async (req, res) => {
    const decision = z
      .discriminatedUnion('decision', [
        z.object({ decision: z.literal('DECLINE') }),
        z.object({
          decision: z.literal('OFFER'),
          approvedLimit: amount,
          dueDate: deadline,
          identityVerified: z.literal(true),
        }),
      ])
      .parse(req.body)
    const offer = decision.decision === 'OFFER'
    await transaction(req, async (session) => {
      const row = await req.db
        .collection('applications')
        .findOneAndUpdate(
          { _id: req.params.id, status: 'PENDING' },
          {
            $set: {
              ...decision,
              status: offer ? 'OFFERED' : 'DECLINED',
              open: offer,
              reviewedBy: req.account.id,
              reviewedAt: new Date(),
            },
            $unset: { photo: 1 },
          },
          { session },
        )
      ensure(row, 'Application already reviewed.', 409)
      if (offer)
        ensure(
          decision.approvedLimit <= row.requestedLimit,
          'Offer cannot exceed requested limit.',
          400,
        )
      await notify(
        req.db,
        session,
        row.userId,
        'CREDIT_REVIEW',
        offer
          ? 'Review and sign your credit agreement.'
          : 'Credit application declined.',
      )
    })
    res.sendStatus(204)
  })
  router.post(
    '/me/credit/applications/:id/sign',
    upload.single('signature'),
    async (req, res) => {
      const userId = req.account.id
      const filter = {
        _id: req.params.id,
        userId,
        status: 'OFFERED',
        dueDate: { $gte: day() },
      }
      const app = await req.db
        .collection('applications')
        .findOne(filter, { projection: { photo: 0 } })
      ensure(
        app && req.body.accept === 'yes',
        'Review a current offer before signing.',
        409,
      )
      const createdAt = new Date()
      const pdf = await agreementPdf(app, await photo(req.file), createdAt)
      await transaction(req, async (session) => {
        const result = await req.db
          .collection('applications')
          .updateOne(
            filter,
            { $set: { open: false, status: 'SIGNED' } },
            { session },
          )
        ensure(result.modifiedCount, 'Offer no longer available.', 409)
        const details = {
          approvedLimit: app.approvedLimit,
          dueDate: app.dueDate,
          status: 'ACTIVE',
          createdAt,
        }
        await req.db
          .collection('agreements')
          .insertOne(
            { _id: app._id, userId, termsVersion: '1', terms, pdf, ...details },
            { session },
          )
        await req.db
          .collection('credit')
          .insertOne(
            {
              _id: userId,
              cycleId: id(),
              agreementId: app._id,
              outstanding: 0,
              ...details,
            },
            { session },
          )
        if (env.MAIL_ENABLED === 'true')
          await enqueue(
            req.db,
            session,
            userId,
            'Your signed agreement is available',
            '/credit',
          )
        await notify(
          req.db,
          session,
          'OWNER',
          'CREDIT_SIGNED',
          'A customer signed a credit agreement.',
        )
      })
      res.sendStatus(204)
    },
  )
  router.get('/owner/agreements/:id/download', async (req, res) => {
    const agreement = await req.db
      .collection('agreements')
      .findOne({ _id: req.params.id })
    ensure(agreement?.pdf)
    res
      .attachment('agreement.pdf')
      .type('application/pdf')
      .send(Buffer.from(agreement.pdf.buffer))
  })
}
