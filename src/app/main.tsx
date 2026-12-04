import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CartProvider } from '../features/cart/state'
import { AppRoutes } from './routes'
import './styles.css'

const client = new QueryClient({defaultOptions: {queries: {retry: false, staleTime: 15_000}}})
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}>
  <BrowserRouter><CartProvider><AppRoutes /></CartProvider></BrowserRouter>
</QueryClientProvider></StrictMode>)

