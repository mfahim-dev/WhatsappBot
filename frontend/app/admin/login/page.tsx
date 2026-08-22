'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react'
import api from '@/lib/api'
import { clearQueryCache } from '@/lib/queryCache'

export default function AdminLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError('')

    try {
      const res: any = await api.post('/auth/admin-login', {
        email: email.trim().toLowerCase(),
        password,
      })

      const user = res?.data?.user || res?.data

      if (user?.role !== 'ADMIN') {
        await api.post('/auth/admin-logout')
        setError('This account is not the website owner account.')
        return
      }

      clearQueryCache()
      router.push('/admin')
      router.refresh()
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Invalid administrator credentials')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-deep p-4 text-white">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-brand-dark shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="border-b border-white/10 bg-white/[.04] p-8 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand-deep shadow-lg shadow-brand-soft/20">
            <ShieldCheck size={28} />
          </span>
          <h1 className="display-font mt-4 text-3xl">Website Owner Login</h1>
          <p className="mt-1 text-xs text-brand-soft/70">
            Secure access to platform operations, tenants, quotas, payments, and audit history.
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleLogin} className="space-y-4 p-8">
          {error && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="admin-email" className="block text-xs font-semibold uppercase tracking-wider text-brand-soft/70">
              Admin Email Address
            </label>
            <input
              type="email"
              id="admin-email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@yourcompany.com"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-brand-soft/40 outline-none focus:border-brand-soft focus:ring-1 focus:ring-brand-soft"
            />
          </div>

          <div>
            <label htmlFor="admin-password" className="block text-xs font-semibold uppercase tracking-wider text-brand-soft/70">
              Owner Password
            </label>
            <div className="relative mt-1.5">
              <Lock size={16} className="pointer-events-none absolute left-3.5 top-3.5 text-brand-soft/40" />
              <input
                type={showPassword ? 'text' : 'password'}
                id="admin-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-white/10 bg-white/5 py-3 pl-10 pr-12 text-sm text-white placeholder:text-brand-soft/40 outline-none focus:border-brand-soft focus:ring-1 focus:ring-brand-soft"
              />
              <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)} className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-brand-soft/60 transition hover:bg-white/10 hover:text-white">
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !email.trim() || !password}
            className="mt-2 w-full rounded-xl bg-brand-soft py-3.5 text-xs font-bold uppercase tracking-wider text-brand-deep shadow-md transition hover:bg-[#b5f0d2] disabled:opacity-50 active:scale-98"
          >
            {submitting ? 'Authenticating...' : 'Sign in to Control Center'}
          </button>

          <div className="mt-6 border-t border-white/10 pt-4 text-center">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-soft/70 transition hover:text-white"
            >
              <ArrowLeft size={13} /> Return to Customer App
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
