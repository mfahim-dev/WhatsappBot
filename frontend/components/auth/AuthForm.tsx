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
  const [formData, setFormData] = useState<Record<string, string>>({})

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    try {
      await onSubmit(formData)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-center text-primary">{title}</h1>

      {errorMessage && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {fields.map((field) => (
          <input
            key={field.name}
            type={field.type}
            name={field.name}
            placeholder={field.placeholder}
            value={formData[field.name] || ''}
            onChange={handleChange}
            required={field.required}
            className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
          />
        ))}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-primary text-white py-2 rounded-lg font-semibold hover:bg-primary/90 disabled:opacity-50"
        >
          {loading ? loadingLabel : submitLabel}
        </button>
      </form>

      {footer}
    </div>
  )
}
