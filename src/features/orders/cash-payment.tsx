import { useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, money, post } from '../../shared/api'
import { Failure } from '../../shared/ui'

type Receipt = { file: File; note: string; key: string; id?: string }

export function CashPayment({
  orderId,
  total,
}: {
  orderId: string
  total: number
}) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const attempt = useRef<Receipt | undefined>(undefined)

  async function collect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const file =
      form.querySelector<HTMLInputElement>('input[type=file]')?.files?.[0]
    const note = String(new FormData(form).get('note') ?? '').trim()
    if (!file?.size || !note)
      return setError(new Error('Add a receipt photo and a pickup note.'))
    if (attempt.current?.file !== file || attempt.current.note !== note)
      attempt.current = { file, note, key: crypto.randomUUID() }
    const receipt = attempt.current
    setBusy(true)
    setError(undefined)
    try {
      if (!receipt.id) {
        const data = new FormData()
        data.set('purpose', 'PAYMENT_PROOF')
        data.set('file', file)
        receipt.id = (
          await api<{ id: string }>('/files', { method: 'POST', body: data })
        ).id
      }
      await api(
        '/owner/orders/' + encodeURIComponent(orderId) + '/cash-payment',
        post(
          { amount: total.toFixed(2), evidenceFileId: receipt.id, note },
          receipt.key,
        ),
      )
      await client.invalidateQueries()
    } catch (problem) {
      setError(problem)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="form-stack panel" onSubmit={collect}>
      <h2>Collect cash at pickup</h2>
      <label>
        Receipt photo (up to 10 MB)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          required
        />
      </label>
      <label>
        Pickup note
        <input name="note" maxLength={160} required disabled={busy} />
      </label>
      <label className="check">
        <input type="checkbox" required disabled={busy} />I received{' '}
        {money.format(total)} in cash.
      </label>
      {Boolean(error) && <Failure error={error} />}
      <button className="button primary" disabled={busy}>
        {busy ? 'Recording payment...' : 'Record cash payment'}
      </button>
    </form>
  )
}
