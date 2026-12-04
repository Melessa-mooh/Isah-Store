import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export type CartLine = { variantId: string; quantity: number }
type CartState = { lines: CartLine[]; setQuantity: (id: string, quantity: number) => void; clear: () => void }
const CartContext = createContext<CartState | null>(null)
const storageKey = 'isah-cart-v1'

function readCart(): CartLine[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]')
    if (!Array.isArray(stored)) return []
    return stored.filter((line): line is CartLine =>
      line && typeof line.variantId === 'string' && Number.isSafeInteger(line.quantity) && line.quantity > 0)
  } catch { return [] }
}
export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState(readCart)
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(lines)) } catch { /* Cart remains available in memory. */ }
  }, [lines])
  function setQuantity(id: string, quantity: number) {
    if (!Number.isSafeInteger(quantity) || quantity < 0) return
    setLines((current) => {
      const existing = current.some((line) => line.variantId === id)
      if (!quantity) return current.filter((line) => line.variantId !== id)
      if (existing) return current.map((line) => line.variantId === id ? { ...line, quantity } : line)
      return [...current, { variantId: id, quantity }]
    })
  }
  return <CartContext.Provider value={{lines, setQuantity, clear: () => setLines([])}}>{children}</CartContext.Provider>
}
export function useCart() {
  const cart = useContext(CartContext)
  if (!cart) throw new Error('CartProvider is required')
  return cart
}

