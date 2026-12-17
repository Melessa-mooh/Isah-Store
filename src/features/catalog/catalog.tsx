import { Dropdown } from '../../shared/dropdown'
import { categoryOptions } from '../catalog/categories'
import { Storefront } from './storefront'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ClipboardList, CreditCard, MapPin, PackageOpen, Plus, ShoppingBag } from 'lucide-react'
import { items, money, query, useApi, type Collection } from '../../shared/api'
import { AnimatedIcon, Empty, PageTitle, QueryView } from '../../shared/ui'
import { useCart } from '../cart/state'

type Category = { id: string; name: string; parentId?: string | null }
export type Variant = { id: string; label: string; unit: string; price: number; stockQty?: number; inStock?: boolean }
export type Product = { id: string; name: string; description?: string; imageUrl?: string; categoryName?: string; variants: Variant[] }

const shortcuts = [
  { path: '/store', title: 'Browse the store', description: 'Find everyday essentials', icon: ShoppingBag, color: 'mint' },
  { path: '/orders', title: 'Track orders', description: 'Check your pickup status', icon: ClipboardList, color: 'cream' },
  { path: '/payments', title: 'Make a payment', description: 'View methods and receipts', icon: CreditCard, color: 'blue' },
]

export function Home() {
  const products = useApi<Collection<Product>>('/products?size=4')
  return <>

    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-content"><span className="hero-location"><MapPin size={15} /> In-store pickup</span><h1 id="hero-title">Your sari-sari<br />essentials.</h1><p>Order your everyday favorites online and pick them up at Isah Store.</p>
        <Link className="button hero-button" to="/store"><AnimatedIcon name="store" size={19} /> Shop the store</Link></div>
      <Storefront />
    </section>
    <section className="shortcuts" aria-label="Quick links">{shortcuts.map(({path, title, description, icon: Icon, color}) =>
      <Link key={path} className="shortcut" to={path}><span className={'shortcut-icon ' + color}><Icon size={23} strokeWidth={1.7} /></span><span><strong>{title}</strong><small>{description}</small></span></Link>
    )}</section>
    <section aria-labelledby="browse-title">
      <div className="section-heading"><div><h2 id="browse-title">Browse the catalog</h2><p>See what’s available for your next pickup.</p></div><Link className="button secondary" to="/store">View store</Link></div>
      <QueryView result={products}>{(records) => <ProductGrid products={items(records)} />}</QueryView>
    </section>
  </>
}

function ProductCard({ product }: { product: Product }) {
  const { lines, setQuantity } = useCart()
  const [choice, setChoice] = useState('')
  const [added, setAdded] = useState(false)
  const variant = product.variants.find((entry) => String(entry.id) === choice) || product.variants[0]
  const quantity = lines.find((entry) => entry.variantId === String(variant?.id))?.quantity || 0
  const inStock = variant?.inStock ?? (variant?.stockQty !== undefined && variant.stockQty > 0)
  const canAdd = !!variant && inStock && (variant.stockQty === undefined || quantity < variant.stockQty)
  return <article className="product">
    <div className="product-photo">{product.imageUrl ? <img src={product.imageUrl} alt="" loading="lazy" /> : <PackageOpen size={34} aria-hidden="true" />}</div>
    <div className="product-info">
      {product.categoryName && <small>{product.categoryName}</small>}<h3>{product.name}</h3>{product.description && <p>{product.description}</p>}
      {product.variants.length > 1 && <label className="product-variant">Variant<Dropdown label="Variant" value={String(variant.id)} onChange={id => { setChoice(id); setAdded(false) }}
        options={product.variants.map(entry => ({ value: String(entry.id), label: entry.label + ' \u00b7 ' + entry.unit }))} /></label>}
      {variant && <div className="product-meta"><strong>{money.format(variant.price)}</strong><span>{variant.label} · {variant.unit}</span></div>}
      <div className="product-bottom"><span className={inStock ? 'pill good' : 'pill'}>{inStock ? 'In stock' : 'Unavailable'}</span><button className="button secondary compact" disabled={!canAdd} onClick={() => { setQuantity(String(variant.id), quantity + 1); setAdded(true) }} aria-label={'Add ' + product.name + ' to cart'}><Plus size={16} />{added ? 'Add another' : 'Add'}</button></div>
      {added && <span className="sr-only" role="status">{quantity} in cart</span>}
    </div>
  </article>
}
function ProductGrid({ products }: { products: Product[] }) {
  return products.length ? <div className="product-grid">{products.map((product) => <ProductCard key={product.id} product={product} />)}</div> : <Empty title="No products found" />
}

export function Catalog() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('q') || '')
  const category = params.get('category') || ''
  const page = Math.max(0, Number(params.get('page')) || 0)
  const categories = useApi<Collection<Category>>('/categories')
  const products = useApi<Collection<Product>>('/products' + query({q: params.get('q') ?? '', category, page, size: 12}))
  function update(next: Record<string, string>) {
    const updated = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) value ? updated.set(key, value) : updated.delete(key)
    setParams(updated)
  }
  return <>
    <PageTitle section="SHOP" title="Store catalog" description="Choose items for in-store pickup." />
    <form className="filters" onSubmit={(event) => { event.preventDefault(); update({q: search.trim(), page: ''}) }}>
      <label className="search-field"><AnimatedIcon name="search" /><input aria-label="Search products" placeholder="Search products…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <button className="button primary" type="submit">Search</button>
      <label className="inline-label">Category<Dropdown label="Category" disabled={categories.isPending} value={category} onChange={category => update({category, page: ''})}
        options={[{value: '', label: categories.isPending ? 'Loading categories...' : 'All categories'}, ...categoryOptions(items(categories.data))]} /></label>
    </form>
    {categories.isError && !products.isError && <p className="muted" role="status">Categories are temporarily unavailable.</p>}
    <QueryView result={products}>{(records) => <><ProductGrid products={items(records)} />{!Array.isArray(records) && (records.totalPages ?? 0) > 1 && <nav className="pagination" aria-label="Catalog pages"><button className="button secondary" disabled={page === 0} onClick={() => update({page: String(page - 1)})}>Previous</button><span>Page {page + 1} of {records.totalPages}</span><button className="button secondary" disabled={page + 1 >= (records.totalPages ?? 0)} onClick={() => update({page: String(page + 1)})}>Next</button></nav>}</>}</QueryView>
  </>
}

