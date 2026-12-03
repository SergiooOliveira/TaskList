import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import BookForm from './BookForm'
import type * as gb from '../../lib/googleBooks'
import * as gemini from '../../lib/gemini'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

const cand: gb.Candidate = { title: 'Lendários', authors: ['Tracy Deonn'], pages: 480, language: 'Portuguese', cover: 'https://img.test/c.jpg', year: '2021', summary: null, isbn: null }
const setup = (props: Partial<React.ComponentProps<typeof BookForm>> = {}) =>
  render(<BookForm initial={{}} collection="book" forms={['Prose']} onSaved={vi.fn()} onCancel={vi.fn()} {...props} />)
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs() })

test('Ask AI is hidden without a Gemini key', () => {
  vi.stubEnv('VITE_GEMINI_KEY', '')
  setup()
  expect(screen.getByRole('button', { name: 'Find details' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull()
})

test('vinyl gets Ask AI instead of Find details; an unverified AI match is tagged and fills the fields', async () => {
  vi.stubEnv('VITE_GEMINI_KEY', 'g-1')
  let done!: (r: gb.Candidate[]) => void
  const ask = vi.spyOn(gemini, 'askAI').mockReturnValue(new Promise((r) => { done = r }))
  setup({ collection: 'vinyl', forms: ['LP'] })
  expect(screen.queryByRole('button', { name: 'Find details' })).toBeNull()
  type('Title', 'Blue')
  fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }))
  expect(screen.getByRole('button', { name: 'Asking AI…' })).toHaveAttribute('aria-busy', 'true')
  expect(ask).toHaveBeenCalledWith(expect.objectContaining({ kind: 'vinyl', title: 'Blue' }))
  done([{ ...cand, title: 'Blue', authors: ['Joni Mitchell'], pages: null, language: null, form: '2×LP', summary: 'Folk.', ai: true, verified: false }])
  const match = await screen.findByRole('button', { name: /Blue/ })
  expect(match).toHaveTextContent('AI unverified — check before saving')
  fireEvent.click(match)
  expect(screen.getByLabelText('Artist')).toHaveValue('Joni Mitchell')
  expect(screen.getByLabelText('Format')).toHaveValue('2×LP')
  expect(screen.getByLabelText('Summary')).toHaveValue('Folk.')
})

test('a verified AI match has the AI tag without the warning; an AI failure shows its reason', async () => {
  vi.stubEnv('VITE_GEMINI_KEY', 'g-1')
  const ask = vi.spyOn(gemini, 'askAI').mockResolvedValue([{ ...cand, ai: true, verified: true }])
  setup()
  type('Title', 'Lend')
  fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }))
  const match = await screen.findByRole('button', { name: /Lendários/ })
  expect(match).toHaveTextContent('AI')
  expect(match).not.toHaveTextContent('unverified')
  ask.mockResolvedValue({ ok: false, reason: 'Too many AI requests — wait a minute' })
  fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }))
  expect(await screen.findByText('Too many AI requests — wait a minute. Fill in the details yourself.')).toBeInTheDocument()
})
