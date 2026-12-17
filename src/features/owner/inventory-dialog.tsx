import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  api,
  dateLabel,
  items,
  patch,
  post,
  useApi,
  type Collection,
} from '../../shared/api'
import { Failure, QueryView } from '../../shared/ui'

export type Stock = {
  variantId: string
  version: number
  productName: string
  variantLabel: string
  unit: string
  price: number
  categoryName: string
  quantity: number
  criticalThreshold: number
  lowThreshold: number
  targetStock?: number
  status: string
}

type Category = { id: string; name: string; parentId?: string }
type Movement = { id: string; delta: number; reason: string; createdAt: string }
export type Editor =
  { kind: 'product' | 'category' } | { kind: 'adjust' | 'edit'; row: Stock }

const titles = {
  product: 'Add product',
  category: 'Add category',
  adjust: 'Adjust stock',
  edit: 'Edit variant',
}

function VariantFields({ prefix, row }: { prefix: string; row?: Stock }) {
  return (
    <div className="inventory-fields">
      <label>
        Variant
        <input
          required
          maxLength={160}
          name={prefix + 'label'}
          defaultValue={row?.variantLabel}
          placeholder="Size or flavor"
        />
      </label>
      <label>
        Unit
        <input
          required
          maxLength={160}
          name={prefix + 'unit'}
          defaultValue={row?.unit}
          placeholder="Piece, bag, bottle…"
        />
      </label>
      <label>
        Price (₱)
        <input
          required
          type="number"
          min="0.01"
          max="999999999.99"
          step="0.01"
          name={prefix + 'price'}
          defaultValue={row?.price}
        />
      </label>
      {!row && (
        <label>
          Opening stock
          <input
            required
            type="number"
            min="0"
            max="1000000"
            name={prefix + 'stockQty'}
          />
        </label>
      )}
      <label>
        Critical level
        <input
          required
          type="number"
          min="0"
          max="1000000"
          name={prefix + 'criticalThreshold'}
          defaultValue={row?.criticalThreshold}
        />
      </label>
      <label>
        Low level
        <input
          required
          type="number"
          min="0"
          max="1000000"
          name={prefix + 'lowThreshold'}
          defaultValue={row?.lowThreshold}
        />
      </label>
      <label>
        Target stock
        <input
          type="number"
          min="0"
          max="1000000"
          name={prefix + 'targetStock'}
          defaultValue={row?.targetStock}
          placeholder="Optional"
        />
      </label>
    </div>
  )
}

function readVariant(data: FormData, prefix: string) {
  const field = (key: string) => String(data.get(prefix + key) ?? '').trim()
  const criticalThreshold = Number(field('criticalThreshold'))
  const lowThreshold = Number(field('lowThreshold'))
  const targetStock = field('targetStock')
    ? Number(field('targetStock'))
    : undefined
  if (
    criticalThreshold > lowThreshold ||
    (targetStock !== undefined && targetStock < lowThreshold)
  ) {
    throw new Error(
      'Set the critical level at or below the low level, and the target at or above it.',
    )
  }
  return {
    label: field('label'),
    unit: field('unit'),
    price: field('price'),
    criticalThreshold,
    lowThreshold,
    targetStock,
  }
}

