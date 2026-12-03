import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import BookForm from './BookForm'
import type * as gb from '../../lib/googleBooks'
import * as gemini from '../../lib/gemini'
import type { Item } from '../../lib/items'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

const cand: gb.Candidate = { title: 'Lendários', authors: ['Tracy Deonn'], pages: 480, language: 'Portuguese', cover: 'https://img.test/c.jpg', year: '2021', summary: null, isbn: null }
const setup = (props: Partial<React.ComponentProps<typeof BookForm>> = {}) =>
  render(<BookForm initial={{}} collection="book" forms={['Prose']} onSaved={vi.fn()} onCancel={vi.fn()} {...props} />)
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs() })

test('vinyl: Find details asks the AI; an unverified AI match is tagged and fills the fields', async () => {
  let done!: (r: gemini.Found) => void
  const find = vi.spyOn(gemini, 'findAll').mockReturnValue(new Promise((r) => { done = r }))
  setup({ collection: 'vinyl', forms: ['LP'] })
  expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull()
  type('Title', 'Blue')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  expect(screen.getByRole('button', { name: 'Searching…' })).toHaveAttribute('aria-busy', 'true')
  expect(find).toHaveBeenCalledWith(expect.objectContaining({ kind: 'vinyl', title: 'Blue' }))
  done({ found: [{ ...cand, title: 'Blue', authors: ['Joni Mitchell'], pages: null, language: null, form: '2×LP', summary: 'Folk.', ai: true, verified: false }] })
  const match = await screen.findByRole('button', { name: /Blue/ })
  expect(match).toHaveTextContent('AI unverified — check before saving')
  fireEvent.click(match)
  expect(screen.getByLabelText('Artist')).toHaveValue('Joni Mitchell')
  expect(screen.getByLabelText('Format')).toHaveValue('2×LP')
  expect(screen.getByLabelText('Summary')).toHaveValue('Folk.')
})

test('book: one Find details for databases + AI; a verified AI match has no warning; a vinyl AI failure shows its reason', async () => {
  const find = vi.spyOn(gemini, 'findAll').mockResolvedValue({ found: [{ ...cand, ai: true, verified: true }] })
  setup()
  type('Title', 'Lend')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  expect(find).toHaveBeenCalledWith(expect.objectContaining({ kind: 'book', title: 'Lend' }))
  const match = await screen.findByRole('button', { name: /Lendários/ })
  expect(match).toHaveTextContent('AI')
  expect(match).not.toHaveTextContent('unverified')
  cleanup()
  find.mockResolvedValue({ found: { ok: false, reason: 'Too many AI requests — wait a minute' } })
  setup({ collection: 'vinyl', forms: ['LP'] })
  type('Title', 'Blue')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  expect(await screen.findByText('Too many AI requests — wait a minute. Fill in the details yourself.')).toBeInTheDocument()
})

test('Find details tells the AI which edition: the other books of the series', () => {
  const find = vi.spyOn(gemini, 'findAll').mockResolvedValue({ found: [] })
  const sib = (id: string, title: string, n: number) => ({ id, title, series: 'Harry Potter', series_number: n, language: 'Portuguese', collection: 'book' }) as Item
  render(<BookForm initial={{ series: 'Harry Potter', series_number: 4, author: 'J. K. Rowling' }} collection="book" forms={['Prose']}
    library={[sib('b2', 'Harry Potter e a Câmara dos Segredos', 2), sib('b1', 'Harry Potter e a Pedra Filosofal', 1)]} onSaved={vi.fn()} onCancel={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  expect(find).toHaveBeenCalledWith(expect.objectContaining({ number: '4',
    known: ['#1 "Harry Potter e a Pedra Filosofal" (Portuguese)', '#2 "Harry Potter e a Câmara dos Segredos" (Portuguese)'] }))
})

test('when the databases answer but the AI fails, the AI reason still shows', async () => {
  vi.spyOn(gemini, 'findAll').mockResolvedValue({ found: [cand], aiError: "AI lookup failed (404): models/x is not found." })
  setup()
  type('Title', 'Lend')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  expect(await screen.findByText('AI: AI lookup failed (404): models/x is not found.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Lendários/ })).toBeInTheDocument()
})
