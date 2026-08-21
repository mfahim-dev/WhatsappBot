'use client'

import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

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
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({})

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
      <div className="text-center"><p className="page-eyebrow">Welcome</p><h1 className="page-title mt-2 text-4xl">{title}</h1></div>

      {(errorMessage || submitError) && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
          {errorMessage || submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {fields.map((field) => (
          <label key={field.name} className="block text-sm font-medium text-ink">
            {field.label}
            <span className="relative mt-2 block">
              <input
                type={field.type === 'password' && visiblePasswords[field.name] ? 'text' : field.type}
                name={field.name}
                placeholder={field.placeholder}
                value={formData[field.name] || ''}
                onChange={handleChange}
                required={field.required}
                className={`ui-field ${field.type === 'password' ? 'pr-12' : ''}`}
              />
              {field.type === 'password' && (
                <button
                  type="button"
                  aria-label={visiblePasswords[field.name] ? 'Hide password' : 'Show password'}
                  aria-pressed={Boolean(visiblePasswords[field.name])}
                  onClick={() => setVisiblePasswords((current) => ({ ...current, [field.name]: !current[field.name] }))}
                  className="ui-icon-button absolute right-1.5 top-1/2 -translate-y-1/2"
                >
                  {visiblePasswords[field.name] ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              )}
            </span>
          </label>
        ))}

        <button
          type="submit"
          disabled={loading}
          className="ui-button-primary w-full rounded-xl py-3 disabled:opacity-50"
        >
          {loading ? loadingLabel : submitLabel}
        </button>
      </form>

      {footer}
    </div>
  )
}