function Adjustment({ row }: { row: Stock }) {
  const [direction, setDirection] = useState('add')
  const [amount, setAmount] = useState('')
  const available = direction === 'add' ? 1000000 - row.quantity : row.quantity
  const history = useApi<Movement[]>(
    '/owner/variants/' + encodeURIComponent(row.variantId) + '/movements',
  )
  return (
    <>
      <div className="inventory-fields">
        <label>
          Action
          <select
            name="direction"
            value={direction}
            onChange={(event) => setDirection(event.target.value)}
          >
            <option value="add">Add stock</option>
            <option value="remove" disabled={!row.quantity}>
              Remove stock
            </option>
          </select>
        </label>
        <label>
          Quantity
          <input
            required
            type="number"
            name="quantity"
            min="1"
            max={available}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
      </div>
      <p role="status">
        On hand <strong>{row.quantity}</strong> {row.unit} · After adjustment{' '}
        <strong>
          {row.quantity + (direction === 'add' ? 1 : -1) * Number(amount)}
        </strong>
      </p>
      <label>
        Reason
        <input
          required
          name="reason"
          maxLength={160}
          placeholder="Delivery, damaged goods, recount…"
        />
      </label>
      <details>
        <summary>Recent stock movements</summary>
        <QueryView result={history}>
          {(rows) => (
            <ul className="records plain">
              {rows.map((item) => (
                <li key={item.id}>
                  <span>
                    {item.reason}
                    <br />
                    <small>{dateLabel(item.createdAt)}</small>
                  </span>
                  <strong>
                    {item.delta > 0 ? '+' : ''}
                    {item.delta}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </QueryView>
      </details>
    </>
  )
}

export function InventoryDialog({
  editor,
  close,
}: {
  editor: Editor
  close: (message?: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const client = useQueryClient()
  const [keys, setKeys] = useState([0])
  const nextKey = useRef(1)
  const attempt = useRef<{ body: string; key: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const categories = useApi<Collection<Category>>(
    '/categories',
    editor.kind === 'product' || editor.kind === 'category',
  )
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  async function create(path: string, payload: object) {
    const body = JSON.stringify(payload)
    if (attempt.current?.body !== body)
      attempt.current = { body, key: crypto.randomUUID() }
    await api(path, post(payload, attempt.current.key))
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError(undefined)
    try {
      switch (editor.kind) {
        case 'category':
          await create('/owner/categories', {
            name: data.get('name'),
            parentId: data.get('parentId') || undefined,
          })
          break
        case 'product': {
          const variants = keys.map((key) => ({
            ...readVariant(data, key + '.'),
            stockQty: Number(data.get(key + '.stockQty')),
          }))
          await create('/owner/products', {
            name: data.get('name'),
            categoryId: data.get('categoryId'),
            description: data.get('description'),
            imageUrl: data.get('imageUrl') || undefined,
            variants,
          })
          break
        }
        case 'adjust':
          await create('/owner/inventory/adjustments', {
            variantId: editor.row.variantId,
            delta:
              Number(data.get('quantity')) *
              (data.get('direction') === 'add' ? 1 : -1),
            reason: data.get('reason'),
          })
          break
        case 'edit':
          await api(
            '/owner/variants/' + encodeURIComponent(editor.row.variantId),
            patch({ ...readVariant(data, ''), version: editor.row.version }),
          )
      }
      await client.invalidateQueries({
        predicate: ({ queryKey }) =>
          /^\/(categories|products|owner\/(inventory|variants|dashboard))/.test(
            String(queryKey[0]),
          ),
      })
      close(
        {
          category: 'Category added.',
          product: 'Product added to the catalog.',
          adjust: 'Stock updated.',
          edit: 'Variant updated.',
        }[editor.kind],
      )
    } catch (problem) {
      setError(problem)
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="panel review-dialog inventory-editor"
      aria-labelledby="editor-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) close()
      }}
    >
      <form className="form-stack" onSubmit={submit}>
        <h2 id="editor-title">{titles[editor.kind]}</h2>
        {'row' in editor && (
          <p>
            {editor.row.productName} · {editor.row.variantLabel}
          </p>
        )}
        <fieldset disabled={busy} className="form-stack inventory-inputs">
          {(editor.kind === 'product' || editor.kind === 'category') && (
            <>
              <label>
                {editor.kind === 'product' ? 'Product name' : 'Category name'}
                <input required name="name" maxLength={160} />
              </label>
              <QueryView result={categories}>
                {(data) =>
                  editor.kind === 'product' ? (
                    <label>
                      Category
                      <select name="categoryId" required>
                        <option value="">Choose a category</option>
                        {items(data).map((c) => (
                          <option
                            disabled={
                              ['medicine', 'alcohol'].includes(c.id) ||
                              c.parentId === 'medicine'
                            }
                            value={c.id}
                            key={c.id}
                          >
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label>
                      Parent category
                      <select name="parentId">
                        <option value="">Top-level category</option>
                        {items(data)
                          .filter((c) => !c.parentId)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  )
                }
              </QueryView>
            </>
          )}
          {editor.kind === 'product' && (
            <>
              <label>
                Description
                <textarea name="description" rows={2} maxLength={1500} />
              </label>
              <label>
                Photo URL
                <input
                  name="imageUrl"
                  type="url"
                  pattern="https://.+"
                  placeholder="https://… (optional)"
                />
              </label>
              {keys.map((key, index) => (
                <fieldset className="variant-group" key={key}>
                  <legend>Variant {index + 1}</legend>
                  <VariantFields prefix={key + '.'} />
                  {keys.length > 1 && (
                    <button
                      type="button"
                      className="button secondary compact"
                      onClick={() => setKeys(keys.filter((k) => k !== key))}
                    >
                      Remove variant
                    </button>
                  )}
                </fieldset>
              ))}
              <button
                className="button secondary"
                type="button"
                disabled={keys.length >= 100}
                onClick={() => setKeys([...keys, nextKey.current++])}
              >
                Add another variant
              </button>
            </>
          )}
          {editor.kind === 'edit' && (
            <VariantFields row={editor.row} prefix="" />
          )}
          {editor.kind === 'adjust' && <Adjustment row={editor.row} />}
        </fieldset>
        {Boolean(error) && <Failure error={error} />}
        <div className="actions">
          <button
            className="button primary"
            disabled={
              busy || (editor.kind === 'product' && !categories.isSuccess)
            }
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => close()}
          >
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  )
}
