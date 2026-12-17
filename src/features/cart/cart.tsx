import { Dropdown } from '../../shared/dropdown'
import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { api, money, post } from '../../shared/api'
import { Empty, Failure, PageTitle } from '../../shared/ui'
import { useCart } from './state'

type Mode = 'CASH' | 'UTANG'
type Quote = { quoteId: string; total: number; items: { variantId: string; productName: string; variantLabel?: string; quantity: number; unitPrice: number; subtotal: number }[] }
type PlacedOrder = { id: string; reference: string }

export function Cart() {
  const cart = useCart()
  const [mode, setMode] = useState<Mode>('CASH')
  const [attempt, setAttempt] = useState<{ quote: Quote; key: string; fingerprint: string }>()
  const placing = useRef(false)
  const navigate = useNavigate()
  const client = useQueryClient()
  const fingerprint = JSON.stringify({items: cart.lines, mode})
  const active = attempt?.fingerprint === fingerprint ? attempt : undefined
  const quote = useMutation({mutationFn: () => api<Quote>('/orders/quote', post({items: cart.lines, mode})),
    onSuccess: (response) => setAttempt({quote: response, key: crypto.randomUUID(), fingerprint})})
  const checkout = useMutation({mutationFn: (request: NonNullable<typeof attempt>) => api<PlacedOrder>('/orders', post({
      quoteId: request.quote.quoteId, mode, paymentMethod: mode === 'CASH' ? 'CASH' : undefined,
    }, request.key)),
    onSettled: () => { placing.current = false },
    onSuccess: (order) => { cart.clear(); void client.invalidateQueries(); navigate('/orders/' + encodeURIComponent(order.id)) }})
  const pending = quote.isPending || checkout.isPending
  return <><PageTitle section="SHOP" title="Your cart" description="Review prices and availability before placing your order." />
    {!cart.lines.length ? <Empty title="Your cart is empty"><Link className="button primary" to="/store">Shop the store</Link></Empty> :
      <div className="two-column"><div className="panel"><div className="section-heading"><h2>Items</h2><Link to="/store">Continue shopping</Link></div>
        <ul className="records plain">{cart.lines.map((line, index) => {
          const row = active?.quote.items.find((item) => String(item.variantId) === line.variantId)
          return <li key={line.variantId}><div><strong>{row?.productName || 'Selected item ' + (index + 1)}</strong>{row?.variantLabel && <p>{row.variantLabel}</p>}{row && <p>{money.format(row.subtotal)}</p>}</div><div className="quantity"><button className="button secondary compact" disabled={pending || line.quantity <= 1} aria-label="Decrease quantity" onClick={() => cart.setQuantity(line.variantId, line.quantity - 1)}>−</button><span>{line.quantity}</span><button className="button secondary compact" disabled={pending} aria-label="Increase quantity" onClick={() => cart.setQuantity(line.variantId, line.quantity + 1)}>+</button><button className="button secondary compact" disabled={pending} onClick={() => cart.setQuantity(line.variantId, 0)}>Remove</button></div></li>
        })}</ul>
      </div><section className="panel form-stack"><h2>Order summary</h2><label>Purchase mode<Dropdown label="Purchase mode" value={mode} disabled={pending} onChange={value => { setMode(value as Mode); setAttempt(undefined); checkout.reset() }}
        options={[{ value: 'CASH', label: 'Cash at pickup' }, { value: 'UTANG', label: 'Utang' }]} /></label>
      {active && <div className="summary-total"><span>Total</span><strong>{money.format(active.quote.total)}</strong></div>}
      {quote.isError && <Failure error={quote.error} />}{checkout.isError && <Failure error={checkout.error} />}
      {active ? <><button className="button primary" disabled={pending} onClick={() => { if (!placing.current) { placing.current = true; checkout.mutate(active) } }}>{checkout.isPending ? 'Placing order…' : 'Place order'}</button><button className="button secondary" disabled={pending} onClick={() => { checkout.reset(); quote.mutate() }}>Refresh quote</button></> : <button className="button primary" disabled={pending} onClick={() => { checkout.reset(); quote.mutate() }}>{quote.isPending ? 'Checking…' : 'Review order'}</button>}
      <p className="muted">Pick up your order at Isah Store.</p>
    </section></div>}
  </>
}

