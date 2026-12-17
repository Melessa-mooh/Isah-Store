import { useEffect, useState, type ReactNode } from 'react'
import UseAnimations from 'react-useanimations'
import { barChart2, creditCard, home, menu, notification, packageIcon, searchToX, shoppingBag, shoppingCart } from 'react-useanimations/icons'
import { BarChart3, Bell, CreditCard, House, Menu, Package, Search, ShoppingBag, ShoppingCart, CircleAlert, Inbox } from 'lucide-react'
import type { UseQueryResult } from '@tanstack/react-query'

const animated = {
  home: [home, House], store: [shoppingBag, ShoppingBag], orders: [packageIcon, Package],
  payment: [creditCard, CreditCard], more: [menu, Menu], cart: [shoppingCart, ShoppingCart],
  search: [searchToX, Search], bell: [notification, Bell], chart: [barChart2, BarChart3],
} as const
export type IconName = keyof typeof animated

export function AnimatedIcon({ name, size = 20 }: { name: IconName; size?: number }) {
  const [reduce, setReduce] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => setReduce(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  const [animation, Fallback] = animated[name]
  return <span className="animated-icon" aria-hidden="true">{reduce
    ? <Fallback size={size} strokeWidth={1.7} />
    : <UseAnimations animation={animation} size={size} interaction="hover-replay" />}</span>
}

export function PageTitle({ section, title, description, action }: { section?: string; title: string; description?: string; action?: ReactNode }) {
  return <header className="page-title"><div>{section && <span className="eyebrow">{section}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</header>
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><Inbox size={25} aria-hidden="true" /><strong>{title}</strong>{children && <div>{children}</div>}</div>
}

export function Failure({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div className="failure" role="alert"><CircleAlert size={19} aria-hidden="true" /><span>{error instanceof Error ? error.message : 'Something went wrong.'}</span>{retry && <button type="button" className="button secondary compact" onClick={retry}>Retry</button>}</div>
}

export function QueryView<T>({ result, children }: { result: UseQueryResult<T> & {paging?:{index:number;total:number;go:(index:number)=>void}}; children: (data: Exclude<T,undefined>) => ReactNode }) {
  if (result.isPending) return <div className="empty" role="status"><span className="spinner" />Loading…</div>
  if (result.isError) return <Failure error={result.error} retry={() => { void result.refetch() }} />
  const p=result.paging
  return <>{children(result.data as Exclude<T,undefined>)}{p && (p.total>1 || p.index>0) && <div className="pagination">
    <button className="button secondary" disabled={p.index===0} onClick={()=>p.go(p.index-1)}>Previous</button>
    <span>Page {p.index+1} of {Math.max(1,p.total)}</span>
    <button className="button secondary" disabled={p.index+1>=p.total} onClick={()=>p.go(p.index+1)}>Next</button>
  </div>}</>
}
