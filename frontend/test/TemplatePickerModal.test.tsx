import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { TemplatePickerModal } from '../components/conversations/TemplatePickerModal'
import api from '@/lib/api'

vi.mock('@/lib/api', () => ({
  default: {
    post: vi.fn(),
  },
}))

describe('TemplatePickerModal component', () => {
  const defaultProps = {
    isOpen: true,
    businessId: 'biz-123',
    customerPhone: '923001234567',
    customerName: 'Ayesha',
    onClose: vi.fn(),
    onSent: vi.fn(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not render when isOpen is false', () => {
    const { container } = render(<TemplatePickerModal {...defaultProps} isOpen={false} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders templates, recipient details, and default selection', () => {
    render(<TemplatePickerModal {...defaultProps} />)
    expect(screen.getByText('Send WhatsApp Template')).toBeTruthy()
    expect(screen.getByText(/Ayesha/)).toBeTruthy()
    expect(screen.getByText('Welcome / Greeting')).toBeTruthy()
    expect(screen.getByText('Appointment Reminder')).toBeTruthy()
  })

  it('submits selected template with languageCode and triggers onSent', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { messageId: 'wamid.123' } } as any)

    render(<TemplatePickerModal {...defaultProps} />)

    // Select Appointment Reminder
    fireEvent.click(screen.getByText('Appointment Reminder'))

    // Click Send Template
    fireEvent.click(screen.getByRole('button', { name: /Send Template/i }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/whatsapp/template', {
        businessId: 'biz-123',
        to: '923001234567',
        templateName: 'appointment_reminder',
        languageCode: 'en',
      })
    })

    await waitFor(() => {
      expect(defaultProps.onSent).toHaveBeenCalled()
      expect(defaultProps.onClose).toHaveBeenCalled()
    })
  })

  it('allows custom template name input', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { messageId: 'wamid.456' } } as any)

    render(<TemplatePickerModal {...defaultProps} />)

    // Select Custom
    fireEvent.click(screen.getByText('Custom Approved Template'))

    const input = screen.getByPlaceholderText('e.g. promo_march_offer')
    fireEvent.change(input, { target: { value: 'march_special_offer' } })

    fireEvent.click(screen.getByRole('button', { name: /Send Template/i }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/whatsapp/template', {
        businessId: 'biz-123',
        to: '923001234567',
        templateName: 'march_special_offer',
        languageCode: 'en',
      })
    })
  })

  it('displays error when sending fails', async () => {
    vi.mocked(api.post).mockRejectedValueOnce({
      response: { data: { message: 'Meta Graph API Error: Template not approved' } },
    })

    render(<TemplatePickerModal {...defaultProps} />)

    fireEvent.click(screen.getByRole('button', { name: /Send Template/i }))

    await waitFor(() => {
      expect(screen.getByText(/Template not approved/)).toBeTruthy()
    })
  })
})
