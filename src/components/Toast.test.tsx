import { act, fireEvent, render, screen } from '@testing-library/react'
import { ToastHost, toast } from './Toast'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('shows one toast at a time and hides it after a while', () => {
  render(<ToastHost />)
  act(() => toast('Saved'))
  expect(screen.getByRole('status')).toHaveTextContent('Saved')
  act(() => toast('Deleted'))
  expect(screen.getByRole('status')).toHaveTextContent(/^Deleted$/)
  act(() => vi.advanceTimersByTime(2400))
  expect(screen.getByText('Deleted')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(200))
  expect(screen.queryByText('Deleted')).toBeNull()
})

it('a tap dismisses it', () => {
  render(<ToastHost />)
  act(() => toast('Saved'))
  fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
  expect(screen.queryByText('Saved')).toBeNull()
})

it('is a no-op without a host', () => {
  expect(() => toast('nobody listening')).not.toThrow()
})
