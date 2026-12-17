import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { matchRoutes, Navigate, useLocation, type RouteObject } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api, ApiError, type Account } from '../../shared/api'
import { Empty, Failure } from '../../shared/ui'
import { useCart } from '../cart/state'

const Session = createContext<Account | null>(null)
export const useAccount = () => useContext(Session)
const memoryKey = 'isah-last-route'
const logoutKey = 'isah-logout'

function forgetRoute() {
  try { sessionStorage.removeItem(memoryKey) } catch { /* Storage may be disabled. */ }
}

export function signedOut() {
  forgetRoute()
  try { localStorage.setItem(logoutKey, String(Date.now())) } catch { /* Other tabs recheck on focus. */ }
  window.dispatchEvent(new Event('session-ended'))
}

function access(routes: RouteObject[], pathname: string) {
  const matches = matchRoutes(routes, pathname) ?? []
  return {
    owner: matches.some(m => m.route.handle === 'owner'),
    guest: matches.some(m => m.route.handle === 'guest'),
    protected: matches.some(m => m.route.handle === 'protected'),
    known: matches.length > 0 && matches.at(-1)?.route.path !== '*',
  }
}

function destination(routes: RouteObject[], account: Account | null, saved: string | null) {
  if (!account || !saved) return
  try {
    const { id, path } = JSON.parse(saved)
    if (id !== account.id || typeof path !== 'string' || !/^\/(?!\/)/.test(path) || /[\\\x00-\x1f]/.test(path)) return
    const url = new URL(path, location.origin)
    if (url.origin !== location.origin || url.pathname.startsWith('//') || /%2f|%5c/i.test(url.pathname)) return
    const rules = access(routes, url.pathname)
    if (rules.known && !rules.guest && (!rules.owner || account.role === 'OWNER'))
      return url.pathname + url.search
  } catch { /* Ignore invalid stored navigation. */ }
}

export function redirectTo(routes: RouteObject[], pathname: string, account: Account | null, saved: string | null) {
  const rules = access(routes, pathname)
  if (!account) return rules.owner || rules.protected ? '/signin' : null
  if (rules.guest || (rules.owner && account.role !== 'OWNER'))
    return destination(routes, account, saved) ?? (account.role === 'OWNER' ? '/owner' : '/')
  return null
}

export function SessionGate({ routes, children }: { routes: RouteObject[]; children: ReactNode }) {
  const { pathname, search } = useLocation()
  const [session, setSession] = useState<{ path: string; account: Account | null }>()
  const [error, setError] = useState<Error>()
  const client = useQueryClient()
  const cart = useCart()
  const account = session?.account
  const rules = access(routes, pathname)
  let saved = null
  try { saved = sessionStorage.getItem(memoryKey) } catch { /* Use dashboard. */ }
  const redirect = redirectTo(routes, pathname, account ?? null, saved)
  const ready = session?.path === pathname

  useLayoutEffect(() => {
    let controller: AbortController | undefined
    function accept(next: Account | null) {
      if (account && (account.id !== next?.id || account.role !== next?.role)) {
        client.clear()
        forgetRoute()
        if (account.id !== next?.id) cart.clear()
      }
      // A full reload can outlive the cookie while retaining the previous cart.
      try {
        const previous = localStorage.getItem('isah-cart-account')
        if (previous && previous !== next?.id) cart.clear()
        if (next) localStorage.setItem('isah-cart-account', next.id)
        else localStorage.removeItem('isah-cart-account')
      } catch { /* In-memory carts are cleared on identity changes above. */ }
      setError(undefined)
      setSession({ path: pathname, account: next })
    }
    function end() {
      controller?.abort()
      accept(null)
    }
    async function validate() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      try {
        const data = await api<Account>('/me', { signal, cache: 'no-store' })
        if (!signal.aborted) accept(data)
      } catch (problem) {
        if (signal.aborted) return
        if (problem instanceof ApiError && problem.status === 401) end()
        else setError(problem as Error)
      }
    }
    function storage(event: StorageEvent) { if (event.key === logoutKey) end() }
    function hide() { document.documentElement.style.visibility = 'hidden' }
    function show(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload()
      else document.documentElement.style.visibility = ''
    }
    if (!ready) void validate()
    const expiry = account?.expiresAt ? window.setTimeout(end, Math.max(0, account.expiresAt - Date.now())) : undefined
    window.addEventListener('session-ended', end)
    window.addEventListener('session-check', validate)
    window.addEventListener('focus', validate)
    window.addEventListener('storage', storage)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    return () => {
      controller?.abort()
      clearTimeout(expiry)
      window.removeEventListener('session-ended', end)
      window.removeEventListener('session-check', validate)
      window.removeEventListener('focus', validate)
      window.removeEventListener('storage', storage)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
    }
  }, [pathname, ready, account, client])

  useLayoutEffect(() => {
    if (!ready || redirect || error) return
    if (!account) return forgetRoute()
    if (rules.known) {
      try { sessionStorage.setItem(memoryKey, JSON.stringify({ id: account.id, path: pathname + search })) } catch { /* Optional. */ }
    }
  }, [ready, redirect, error, account, rules.known, pathname, search])

  if (error) return <Failure error={error} retry={() => window.location.reload()} />
  if (!ready) return <Empty title="Checking your session…" />
  if (redirect) return <Navigate replace to={redirect} />
  return <Session.Provider value={account ?? null} key={account?.id}>{children}</Session.Provider>
}
