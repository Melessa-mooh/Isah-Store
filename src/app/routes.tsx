import { SessionGate } from '../features/account/session'
import { lazy, Suspense, type ReactNode } from 'react'
import { createRoutesFromElements, Link, Route, useRoutes } from 'react-router-dom'
import { Auth, CreditPage, Gifts, More, Notifications, Profile, Recommendations } from '../features/account/account'
import { Cart } from '../features/cart/cart'
import { Catalog, Home } from '../features/catalog/catalog'
import { OrderDetail, Orders } from '../features/orders/orders'

import { OwnerPayments, Payments } from '../features/payments/payments'
import { Empty, PageTitle } from '../shared/ui'
import { Layout } from './layout'

const OwnerDashboard = lazy(() => import('../features/owner/owner').then((module) => ({default: module.DashboardPage})))
const OwnerInventory = lazy(() => import('../features/owner/owner').then((module) => ({default: module.Inventory})))
const OwnerCustomers = lazy(() => import('../features/owner/owner').then((module) => ({default: module.OwnerRecords})))

const owner = (content: ReactNode) => <Suspense fallback={<Empty title="Loading owner workspace…" />}>{content}</Suspense>
export const routes = createRoutesFromElements(<>
    <Route element={<Layout />}>
      <Route index element={<Home />} />
      <Route path="store" element={<Catalog />} />
      <Route path="cart" element={<Cart />} />
      <Route path="dashboard" handle="protected" element={<Home />} />
      <Route path="login" handle="guest" element={<Auth />} />
      <Route path="signin" handle="guest" element={<Auth key="signin" />} />
      <Route path="register" handle="guest" element={<Auth key="register" register />} />
      <Route path="more" element={<More />} />
      <Route path="orders" handle="protected" element={<Orders />} />
      <Route path="orders/:id" handle="protected" element={<OrderDetail />} />
      <Route path="payments" handle="protected" element={<Payments />} />
      <Route path="profile" handle="protected" element={<Profile />} />
      <Route path="credit" handle="protected" element={<CreditPage />} />
      <Route path="gifts" handle="protected" element={<Gifts />} />
      <Route path="recommendations" handle="protected" element={<Recommendations />} />
      <Route path="history" handle="protected" element={<Payments history />} />
      <Route path="notifications" handle="protected" element={<Notifications />} />
      <Route path="*" element={<Empty title="Page not found"><Link to="/">Return home</Link></Empty>} />
    </Route>
    <Route path="owner" handle="owner" element={<Layout isOwner />}>
      <Route index element={owner(<OwnerDashboard />)} />
      <Route path="orders" element={owner(<Orders owner />)} />
      <Route path="orders/:id" element={owner(<OrderDetail owner />)} />
      <Route path="inventory" element={owner(<OwnerInventory />)} />
      <Route path="payments" element={owner(<OwnerPayments />)} />
      <Route path="customers" element={owner(<OwnerCustomers />)} />
      <Route path="credit" element={owner(<OwnerCustomers credit />)} />
      <Route path="notifications" element={owner(<Notifications owner />)} />
      <Route path="*" element={<><PageTitle title="Page not found" /><Link to="/owner">Return to the owner workspace</Link></>} />
    </Route>
</>)

export function AppRoutes() {
  const pages = useRoutes(routes)
  return <SessionGate routes={routes}>{pages}</SessionGate>
}
