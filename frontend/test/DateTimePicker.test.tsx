import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import DateTimePicker from '@/components/ui/DateTimePicker'

function Example() {
  const [value, setValue] = useState('')
  return <DateTimePicker required label="Payment date and time" value={value} onChange={setValue} max={new Date(2026, 7, 21, 22, 30)} />
}

describe('DateTimePicker', () => {
  it('uses a branded calendar and time listboxes instead of a native datetime input', async () => {
    const user = userEvent.setup()
    render(<Example />)

    expect(document.querySelector('input[type="datetime-local"]')).toBeNull()
    await user.click(screen.getByRole('button', { name: /payment date and time.*choose date and time/i }))
    expect(screen.getByRole('dialog', { name: 'Payment date and time picker' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: /friday, august 21, 2026/i }))
    await user.click(screen.getByRole('button', { name: /payment date and time.*aug 21, 2026/i }))
    expect(screen.queryByRole('dialog', { name: 'Payment date and time picker' })).toBeNull()
  })
})
