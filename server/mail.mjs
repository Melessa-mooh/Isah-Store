import nodemailer from 'nodemailer'

export async function enqueue(db, session, userId, subject, path) {
  await db
    .collection('outbox')
    .insertOne(
      {
        userId,
        subject,
        path,
        attempts: 0,
        next: new Date(),
        createdAt: new Date(),
      },
      { session },
    )
}

// Explicit opt-in. Links require sign-in, no private media is sent by email.
export function startMail(env, database) {
  if (env.MAIL_ENABLED !== 'true') return () => {}
  if (
    !env.SMTP_HOST ||
    !env.SMTP_USER ||
    !env.SMTP_PASSWORD ||
    !env.MAIL_FROM ||
    !env.APP_ORIGIN?.startsWith('https://')
  )
    throw Error(
      'Complete HTTPS and mail configuration before enabling delivery.',
    )
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: 465,
    secure: true,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
    connectionTimeout: 10000,
    socketTimeout: 20000,
  })
  let busy = false
  const timer = setInterval(async () => {
    if (busy) return
    busy = true
    try {
      const db = await database()
      const queue = db.collection('outbox')
      const job = await queue.findOneAndUpdate(
        { attempts: { $lt: 5 }, next: { $lte: new Date() } },
        {
          $inc: { attempts: 1 },
          $set: { next: new Date(Date.now() + 300000) },
        },
        { sort: { next: 1 } },
      )
      if (!job) return
      const recipient = await db
        .collection('users')
        .findOne({
          status: 'ACTIVE',
          ...(job.userId === 'OWNER' ? { role: 'OWNER' } : { _id: job.userId }),
        })
      if (!recipient?.email) throw Error('No recipient')
      await transport.sendMail({
        from: env.MAIL_FROM,
        to: recipient.email,
        subject: job.subject,
        text:
          'Sign in to Isah Store to view this update. ' +
          new URL(job.path, env.APP_ORIGIN).href,
      })
      await queue.deleteOne({ _id: job._id })
    } catch {
      console.error('Store email unavailable. Check outbox and SMTP settings.')
    } finally {
      busy = false
    }
  }, 10000)
  timer.unref()
  return () => {
    clearInterval(timer)
    transport.close()
  }
}
