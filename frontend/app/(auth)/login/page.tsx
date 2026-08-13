'use client'

import { useRouter } from 'next/navigation'
import api from '@/lib/api'
import { setToken } from '@/lib/auth'
import AuthForm from '@/components/auth/AuthForm'

export default function LoginPage() {
  const router = useRouter()

  const handleSubmit = async (formData: Record<string, string>) => {
    try {
      const response = await api.post('/auth/login', formData)
      setToken(response.data.token)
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
        <p className="text-center text-gray-600">
          Don&apos;t have an account?{' '}
          <a href="/signup" className="text-primary font-semibold hover:underline">
            Create one
          </a>
        </p>
      }
    />
  )
}
