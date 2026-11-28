// Grox Supermarket — Zustand store for client state
// Persistent cart + auth state for the cashier POS flow
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CartItem, SafeUser } from '@/lib/types'

interface AppState {
  // Auth
  user: SafeUser | null
  setUser: (user: SafeUser | null) => void

  // Cart (POS)
  cart: CartItem[]
  cartCustomer: { id: string; name: string } | null
  cartPaymentMode: string
  addToCart: (item: CartItem) => void
  updateCartQty: (productId: string, qty: number, type?: 'RETAIL' | 'WHOLESALE') => void
  removeFromCart: (productId: string, type?: 'RETAIL' | 'WHOLESALE') => void
  clearCart: () => void
  setCartCustomer: (c: { id: string; name: string } | null) => void
  setCartPaymentMode: (mode: string) => void

  // UI
  sidebarCollapsed: boolean
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void

  // Active view
  activeView: string
  setActiveView: (view: string) => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      user: null,
      setUser: (user) => set({ user }),

      cart: [],
      cartCustomer: null,
      cartPaymentMode: 'CASH',
      addToCart: (item) => {
        const cart = get().cart
        const existing = cart.find(c => c.productId === item.productId && c.type === item.type)
        if (existing) {
          set({
            cart: cart.map(c =>
              c === existing
                ? { ...c, quantity: c.quantity + item.quantity, subtotal: (c.quantity + item.quantity) * c.price }
                : c
            ),
          })
        } else {
          set({ cart: [...cart, item] })
        }
      },
      // Match by productId + type: the same product can sit in the cart as
      // both a RETAIL and a WHOLESALE line — updating one must not touch the other.
      updateCartQty: (productId, qty, type) =>
        set({
          cart: get().cart.map(c =>
            c.productId === productId && (!type || c.type === type)
              ? { ...c, quantity: qty, subtotal: qty * c.price }
              : c
          ),
        }),
      removeFromCart: (productId, type) =>
        set({
          cart: get().cart.filter(
            c => !(c.productId === productId && (!type || c.type === type))
          ),
        }),
      clearCart: () => set({ cart: [], cartCustomer: null, cartPaymentMode: 'CASH' }),
      setCartCustomer: (c) => set({ cartCustomer: c }),
      setCartPaymentMode: (mode) => set({ cartPaymentMode: mode }),

      sidebarCollapsed: false,
      toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

      activeView: 'dashboard',
      setActiveView: (view) => set({ activeView: view }),
    }),
    {
      name: 'grox-storage',
      partialize: (state) => ({
        cart: state.cart,
        cartCustomer: state.cartCustomer,
        cartPaymentMode: state.cartPaymentMode,
        sidebarCollapsed: state.sidebarCollapsed,
        activeView: state.activeView,
      }),
    }
  )
)