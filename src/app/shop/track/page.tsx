'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { Store, ArrowLeft, Search, Package } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'

export default function TrackSearchPage() {
  const router = useRouter()
  const [orderNumber, setOrderNumber] = React.useState('')

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (orderNumber.trim()) {
      router.push(`/shop/track/${encodeURIComponent(orderNumber.trim())}`)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/40 glass-strong">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => router.push('/shop')}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
          <div className="flex items-center gap-2">
            <button onClick={() => router.push('/')} className="flex items-center gap-2 hover:opacity-80">
              <div className="h-8 w-8 rounded-lg bg-brand-gradient flex items-center justify-center">
                <Store className="h-4 w-4 text-white" />
              </div>
              <span className="font-bold text-sm">Track Your Order</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Package className="h-12 w-12 text-muted-foreground mb-3" />
            <h2 className="text-lg font-semibold mb-2">Track Your Order</h2>
            <p className="text-sm text-muted-foreground mb-6">Enter your order number to check the status</p>
            <form onSubmit={handleSearch} className="flex gap-2 w-full max-w-md">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  placeholder="e.g. ORD-20261011-001"
                  className="pl-9"
                  autoFocus
                />
              </div>
              <Button type="submit">Track</Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}