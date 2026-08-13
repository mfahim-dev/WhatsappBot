'use client'

import { useRouter } from 'next/navigation'
import api from '@/lib/api'
import { setToken } from '@/lib/auth'
import AuthForm from '@/components/auth/AuthForm'

export default function SignupPage() {
  const router = useRouter()

  const handleSubmit = async (formData: Record<string, string>) => {
    try {
      const response = await api.post('/auth/signup', formData)
      setToken(response.data.token)
      router.push('/dashboard')
    } catch (err: any) {
      throw new Error(err.error?.message || 'Signup failed')
    }
  }

  return (
    <AuthForm
      title="Create Account"
      submitLabel="Sign Up"
      loadingLabel="Creating..."
      onSubmit={handleSubmit}
      fields={[
        { name: 'fullName', label: 'Full Name', type: 'text', placeholder: 'Full Name', required: true },
        { name: 'email', label: 'Email', type: 'email', placeholder: 'Email', required: true },
        { name: 'password', label: 'Password', type: 'password', placeholder: '8+ chars, uppercase and number', required: true },
        { name: 'phone', label: 'Phone', type: 'tel', placeholder: 'Phone (Optional)', required: false },
      ]}
      footer={
        <p className="text-center text-gray-600">
          Already have an account?{' '}
          <a href="/login" className="text-primary font-semibold hover:underline">
            Sign In
          </a>
        </p>
      }
    />
  )
}
