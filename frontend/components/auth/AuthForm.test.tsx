import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import AuthForm from './AuthForm'

const fields = [
  { name: 'email', label: 'Email', type: 'email', placeholder: 'Email', required: true },
  { name: 'password', label: 'Password', type: 'password', placeholder: 'Password', required: true },
]

describe('AuthForm', () => {
  it('submits typed credentials and shows the loading state', async () => {
    let resolve!: () => void
    const onSubmit = vi.fn(() => new Promise<void>((done) => { resolve = done }))
    render(<AuthForm title="Sign In" submitLabel="Sign In" loadingLabel="Signing in..." onSubmit={onSubmit} fields={fields} />)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Email'), 'owner@example.com')
    await user.type(screen.getByLabelText('Password'), 'Password1')
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    expect(screen.getByRole('button', { name: 'Signing in...' })).toBeDisabled()
    expect(onSubmit).toHaveBeenCalledWith({ email: 'owner@example.com', password: 'Password1' })
    resolve()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign In' })).toBeEnabled())
  })

  it('renders a rejected submission as an accessible error', async () => {
    render(<AuthForm title="Sign In" submitLabel="Sign In" loadingLabel="Signing in..." onSubmit={async () => { throw new Error('Invalid credentials') }} fields={fields} />)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Email'), 'owner@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    expect(await screen.findByText('Invalid credentials')).toBeVisible()
  })

  it('lets the user show and hide a password', async () => {
    render(<AuthForm title="Sign In" submitLabel="Sign In" loadingLabel="Signing in..." onSubmit={vi.fn()} fields={fields} />)
    const user = userEvent.setup()
    const password = screen.getByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(password).toHaveAttribute('type', 'password')
  })
})
