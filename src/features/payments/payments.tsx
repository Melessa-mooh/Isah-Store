import { Dropdown } from '../../shared/dropdown'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, dateLabel, items, label, money, post, useApi, usePaged, type Collection } from '../../shared/api'
import { Empty, Failure, PageTitle, QueryView } from '../../shared/ui'

type Payment = { id: string; reference?: string; amount: number; method: string; status: string; purpose: string; createdAt: string; proofFileId?: string }
type Method = { id: string; type: string; recipientDisplay?: string; qrUrl?: string }
type Credit = { cycleId?: string; outstanding: number }
type Submission = { fingerprint: string; key: string; paymentId?: string; fileId?: string; proofKey: string }

export function Payments({ history = false }: { history?: boolean }) {
  const payments = usePaged<Payment>('/me/payments')
  const methods = useApi<Collection<Method>>('/payment-methods', !history)
  const credit = useApi<Credit | null>('/me/credit', !history)
  const [selected, setSelected] = useState('')
  const [result, setResult] = useState<Payment>()
  const [error, setError] = useState<unknown>()
  const [pending, setPending] = useState(false)
  const attempt = useRef<Submission | undefined>(undefined)
  const method = items(methods.data).find((entry) => String(entry.id) === selected)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const file = data.get('proof')
    const reference = String(data.get('reference') || '').trim()
    if (!method || !credit.data?.cycleId || !(file instanceof File) || !file.size || !reference) return
    const request = {purpose: 'DEBT_REPAYMENT', targetId: credit.data.cycleId, amount: String(data.get('amount')), method: method.type}
    const fingerprint = JSON.stringify([request, reference, file.name, file.size, file.lastModified])
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = {fingerprint, key: crypto.randomUUID(), proofKey: crypto.randomUUID()}
    const submission = attempt.current
    setError(undefined); setResult(undefined); setPending(true)
    try {
      if (!submission.paymentId) submission.paymentId = (await api<Payment>('/payments', post(request, submission.key))).id
      if (!submission.fileId) {
        const evidence = new FormData()
        evidence.append('purpose', 'PAYMENT_PROOF'); evidence.append('file', file)
        submission.fileId = (await api<{id: string}>('/files', {method: 'POST', body: evidence})).id
      }
      const payment = await api<Payment | undefined>('/payments/' + encodeURIComponent(submission.paymentId) + '/proof', post({fileId: submission.fileId, reference}, submission.proofKey))
      const refreshed = await payments.refetch()
      setResult(payment || items(refreshed.data).find((entry) => entry.id === submission.paymentId))
      form.reset(); setSelected(''); attempt.current = undefined
    } catch (problem) { setError(problem) } finally { setPending(false) }
  }
  return <><PageTitle title={history ? 'Transaction history' : 'Payments'} description={history ? 'Review your submitted and verified payments.' : 'Use a configured payment method or pay cash in store.'} />
    {!history && <section className="panel form-page"><h2>Credit repayment</h2><QueryView result={credit}>{(account) => account?.outstanding ? <p>Outstanding balance <strong>{money.format(account.outstanding)}</strong></p> : <p>No outstanding balance.</p>}</QueryView>
    <QueryView result={methods}>{(configured) => <><p>Pay cash in store to receive a recorded receipt.</p>{credit.data?.cycleId && credit.data.outstanding > 0 && <form className="form-stack" onSubmit={submit}><label>Payment method<Dropdown label="Payment method" required value={selected} disabled={pending} onChange={setSelected}
        options={[{value: '', label: 'Choose a payment method'}, ...items(configured).filter(entry => entry.type !== 'CASH').map(entry => ({value: String(entry.id), label: label(entry.type)}))]} /></label>
    {method && <>{method.recipientDisplay && <p>Recipient <strong>{method.recipientDisplay}</strong></p>}{method.qrUrl && <img className="qr" src={method.qrUrl} alt="Configured payment QR code" />}<label>Amount in PHP<input name="amount" type="number" min="0.01" max={credit.data.outstanding} step="0.01" required disabled={pending} /></label><label>Payment reference<input name="reference" required disabled={pending} /></label><label>Receipt image<input type="file" name="proof" accept="image/*" required disabled={pending} /></label><button className="button primary" disabled={pending}>{pending ? 'Submitting…' : 'Submit receipt for verification'}</button></>}</form>}</>}</QueryView>
    {Boolean(error) && <Failure error={error} />}{result && <p role="status">Receipt submitted. Payment status is {label(result.status).toLowerCase()}.</p>}</section>}
    <section className="section"><h2>Payment records</h2><QueryView result={payments}>{(data) => <PaymentTable rows={items(data)} />}</QueryView></section>
  </>
}
function PaymentTable({ rows, action }: { rows: Payment[]; action?: (entry: Payment) => React.ReactNode }) {
  return rows.length ? <div className="table-wrap"><table><thead><tr><th>Date</th><th>Method</th><th>Purpose</th><th>Amount</th><th>Status</th>{action && <th>Review</th>}</tr></thead><tbody>{rows.map((entry) => <tr key={entry.id}><td>{dateLabel(entry.createdAt)}{entry.reference && <small>{entry.reference}</small>}</td><td>{label(entry.method)}</td><td>{label(entry.purpose)}</td><td>{money.format(entry.amount)}</td><td><span className="pill">{label(entry.status)}</span></td>{action && <td>{action(entry)}</td>}</tr>)}</tbody></table></div> : <Empty title="No payment records" />
}
export function OwnerPayments() {
  const records = usePaged<Payment>('/owner/payments')
  const [review, setReview] = useState<Payment>()
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (review && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [review])
  const requestKeys = useRef(new Map<string, string>())
  async function decide(approved: boolean, statement?: FormData) {
    if (!review) return
    const path = '/owner/payments/' + encodeURIComponent(review.id) + (approved ? '/confirm' : '/reject')
    const key = requestKeys.current.get(path) || crypto.randomUUID()
    requestKeys.current.set(path, key)
    setError(undefined); setBusy(true)
    try { await api(path, post(approved ? {
      settlementReference: statement?.get('reference'),
      receivedAmount: statement?.get('receivedAmount'),
      checkedStatement: statement?.has('checked'),
    } : {}, key)); setReview(undefined); await records.refetch() }
    catch (problem) { setError(problem) } finally { setBusy(false) }
  }
  return <><PageTitle title="Payment verification" description="Match submitted receipts against funds received before confirming." />
    {review && <dialog className="panel review-dialog" ref={dialog} aria-labelledby="review-title" onCancel={(event) => { event.preventDefault(); if (!busy) setReview(undefined) }}><h2 id="review-title">Review {money.format(review.amount)}</h2><p>Reference {review.reference || 'unavailable'}</p>{review.proofFileId && <p><a href={'/api/v1/files/' + encodeURIComponent(review.proofFileId) + '/download'}>Open payment evidence</a></p>}{Boolean(error) && <Failure error={error} />}<form className="form-stack" onSubmit={event => {
        event.preventDefault()
        void decide(true, new FormData(event.currentTarget))
      }}>
        <p>Check your receiving {label(review.method)} account independently. A screenshot alone cannot confirm payment.</p>
        <label>Statement reference<input name="reference" required maxLength={160} autoComplete="off" /></label>
        <label>Amount received<input name="receivedAmount" required type="number" step="0.01" min="0.01" /></label>
        <label className="check"><input type="checkbox" name="checked" required />I matched the incoming transfer on my statement.</label>
        <button className="button primary" disabled={busy}>Confirm funds received</button>
      </form><div className="actions"><button className="button secondary" disabled={busy} onClick={() => void decide(false)}>Reject receipt</button><button className="button secondary" disabled={busy} onClick={() => setReview(undefined)}>Close review</button></div></dialog>}
    <QueryView result={records}>{(data) => <PaymentTable rows={items(data)} action={(entry) => entry.status === 'PENDING' ? <button className="button secondary compact" disabled={busy} onClick={() => {setReview(entry); setError(undefined)}}>Review</button> : <span>Reviewed</span>} />}</QueryView>
  </>
}

