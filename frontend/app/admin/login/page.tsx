'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react'
import api from '@/lib/api'

export default function AdminLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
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

      router.push('/admin')
      router.refresh()
    } catch (err: any) {
      setError(err?.error?.message || err?.message || 'Invalid administrator credentials')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a1e18] p-4 text-white">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-[#0f2c23] shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="border-b border-white/10 bg-[#12362b] p-8 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#96dfb9] text-[#0a1e18] shadow-lg shadow-[#96dfb9]/20">
            <ShieldCheck size={28} />
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">Website Owner Login</h1>
          <p className="mt-1 text-xs text-[#a3c5b8]">
            Sign in to review manual bank and Raast payments.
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
            <label htmlFor="admin-email" className="block text-xs font-semibold uppercase tracking-wider text-[#7ea898]">
              Admin Email Address
            </label>
            <input
              type="email"
              id="admin-email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@yourcompany.com"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-[#527769] outline-none focus:border-[#96dfb9] focus:ring-1 focus:ring-[#96dfb9]"
            />
          </div>

          <div>
            <label htmlFor="admin-password" className="block text-xs font-semibold uppercase tracking-wider text-[#7ea898]">
              Owner Password
            </label>
            <div className="relative mt-1.5">
              <Lock size={16} className="absolute left-3.5 top-3.5 text-[#527769] pointer-events-none" />
              <input
                type="password"
                id="admin-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-white/10 bg-white/5 pl-10 pr-4 py-3 text-sm text-white placeholder:text-[#527769] outline-none focus:border-[#96dfb9] focus:ring-1 focus:ring-[#96dfb9]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !email.trim() || !password}
            className="mt-2 w-full rounded-xl bg-[#96dfb9] py-3.5 text-xs font-bold uppercase tracking-wider text-[#0a1e18] shadow-md transition hover:bg-[#b5f0d2] disabled:opacity-50 active:scale-98"
          >
            {submitting ? 'Authenticating...' : 'Sign In to Admin Console'}
          </button>

          <div className="mt-6 border-t border-white/10 pt-4 text-center">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7ea898] hover:text-white transition"
            >
              <ArrowLeft size={13} /> Return to Customer App
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
