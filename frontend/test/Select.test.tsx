import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import Select from '@/components/ui/Select'

function Example() {
  const [value, setValue] = useState('english')
  return <Select label="Conversation language" value={value} onChange={setValue} options={[{ value: 'english', label: 'English' }, { value: 'urdu', label: 'Urdu' }]} />
}

describe('Select', () => {
  it('renders an application listbox and changes the selected value', async () => {
    const user = userEvent.setup()
    render(<Example />)

    expect(document.querySelector('select')).toBeNull()
    await user.click(screen.getByRole('button', { name: /conversation language english/i }))
    expect(screen.getByRole('listbox', { name: 'Conversation language' })).toBeVisible()
    await user.click(screen.getByRole('option', { name: 'Urdu' }))
    expect(screen.getByRole('button', { name: /conversation language urdu/i })).toBeVisible()
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
