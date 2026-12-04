import { createPortal } from 'react-dom'
import { useState } from 'react'

type Row = {
  variantId: string
  productName: string
  variantLabel?: string
  suggestedQuantity?: number | null
  priority?: string
  reason?: string
}
export type Restock = { items: Row[]; summary?: string }

const headings = ['Variant ID', 'Product', 'Variant', 'Suggested quantity', 'Priority', 'Reason']
function cells(item: Row) {
  return [item.variantId, item.productName, item.variantLabel ?? '', item.suggestedQuantity ?? 'Needs owner input', item.priority ?? '', item.reason ?? '']
}

function csvCell(value: string | number) {
  const text = String(value)
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function RestockExport({ plan }: { plan: Restock }) {
  const [format, setFormat] = useState('csv')
  function download() {
    if (format === 'pdf') { window.print(); return }
    const csv = format === 'csv'
    const content = csv
      ? '\uFEFF' + [headings, ...plan.items.map(cells)].map(row => row.map(csvCell).join(',')).join('\r\n')
      : JSON.stringify(plan, null, 2)
    const url = URL.createObjectURL(new Blob([content], { type: csv ? 'text/csv;charset=utf-8' : 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'isah-restock-plan.' + format
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <div className="actions">
    <label>Export format<select value={format} onChange={event => setFormat(event.target.value)}>
      <option value="csv">CSV (Excel or Sheets)</option><option value="json">JSON</option><option value="pdf">Print / save as PDF</option>
    </select></label>
    <button className="button secondary" type="button" onClick={download}>{format === 'pdf' ? 'Print restock plan' : 'Download restock plan'}</button>
    {createPortal(<section className="restock-print"><h1>Isah Store restock plan</h1>
      {plan.summary && <p>{plan.summary}</p>}
      <table><thead><tr>{headings.map(title => <th key={title}>{title}</th>)}</tr></thead>
      <tbody>{plan.items.map(item => <tr key={item.variantId}>{cells(item).map((value, index) => <td key={index}>{value}</td>)}</tr>)}</tbody></table>
    </section>, document.body)}
  </div>
}
