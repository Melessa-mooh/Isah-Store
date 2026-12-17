import { useQueryClient } from '@tanstack/react-query'
import { CashPayment } from './cash-payment'
import { Dropdown } from '../../shared/dropdown'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, dateLabel, items, label, money, patch, post, query, useApi, type Collection } from '../../shared/api'
import { Empty, Failure, PageTitle, QueryView } from '../../shared/ui'

type Order = { id: string; reference: string; customerName?: string; mode: string; total: number; paymentStatus: string; fulfillmentStatus: string; createdAt: string; pickupInstructions?: string; pickupCode?: string;
  items?: { id?: string; productName: string; variantLabel: string; unit: string; quantity: number; unitPrice: number; subtotal: number }[] }
const statuses = ['PLACED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED']
const nextStatus: Record<string, string> = {PLACED: 'PREPARING', PREPARING: 'READY', READY: 'COMPLETED'}

export function Orders({ owner = false }: { owner?: boolean }) {
  const [params, setParams] = useSearchParams()
  const path = owner ? '/owner/orders' : '/me/orders'
  const page = Math.max(0, Number(params.get('page')) || 0)
  const list = useApi<Collection<Order>>(path + query({ page, size: 20, status: params.get('status') || '', mode: params.get('mode') || '', q: params.get('q') || '', from: params.get('from') || '', to: params.get('to') || '' }))
  return <><PageTitle section={owner ? 'STORE MANAGEMENT' : 'YOUR ACCOUNT'} title="Orders" description={owner ? 'Review orders, payment status, and pickups.' : 'Check your order history and pickup status.'} />
    <form className="filters" key={params.toString()} onSubmit={(event) => {
      event.preventDefault()
      const filters = new URLSearchParams()
      for (const [key, value] of new FormData(event.currentTarget)) if (value) filters.set(key, String(value))
      setParams(filters)
    }}>
      {owner && <label>Customer<input name="q" defaultValue={params.get('q') ?? ''} placeholder="Search by name" /></label>}
      <label>Pickup status<Dropdown label="Pickup status" name="status" defaultValue={params.get('status') ?? ''}
        options={[{value: '', label: 'All statuses'}, ...statuses.map(value => ({value, label: label(value)}))]} /></label>
      <label>Purchase mode<Dropdown label="Purchase mode" name="mode" defaultValue={params.get('mode') ?? ''}
        options={[{value: '', label: 'All modes'}, {value: 'CASH', label: 'Cash'}, {value: 'UTANG', label: 'Utang'}]} /></label>
      {owner && <><label>From<input type="date" name="from" defaultValue={params.get('from') ?? ''} /></label><label>To<input type="date" name="to" defaultValue={params.get('to') ?? ''} /></label></>}
      <button className="button primary">Apply filters</button>
    </form>
    <QueryView result={list}>{(data) => items(data).length ? <>
      <div className="table-wrap"><table><thead><tr><th>Order</th>{owner && <th>Customer</th>}<th>Mode</th><th>Pickup</th><th>Payment</th><th>Total</th></tr></thead><tbody>{items(data).map((row) => <tr key={row.id}><td><Link to={(owner ? '/owner/orders/' : '/orders/') + encodeURIComponent(row.id)}>{row.reference}</Link><small>{dateLabel(row.createdAt)}</small></td>{owner && <td>{row.customerName}</td>}<td>{label(row.mode)}</td><td><span className="pill">{label(row.fulfillmentStatus)}</span></td><td>{label(row.paymentStatus)}</td><td>{money.format(row.total)}</td></tr>)}</tbody></table></div>
      {!Array.isArray(data) && (data.totalPages ?? 0) > 1 && <nav className="pagination" aria-label="Order pages">{[-1, 1].map((delta) => <button className="button secondary" key={delta} disabled={page + delta < 0 || page + delta >= (data.totalPages ?? 0)} onClick={() => {const next = new URLSearchParams(params); next.set('page', String(page + delta)); setParams(next)}}>{delta < 0 ? 'Previous' : 'Next'}</button>)}</nav>}
    </> : <Empty title="No orders match your filters" />}</QueryView>
  </>
}

export function OrderDetail({ owner = false }: { owner?: boolean }) {
  const { id = '' } = useParams()
  const path = (owner ? '/owner/orders/' : '/me/orders/') + encodeURIComponent(id)
  const record = useApi<Order>(path)
  const client = useQueryClient()
  async function cancel(reason: string) {
    setBusy(true); setProblem(undefined)
    try {
      await api(path + '/cancel', post({reason}, crypto.randomUUID()))
      await client.invalidateQueries()
    } catch (error) { setProblem(error) } finally { setBusy(false) }
  }
  const [problem, setProblem] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  async function update(status: string) {
    setBusy(true); setProblem(undefined)
    try { await api(path + '/status', patch({status})); await record.refetch() }
    catch (error) { setProblem(error) } finally { setBusy(false) }
  }
  return <QueryView result={record}>{(order) => <><PageTitle title={'Order ' + order.reference} description={dateLabel(order.createdAt)} action={<Link className="button secondary" to={owner ? '/owner/orders' : '/orders'}>All orders</Link>} />
      <section className="panel"><dl className="details"><div><dt>Purchase mode</dt><dd>{label(order.mode)}</dd></div><div><dt>Pickup status</dt><dd>{label(order.fulfillmentStatus)}</dd></div><div><dt>Payment status</dt><dd>{label(order.paymentStatus)}</dd></div>{owner && order.customerName && <div><dt>Customer</dt><dd>{order.customerName}</dd></div>}{order.pickupCode && <div><dt>Pickup code</dt><dd>{order.pickupCode}</dd></div>}</dl>
        {order.pickupInstructions && <p>{order.pickupInstructions}</p>}{Boolean(problem) && <Failure error={problem} />}
        {owner && order.mode === 'CASH' && order.paymentStatus === 'UNPAID' && order.fulfillmentStatus === 'READY'
          ? <CashPayment key={order.id} orderId={order.id} total={order.total} />
          : owner && nextStatus[order.fulfillmentStatus] && <button className="button primary" disabled={busy} onClick={() => void update(nextStatus[order.fulfillmentStatus])}>Mark as {label(nextStatus[order.fulfillmentStatus]).toLowerCase()}</button>}
        {owner && nextStatus[order.fulfillmentStatus] && ['UNPAID','ON_CREDIT'].includes(order.paymentStatus) &&
          <details><summary>Cancel order and restore stock</summary>
            <form className="form-stack" onSubmit={event => {
              event.preventDefault()
              void cancel(String(new FormData(event.currentTarget).get('reason')))
            }}>
              <p>Stock will be returned immediately. Credit orders with pending or subsequent repayments require review.</p>
              <label>Cancellation reason<input name="reason" required maxLength={160} /></label>
              <label className="check"><input type="checkbox" required />Confirm cancellation</label>
              <button disabled={busy} className="button secondary">Cancel and restore stock</button>
            </form>
          </details>}
      </section><section className="section"><h2>Order items</h2><div className="table-wrap"><table><thead><tr><th>Product</th><th>Variant</th><th>Quantity</th><th>Unit price</th><th>Subtotal</th></tr></thead><tbody>{order.items?.map((line, index) => <tr key={line.id ?? index}><td>{line.productName}</td><td>{line.variantLabel} · {line.unit}</td><td>{line.quantity}</td><td>{money.format(line.unitPrice)}</td><td>{money.format(line.subtotal)}</td></tr>)}</tbody><tfoot><tr><th colSpan={4}>Total</th><td>{money.format(order.total)}</td></tr></tfoot></table></div></section>
    </>}</QueryView>
}

