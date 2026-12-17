import { Dropdown } from '../../shared/dropdown'
import { InventoryDialog, type Stock, type Editor } from './inventory-dialog'
import { RestockExport, type Restock } from './restock-export'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { BadgeDollarSign, Boxes, CalendarDays, ChartNoAxesCombined, CircleAlert, Wallet } from 'lucide-react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, items, label, money, post, query, useApi, type Collection } from '../../shared/api'
import { Empty, Failure, PageTitle, QueryView } from '../../shared/ui'

type Dashboard = { netSales?: number; verifiedCollections?: number; outstandingCredit?: number; overdueBalance?: number; pendingOrders?: number; pendingPayments?: number; lowStockCount?: number;
  trend?: { date: string; netSales: number; verifiedCollections: number }[] }
function currentMonth() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date()).filter((entry) => entry.type === 'year' || entry.type === 'month').map((entry) => entry.value).join('-')
}
const metrics = [
  ['netSales', 'Net sales', ChartNoAxesCombined, 'mint'], ['verifiedCollections', 'Verified collections', BadgeDollarSign, 'cream'],
  ['outstandingCredit', 'Outstanding credit', Wallet, 'blue'], ['overdueBalance', 'Overdue balance', CircleAlert, 'rose'],
] as const
export function DashboardPage() {
  const [month, setMonth] = useState(currentMonth)
  const [year, monthNumber] = month.split('-').map(Number)
  const from = month + '-01'
  const to = month + '-' + new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const dates = query({from, to})
  const dashboard = useApi<Dashboard>('/owner/dashboard' + dates)
  return <><PageTitle section="STORE MANAGEMENT" title="Store overview" description="Monitor sales, collections, credit, and store operations." action={<label className="month-control"><CalendarDays size={18} aria-hidden="true" /><span className="sr-only">Reporting month</span><input type="month" value={month} onChange={(event) => {if (event.target.value) setMonth(event.target.value)}} /></label>} />
  <QueryView result={dashboard}>{(details) => <>
    <div className="metrics">{metrics.map(([key, title, Icon, color]) => <article className="metric" key={key}><span className={'shortcut-icon ' + color}><Icon size={22} /></span><span>{title}</span><strong>{typeof details[key] === 'number' ? money.format(details[key]) : '—'}</strong></article>)}</div>
    <div className="two-column section"><section className="panel"><div className="section-heading"><div><h2>Sales and collections</h2><p>Daily activity in Philippine pesos</p></div><a className="button secondary compact" href={'/api/v1/owner/reports/sales' + query({from, to, format: 'csv'})}>Export sales</a></div>
      {details.trend?.length ? <><div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={details.trend} accessibilityLayer><CartesianGrid strokeDasharray="4 4" vertical={false} /><XAxis dataKey="date" minTickGap={30} /><YAxis width={64} /><Tooltip formatter={(value) => typeof value === 'number' ? money.format(value) : value} /><Legend /><Line name="Net sales" type="monotone" dataKey="netSales" stroke="#235c43" strokeWidth={3} dot={false} isAnimationActive={false} /><Line name="Verified collections" type="monotone" dataKey="verifiedCollections" stroke="#95610c" strokeWidth={2} strokeDasharray="5 3" dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div><details className="chart-data"><summary>View chart data</summary><div className="table-wrap"><table><thead><tr><th>Date</th><th>Net sales</th><th>Collections</th></tr></thead><tbody>{details.trend.map((point) => <tr key={point.date}><td>{point.date}</td><td>{money.format(point.netSales)}</td><td>{money.format(point.verifiedCollections)}</td></tr>)}</tbody></table></div></details></> : <Empty title="No activity in this period" />}
    </section><section className="panel"><h2>Needs attention</h2><ul className="records plain">{[
      ['/owner/orders', 'Pending orders', details.pendingOrders], ['/owner/payments', 'Pending payments', details.pendingPayments], ['/owner/inventory?status=LOW', 'Low stock', details.lowStockCount],
    ].map(([path, title, value]) => <li key={path}><Link to={String(path)}>{title}</Link><strong>{value ?? '—'}</strong></li>)}</ul></section></div>
  </>}</QueryView></>
}


