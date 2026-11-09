'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { AuthProvider, useAuth } from '@/components/auth-provider'
import { LoginView } from '@/views/login/login-view'
import { Skeleton } from '@/components/ui/skeleton'

function LoginGate() {
  const { user, loading } = useAuth()
  const router = useRouter()

  React.useEffect(() => {
    if (!loading && user) {
      router.replace('/')
    }
  }, [loading, user, router])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background bg-premium-radial">
        <Skeleton className="h-96 w-full max-w-md rounded-2xl" />
      </div>
    )
  }

  if (user) return null

  return <LoginView />
}

export default function LoginPage() {
  return (
    <AuthProvider>
      <LoginGate />
    </AuthProvider>
  )
}