'use client'

import { useState } from 'react'
import { FileText, Send, X, Check, Globe, Sparkles } from 'lucide-react'
import api from '@/lib/api'

export interface PredefinedTemplate {
  name: string
  label: string
  description: string
  previewText: string
}

const PREDEFINED_TEMPLATES: PredefinedTemplate[] = [
  {
    name: 'hello_world',
    label: 'Welcome / Greeting',
    description: 'Meta standard greeting template for first contact or outreach.',
    previewText: 'Hello! Thank you for reaching out. How can we assist you today?',
  },
  {
    name: 'appointment_reminder',
    label: 'Appointment Reminder',
    description: 'Reminder for upcoming consultations or scheduled visits.',
    previewText: 'Hi, this is a reminder for your upcoming appointment. Please reply to confirm.',
  },
  {
    name: 'follow_up_consultation',
    label: 'Follow-up Consultation',
    description: 'Follow up with the customer after inquiry or service.',
    previewText: 'Thank you for visiting us. We wanted to check if you had any further questions!',
  },
  {
    name: 'payment_confirmation',
    label: 'Order / Payment Receipt',
    description: 'Confirm order receipt and payment verification details.',
    previewText: 'Your payment has been received and verified. Thank you for your business.',
  },
]

interface TemplatePickerModalProps {
  isOpen: boolean
  businessId: string
  customerPhone: string
  customerName?: string | null
  onClose: () => void
  onSent: () => void
}

export function TemplatePickerModal({
  isOpen,
  businessId,
  customerPhone,
  customerName,
  onClose,
  onSent,
}: TemplatePickerModalProps) {
  const [selectedTemplate, setSelectedTemplate] = useState<string>('hello_world')
  const [customName, setCustomName] = useState<string>('')
  const [languageCode, setLanguageCode] = useState<string>('en')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  if (!isOpen) return null

  const isCustom = selectedTemplate === 'custom'
  const activeTemplateName = isCustom ? customName.trim() : selectedTemplate
  const currentTemplateObj = PREDEFINED_TEMPLATES.find((t) => t.name === selectedTemplate)

  const handleSend = async () => {
    if (!activeTemplateName) {
      setError('Please select or specify a template name')
      return
    }

    setSending(true)
    setError(null)

    try {
      await api.post('/whatsapp/template', {
        businessId,
        to: customerPhone,
        templateName: activeTemplateName,
        languageCode,
      })

      setSuccess(true)
      setTimeout(() => {
        setSuccess(false)
        onSent()
        onClose()
      }, 700)
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Failed to send template message'
      setError(msg)
    } finally {
      setSending(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !sending) onClose()
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-[1.7rem] bg-white shadow-2xl transition-all">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e7ebe8] px-6 py-5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#e3efe8] text-[#174b3a]">
              <FileText size={18} />
            </span>
            <div>
              <h3 className="font-semibold text-[#17201d]">Send WhatsApp Template</h3>
              <p className="text-xs text-[#78837e]">
                Recipient: {customerName || `+${customerPhone}`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={sending}
            className="rounded-full p-1.5 text-[#78837e] hover:bg-[#f2f4f2]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="space-y-5 p-6">
          {/* Template Selection */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#78837e]">
              Choose Approved Template
            </label>
            <div className="mt-2.5 space-y-2">
              {PREDEFINED_TEMPLATES.map((tmpl) => {
                const isSelected = selectedTemplate === tmpl.name
                return (
                  <button
                    key={tmpl.name}
                    type="button"
                    onClick={() => setSelectedTemplate(tmpl.name)}
                    className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                      isSelected
                        ? 'border-[#174b3a] bg-[#f2f7f4] shadow-xs'
                        : 'border-[#e5e9e6] hover:bg-[#fafbf9]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-[#17201d]">{tmpl.label}</p>
                      <span className="font-mono text-[11px] text-[#6b7672]">
                        {tmpl.name}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#6e7a75]">{tmpl.description}</p>
                  </button>
                )
              })}

              <button
                type="button"
                onClick={() => setSelectedTemplate('custom')}
                className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                  isCustom
                    ? 'border-[#174b3a] bg-[#f2f7f4] shadow-xs'
                    : 'border-[#e5e9e6] hover:bg-[#fafbf9]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-[#17201d]">Custom Approved Template</p>
                  <span className="text-xs text-[#6b7672]">Meta registered name</span>
                </div>
                {isCustom && (
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g. promo_march_offer"
                    className="mt-3 w-full rounded-xl border border-[#d2dbd5] bg-white px-3.5 py-2 text-sm outline-none focus:border-[#174b3a]"
                    autoFocus
                  />
                )}
              </button>
            </div>
          </div>

          {/* Language Code */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#e5e9e6] bg-[#fafbf9] p-3.5">
            <div className="flex items-center gap-2">
              <Globe size={16} className="text-[#174b3a]" />
              <span className="text-xs font-semibold text-[#27332f]">Template Language</span>
            </div>
            <select
              value={languageCode}
              onChange={(e) => setLanguageCode(e.target.value)}
              className="rounded-xl border border-[#d4dcd6] bg-white px-3 py-1.5 text-xs font-medium outline-none"
            >
              <option value="en">English (en)</option>
              <option value="en_US">English US (en_US)</option>
              <option value="ur">Urdu (ur)</option>
              <option value="ar">Arabic (ar)</option>
              <option value="es">Spanish (es)</option>
              <option value="pt_BR">Portuguese (pt_BR)</option>
            </select>
          </div>

          {/* Preview Text */}
          {currentTemplateObj && !isCustom && (
            <div className="rounded-2xl bg-[#f5f8f6] p-4 text-xs leading-5 text-[#3a4943]">
              <span className="mb-1 block font-semibold text-[#174b3a]">Message Preview:</span>
              <p className="italic">&ldquo;{currentTemplateObj.previewText}&rdquo;</p>
            </div>
          )}

          {/* Error / Success message */}
          {error && (
            <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-[#e7ebe8] bg-[#fafbf9] px-6 py-4">
          <button
            onClick={onClose}
            disabled={sending}
            className="rounded-full px-4 py-2 text-xs font-semibold text-[#66726e] hover:bg-[#eef1ee]"
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={sending || !activeTemplateName}
            className="inline-flex items-center gap-2 rounded-full bg-[#174b3a] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#11382b] disabled:opacity-50"
          >
            {success ? (
              <>
                <Check size={14} /> Sent!
              </>
            ) : sending ? (
              <>
                <Sparkles size={14} className="animate-spin" /> Sending...
              </>
            ) : (
              <>
                <Send size={14} /> Send Template
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