export function Inventory() {
  const [editor, setEditor] = useState<Editor>()
  const [message, setMessage] = useState('')
  const statusOptions = ['HEALTHY', 'LOW', 'CRITICAL']
  const [status, setStatus] = useState(new URLSearchParams(location.search).get('status') || '')
  const [plan, setPlan] = useState<Restock>()
  const [badPlan, setBadPlan] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const stock = useApi<Collection<Stock>>('/owner/inventory' + query({status, size: 100}))
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setBadPlan(undefined); setPlan(undefined)
    try { setPlan(await api<Restock>('/owner/inventory/restock-plan', post({categoryIds: [], useAi: new FormData(event.currentTarget).has('ai')}))) }
    catch (problem) { setBadPlan(problem) } finally { setBusy(false) }
  }
  return <><PageTitle section="STORE MANAGEMENT" title="Inventory" description="Review stock levels and plan replenishment." action={<a className="button secondary" href="/api/v1/owner/reports/inventory?format=csv">Export inventory</a>} />
    {editor && <InventoryDialog editor={editor} close={notice=>{
      setEditor(undefined)
      if (notice) {
        setMessage(notice)
        setPlan(undefined)
        setBadPlan(undefined)
      }
    }}/>}
    {message && <p className="inventory-message" role="status">{message}</p>}
    <div className="filters">
      <button type="button" className="button primary" disabled={busy} onClick={()=>setEditor({kind:'product'})}>Add product</button>
      <button type="button" className="button secondary" disabled={busy} onClick={()=>setEditor({kind:'category'})}>Add category</button>
      <label>Stock status<Dropdown label="Stock status" value={status} onChange={setStatus}
        options={[{value: '', label: 'All statuses'}, ...statusOptions.map(value => ({value, label: label(value)}))]} /></label></div>
    <QueryView result={stock}>{(data) => items(data).length ? <div className="table-wrap"><table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Critical</th><th>Low</th><th>Target</th><th>Status</th><th>Actions</th></tr></thead><tbody>{items(data).map((entry) => <tr key={entry.variantId}><td>{entry.productName}<small>{entry.variantLabel}</small></td><td>{entry.categoryName}</td><td>{money.format(entry.price)}</td><td>{entry.quantity} {entry.unit}</td><td>{entry.criticalThreshold}</td><td>{entry.lowThreshold}</td><td>{entry.targetStock ?? "—"}</td><td><span className={'pill ' + (entry.status === 'HEALTHY' ? 'good' : entry.status === 'LOW' ? 'warning' : 'critical')}>{label(entry.status)}</span></td><td><div className="actions">
        <button className="button secondary compact" disabled={busy} onClick={()=>setEditor({kind:'adjust',row:entry})}>Adjust stock</button>
        <button className="button secondary compact" disabled={busy} onClick={()=>setEditor({kind:'edit',row:entry})}>Edit variant</button>
      </div></td></tr>)}</tbody></table></div> : <Empty title="No matching stock records" />}</QueryView>
    <section className="panel section"><div className="section-heading"><h2><Boxes size={22} /> Restock plan</h2></div><form className="actions" onSubmit={generate}><label className="check"><input type="checkbox" name="ai" defaultChecked />Request AI priorities and explanations</label><button className="button primary" disabled={busy}>{busy ? 'Generating…' : 'Generate plan'}</button></form>{Boolean(badPlan) && <Failure error={badPlan} />}
      {plan?.summary && <p role='status'>{plan.summary}</p>}
      {plan && plan.items.length > 0 && <RestockExport plan={plan} />}
      {plan && (plan.items.length ? <ul className="records plain">{plan.items.map((entry) => <li key={entry.variantId}><div><strong>{entry.productName}</strong>{entry.variantLabel && <span> · {entry.variantLabel}</span>}{entry.priority && <p>Priority: {entry.priority}</p>}{entry.reason && <p>{entry.reason}</p>}</div><span>{entry.suggestedQuantity ?? 'Quantity needs owner input'}</span></li>)}</ul> : <Empty title="No variants need restocking" />)}
    </section>
  </>
}
type Customer = {id: string; legalName: string; email?: string; phone?: string; status: string}
type Application = {id: string; customerName: string; requestedLimit: number; requestedDueDate: string; status: string}
export function OwnerRecords({ credit = false }: { credit?: boolean }) {
  const customers = useApi<Collection<Customer>>('/owner/customers', !credit)
  const applications = useApi<Collection<Application>>('/owner/credit/applications', credit)
  return <><PageTitle section="STORE MANAGEMENT" title={credit ? 'Credit applications' : 'Customers'} />
    {credit ? <QueryView result={applications}>{(data) => items(data).length ? <ul className="records">{items(data).map((row) => <li key={row.id}><div><strong>{row.customerName}</strong><p>{money.format(row.requestedLimit)} · {row.requestedDueDate}</p></div><span className="pill">{label(row.status)}</span></li>)}</ul> : <Empty title="No credit applications" />}</QueryView>
      : <QueryView result={customers}>{(data) => items(data).length ? <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Mobile</th><th>Status</th></tr></thead><tbody>{items(data).map((row) => <tr key={row.id}><td>{row.legalName}</td><td>{row.email}</td><td>{row.phone}</td><td>{label(row.status)}</td></tr>)}</tbody></table></div> : <Empty title="No customers found" />}</QueryView>}
  </>
}

