import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Gift, Lightbulb, PanelLeft, ShieldCheck, Store, UserRound, Wallet } from 'lucide-react'
import { api, items, post, useApi, type Account, type Collection } from '../shared/api'
import { AnimatedIcon, Failure, type IconName } from '../shared/ui'
import { useCart } from '../features/cart/state'

type Nav = { path: string; title: string; icon: IconName }
const customer: Nav[] = [
  {path: '/', title: 'Home', icon: 'home'}, {path: '/store', title: 'Store', icon: 'store'},
  {path: '/orders', title: 'Orders', icon: 'orders'}, {path: '/payments', title: 'Payment', icon: 'payment'},
  {path: '/more', title: 'More', icon: 'more'},
]
const owner: Nav[] = [
  {path: '/owner', title: 'Overview', icon: 'chart'}, {path: '/owner/orders', title: 'Orders', icon: 'orders'},
  {path: '/owner/inventory', title: 'Inventory', icon: 'store'}, {path: '/owner/payments', title: 'Payments', icon: 'payment'},
  {path: '/owner/customers', title: 'Customers', icon: 'more'}, {path: '/owner/credit', title: 'Credit', icon: 'payment'},
  {path: '/owner/notifications', title: 'Notifications', icon: 'bell'},
]
type NotificationSummary = { readAt?: string | null }

function Navigation({ links, className, ordersCount }: { links: Nav[]; className: string; ordersCount: number }) {
  return <nav className={className} aria-label={className === 'mobile-tabs' ? 'Mobile navigation' : 'Main navigation'}>
    {links.map((entry, index) => <NavLink key={entry.path} aria-label={entry.title} end={index === 0} to={entry.path} title={entry.title}>
      <AnimatedIcon name={entry.icon} /><span>{entry.title}</span>{entry.path === '/owner/orders' && ordersCount > 0 && <b className="count" aria-label={ordersCount + ' unread order notices'}>{ordersCount}</b>}
    </NavLink>)}
  </nav>
}
export function Brand({ to = '/' }: { to?: string }) {
  return <Link className="brand" to={to}><span className="brand-icon"><Store size={23} strokeWidth={1.8} /></span><span>Isah Store<small>NEIGHBORHOOD STORE</small></span></Link>
}

export function Layout({ isOwner = false }: { isOwner?: boolean }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [logoutError, setLogoutError] = useState<unknown>()
  const account = useApi<Account>('/me')
  const authorized = account.data?.role === (isOwner ? 'OWNER' : 'CUSTOMER')
  const notifications = useApi<Collection<NotificationSummary & { type?: string }>>(isOwner ? '/owner/notifications' : '/me/notifications', authorized)
  const unread = items(notifications.data).filter((notice) => !notice.readAt)
  const unreadOrders = unread.filter((notice) => notice.type?.startsWith('ORDER')).length
  const links = isOwner ? owner : customer
  const cart = useCart()
  const location = useLocation()
  const navigate = useNavigate()
  const client = useQueryClient()
  const total = cart.lines.reduce((sum, line) => sum + line.quantity, 0)
  const current = [...links].reverse().find((entry) => location.pathname === entry.path)?.title
  const showOwnerNav = mobileOpen && isOwner
  async function logout() {
    setLogoutError(undefined)
    try {
      await api('/auth/logout', post({}))
      client.clear()
      navigate('/')
    } catch (error) { setLogoutError(error) }
  }
  return <div className={'shell' + (collapsed ? ' collapsed' : '')}>
    <a className="skip" href="#main">Skip to content</a>
    <aside className="sidebar">
      <Brand to={isOwner ? '/owner' : '/'} />
      <div className="nav-heading">{isOwner ? 'STORE MANAGEMENT' : 'MENU'}</div>
      <Navigation links={links} className="side-nav" ordersCount={unreadOrders} />
      {!isOwner && <div className="sidebar-extra">
        <div className="nav-heading">YOUR ACCOUNT</div>
        <NavLink to="/credit" title="Credit & agreements"><Wallet size={19} /><span>Credit &amp; agreements</span></NavLink>
        <NavLink to="/gifts" title="Gifts"><Gift size={19} /><span>Gifts</span></NavLink>
        <NavLink to="/recommendations" title="Suggest a product"><Lightbulb size={19} /><span>Suggest a product</span></NavLink>
      </div>}
      <div className="side-bottom">
        <Link to={isOwner ? '/' : '/owner'} className="workspace" title={isOwner ? 'Customer store' : 'Owner workspace'}><ShieldCheck size={19} /><span>{isOwner ? 'Customer store' : 'Owner workspace'}</span></Link>
        <button className="collapse-button" type="button" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <ChevronRight size={17} /> : <><ChevronLeft size={17} /><span>Collapse sidebar</span></>}</button>
      </div>
    </aside>
    <div className="workspace-main">
      <header className="topbar">
        <div className="topbar-title"><span className="desktop-context">{isOwner ? 'Owner workspace' : 'Customer store'}</span><span className="desktop-context separator">/</span><strong className="desktop-context">{current || 'Isah Store'}</strong><span className="mobile-brand"><Brand to={isOwner ? '/owner' : '/'} /></span></div>
        <div className="header-actions">
          {isOwner && <button className="icon-button owner-menu" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Store management menu" aria-expanded={showOwnerNav}><PanelLeft size={19} /></button>}
          <Link className="icon-button" to={isOwner ? '/owner/notifications' : '/notifications'} aria-label={'Notifications' + (unread.length ? ', ' + unread.length + ' unread' : '')}><AnimatedIcon name="bell" />{unread.length > 0 && <b className="count">{unread.length}</b>}</Link>
          {!isOwner && <Link className="icon-button cart-link" to="/cart" aria-label={'Cart, ' + total + ' items'}><AnimatedIcon name="cart" />{total > 0 && <b className="count">{total}</b>}</Link>}
          {account.data ? <button type="button" className="button secondary sign-in" onClick={() => void logout()}><UserRound size={17} />Sign out</button> : <Link className="button secondary sign-in" to={isOwner ? '/signin?role=owner' : '/signin'}><UserRound size={17} />Sign in</Link>}
        </div>
      </header>
      {showOwnerNav && <div className="mobile-owner-list" onClick={() => setMobileOpen(false)}><Navigation links={links} className="side-nav" ordersCount={unreadOrders} /></div>}
      <main id="main" className="main" tabIndex={-1}>{Boolean(logoutError) && <Failure error={logoutError} />}<Outlet /></main>
      {!isOwner && <Navigation links={links} className="mobile-tabs" ordersCount={0} />}
    </div>
  </div>
}

