'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import api from '@/lib/api'
import AuthForm from '@/components/auth/AuthForm'
import { clearQueryCache } from '@/lib/queryCache'
import { clearBusinessSelectionCache } from '@/hooks/useBusinessSelection'
import { ACTIVE_BUSINESS_KEY } from '@/lib/activeBusiness'

export default function LoginPage() {
  const router = useRouter()

  const handleSubmit = async (formData: Record<string, string>) => {
    try {
      await api.post('/auth/login', formData)
      clearQueryCache()
      clearBusinessSelectionCache()
      window.localStorage.removeItem(ACTIVE_BUSINESS_KEY)
      router.push('/dashboard')
    } catch (err: any) {
      throw new Error(err.error?.message || 'Login failed')
    }
  }

  return (
    <AuthForm
      title="Sign In"
      submitLabel="Sign In"
      loadingLabel="Signing in..."
      onSubmit={handleSubmit}
      fields={[
        { name: 'email', label: 'Email', type: 'email', placeholder: 'Email', required: true },
        { name: 'password', label: 'Password', type: 'password', placeholder: 'Password', required: true },
      ]}
      footer={
        <p className="text-center text-sm text-muted">
          Don&apos;t have an account?{' '}
          <Link href="/signup" className="font-semibold text-brand hover:underline">
            Create one
          </Link>
        </p>
      }
    />
  )
}
