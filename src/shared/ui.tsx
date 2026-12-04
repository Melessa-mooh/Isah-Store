import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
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

export function QueryView<T>({ result, children }: { result: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (result.isPending) return <div className="empty" role="status"><span className="spinner" />Loading…</div>
  if (result.isError) return <Failure error={result.error} retry={() => { void result.refetch() }} />
  return children(result.data)
}

export function SignInNotice({ owner = false }: { owner?: boolean }) {
  return <Empty title={owner ? 'Sign in with your store owner account' : 'Sign in to your account'}><Link className="button primary" to={owner ? '/signin?role=owner' : '/signin'}>Sign in</Link></Empty>
}

