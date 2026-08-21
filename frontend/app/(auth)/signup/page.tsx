'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import api from '@/lib/api'
import AuthForm from '@/components/auth/AuthForm'

export default function SignupPage() {
  const router = useRouter()

  const handleSubmit = async (formData: Record<string, string>) => {
    try {
      await api.post('/auth/signup', formData)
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
        <div className="space-y-4 text-center text-gray-600">
          <p className="text-xs leading-5">By creating an account, you agree to the <Link href="/terms" className="font-medium text-[#174b3a] underline">Terms of Service</Link> and acknowledge the <Link href="/privacy" className="font-medium text-[#174b3a] underline">Privacy Policy</Link>.</p>
          <p>Already have an account?{' '}<Link href="/login" className="text-primary font-semibold hover:underline">Sign In</Link></p>
        </div>
      }
    />
  )
}
