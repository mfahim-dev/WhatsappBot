'use client'

import { useState } from 'react'

interface AuthFormProps {
  title: string
  submitLabel: string
  loadingLabel: string
  errorMessage?: string
  onSubmit: (formData: Record<string, string>) => Promise<void> | void
  fields: Array<{
    name: string
    label: string
    type: string
    placeholder: string
    required?: boolean
  }>
  footer?: React.ReactNode
}

export default function AuthForm({
  title,
  submitLabel,
  loadingLabel,
  errorMessage,
  onSubmit,
  fields,
  footer,
}: AuthFormProps) {
  const [loading, setLoading] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [formData, setFormData] = useState<Record<string, string>>({})

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setSubmitError('')

    try {
      await onSubmit(formData)
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-center text-primary">{title}</h1>

      {(errorMessage || submitError) && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
          {errorMessage || submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {fields.map((field) => (
          <label key={field.name} className="block text-sm font-medium text-[#44504b]">
            {field.label}
            <input
              type={field.type}
              name={field.name}
              placeholder={field.placeholder}
              value={formData[field.name] || ''}
              onChange={handleChange}
              required={field.required}
              className="mt-2 w-full rounded-xl border border-[#d8ded9] px-4 py-3 outline-none transition focus:border-[#39705b] focus:ring-2 focus:ring-[#dcebe3]"
            />
          </label>
        ))}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-[#174b3a] py-3 font-semibold text-white hover:bg-[#0f392b] disabled:opacity-50"
        >
          {loading ? loadingLabel : submitLabel}
        </button>
      </form>

      {footer}
    </div>
  )
}
