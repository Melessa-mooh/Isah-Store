import { lazy, Suspense, type ReactNode } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { Access, Auth, CreditPage, Gifts, More, Notifications, Profile, Recommendations } from '../features/account/account'
import { Cart } from '../features/cart/cart'
import { Catalog, Home } from '../features/catalog/catalog'
import { OrderDetail, Orders } from '../features/orders/orders'

import { OwnerPayments, Payments } from '../features/payments/payments'
import { Empty, PageTitle } from '../shared/ui'
import { Layout } from './layout'

const OwnerDashboard = lazy(() => import('../features/owner/owner').then((module) => ({default: module.DashboardPage})))
const OwnerInventory = lazy(() => import('../features/owner/owner').then((module) => ({default: module.Inventory})))
const OwnerCustomers = lazy(() => import('../features/owner/owner').then((module) => ({default: module.OwnerRecords})))

const customer = (content: ReactNode) => <Access>{content}</Access>
const owner = (content: ReactNode) => <Access owner><Suspense fallback={<Empty title="Loading owner workspace…" />}>{content}</Suspense></Access>
export function AppRoutes() {
  return <Routes>
    <Route element={<Layout />}>
      <Route index element={<Home />} />
      <Route path="store" element={<Catalog />} />
      <Route path="cart" element={<Cart />} />
      <Route path="signin" element={<Auth key="signin" />} />
      <Route path="register" element={<Auth key="register" register />} />
      <Route path="more" element={<More />} />
      <Route path="orders" element={customer(<Orders />)} />
      <Route path="orders/:id" element={customer(<OrderDetail />)} />
      <Route path="payments" element={customer(<Payments />)} />
      <Route path="profile" element={customer(<Profile />)} />
      <Route path="credit" element={customer(<CreditPage />)} />
      <Route path="gifts" element={customer(<Gifts />)} />
      <Route path="recommendations" element={customer(<Recommendations />)} />
      <Route path="history" element={customer(<Payments history />)} />
      <Route path="notifications" element={customer(<Notifications />)} />
      <Route path="*" element={<Empty title="Page not found"><Link to="/">Return home</Link></Empty>} />
    </Route>
    <Route path="owner" element={<Layout isOwner />}>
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
  </Routes>
}

