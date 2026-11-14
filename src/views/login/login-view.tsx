// Grox Supermarket — modern login view
// Professional gradient brand design (green → orange)
'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles, Store, ArrowRight, Loader2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { APP_NAME } from '@/lib/constants'

export function LoginView() {
  const { login } = useAuth()
  const router = useRouter()
  const [emailOrUsername, setEmailOrUsername] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [showPassword, setShowPassword] = React.useState(false)
  const [loading, setLoading] = React.useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!emailOrUsername || !password) {
      toast.error('Please enter both email/username and password')
      return
    }

    // Show a loading popup so the user knows the login is being processed
    const loadingId = toast.loading('Signing in…')

    setLoading(true)
    try {
      const user = await login(emailOrUsername, password)
      toast.success(`Welcome back, ${user.username}! You are now signed in.`, { id: loadingId })

      // All roles go to home — AppShell auto-switches CASHIER to POS view
      router.push('/')
    } catch (err: any) {
      // Replace the loading popup with a specific error message
      const message = err?.message || err?.error || 'Login failed. Please check your credentials and try again.'
      toast.error(message, { id: loadingId })
    } finally {
      setLoading(false)
    }
  }


  return (
    <div className="min-h-screen w-full bg-background relative overflow-hidden">
      {/* Premium gradient background — green → amber → orange radial wash */}
      <div className="absolute inset-0 bg-premium-radial" />
      <div className="absolute inset-0 bg-grid-pattern opacity-50" />

      {/* Decorative gradient orbs */}
      <div className="pointer-events-none absolute -top-40 -left-40 h-[28rem] w-[28rem] rounded-full bg-brand-gradient opacity-20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 h-[28rem] w-[28rem] rounded-full bg-brand-gradient opacity-15 blur-[120px]" />
      <div className="pointer-events-none absolute top-1/3 right-1/4 h-64 w-64 rounded-full bg-brand-amber opacity-15 blur-[100px]" />

      <div className="relative z-10 min-h-screen flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-5xl grid lg:grid-cols-2 gap-8 items-center">
          {/* LEFT — branding & features (hidden on mobile) */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6 }}
            className="hidden lg:flex flex-col gap-8"
          >
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full glass px-3 py-1.5 text-xs font-medium text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                <span>Next-gen retail operating system</span>
              </div>
              <h1 className="text-5xl xl:text-6xl font-bold tracking-tight leading-[1.05]">
                Run your supermarket
                <br />
                <span className="text-brand-gradient">like clockwork.</span>
              </h1>
              <p className="text-lg text-muted-foreground max-w-md">
                A modern POS &amp; ERP system with bullet-proof ledger sync, real-time inventory,
                and role-aware workflows — built for Nigerian retail.
              </p>
            </div>

            <div className="grid gap-4">
              {[
                { icon: ShieldCheck, title: 'Atomic ledger sync', desc: 'Every sale, return, and payment runs in a single transaction. Balances never drift.' },
                { icon: Store, title: 'Cashier-grade speed', desc: 'Barcode-driven scanning, persistent carts, ESC/POS receipt printing.' },
                { icon: Sparkles, title: 'Real-time insights', desc: 'Live dashboards with sales trends, top products, and stock valuation.' },
              ].map((f) => (
                <motion.div
                  key={f.title}
                  whileHover={{ x: 4 }}
                  className="flex items-start gap-4 glass rounded-xl p-4"
                >
                  <div className="rounded-lg bg-brand-gradient p-2.5 text-white shrink-0">
                    <f.icon className="h-5 w-5" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="font-semibold text-sm">{f.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>

          {/* RIGHT — login card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="w-full max-w-md mx-auto"
          >
            <div className="glass-strong rounded-2xl shadow-xl overflow-hidden">
              {/* Brand gradient header strip */}
              <div className="h-1.5 bg-brand-gradient" />

              <div className="p-8 pb-6 border-b border-border/60">
                <div className="flex items-center gap-3 mb-6">
                  <div className="relative">
                    <div className="absolute inset-0 bg-brand-gradient blur-md opacity-50" />
                    <div className="relative h-11 w-11 rounded-xl bg-brand-gradient flex items-center justify-center glow-brand-strong">
                      <Store className="h-5 w-5 text-white" />
                    </div>
                  </div>
                  <div>
                    <div className="text-xl font-bold tracking-tight">{APP_NAME}</div>
                    <div className="text-xs text-muted-foreground">POS &amp; ERP System</div>
                  </div>
                </div>
                <h2 className="text-2xl font-bold tracking-tight">Welcome back</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Sign in to access your dashboard
                </p>
              </div>

              {/* Form */}
              <form onSubmit={handleSubmit} className="p-8 pt-6 space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Email or Username
                  </Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="email"
                      type="text"
                      placeholder="admin@grox.com"
                      value={emailOrUsername}
                      onChange={(e) => setEmailOrUsername(e.target.value)}
                      className="pl-9 h-11 bg-background"
                      autoComplete="username"
                      autoFocus
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Password
                    </Label>
                    <button
                      type="button"
                      className="text-xs text-primary hover:text-primary/80 transition-colors"
                      onClick={() => toast.info('Contact your administrator to reset your password')}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-9 pr-9 h-11 bg-background"
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 text-sm font-semibold bg-brand-gradient hover:opacity-90 text-white border-0 glow-brand"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      Sign in
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              </form>

              {/* Footer */}
              <div className="px-8 py-4 bg-brand-soft border-t border-border/40 flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  © {new Date().getFullYear()} {APP_NAME}
                </p>
                <button
                  type="button"
                  onClick={() => window.location.href = '/'}
                  className="text-xs text-primary hover:text-primary/80 transition-colors flex items-center gap-1"
                >
                  ← Back to Store
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  )
}