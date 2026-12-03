import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import BookForm from './BookForm'
import * as items from '../../lib/items'
import * as reads from '../../lib/reads'
import * as gb from '../../lib/googleBooks'
import * as mb from '../../lib/musicBrainz'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../lib/items', async (orig) => ({ ...(await orig<typeof items>()), addItem: vi.fn(), updateItem: vi.fn(), deleteItem: vi.fn() }))
vi.mock('../../lib/reads', async (orig) => ({ ...(await orig<typeof reads>()), updateRead: vi.fn() }))

const cand: gb.Candidate = { title: 'Lendários', authors: ['Tracy Deonn'], pages: 480, language: 'Portuguese', cover: 'https://img.test/c.jpg', year: '2021', summary: null, isbn: null }
const setup = (props: Partial<React.ComponentProps<typeof BookForm>> = {}) => {
  const onSaved = vi.fn(), onCancel = vi.fn()
  render(<BookForm initial={{}} collection="book" forms={['Prose']} onSaved={onSaved} onCancel={onCancel} {...props} />)
  return { onSaved, onCancel }
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(items.addItem).mockImplementation(async (p) => ({ id: 'n', ...p }) as items.Item)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

test('lookup failure and empty result read differently and keep the form editable', async () => {
  const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({}) } as Response)
  setup()
  type('Title', 'Zzz')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  expect(await screen.findByText('No matches. Fill in the details yourself.')).toBeInTheDocument()
  f.mockRejectedValue(new Error('offline'))
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  expect(await screen.findByText(/Couldn't reach the book search \(network error\)\. Fill in the details yourself\./)).toBeInTheDocument()
  type('Pages', '12')
  expect(screen.getByLabelText('Pages')).toHaveValue('12')
})

test('picking a candidate fills the fields', async () => {
  vi.spyOn(gb, 'findDetails').mockResolvedValue([cand])
  setup()
  type('Title', 'Lend')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  const match = await screen.findByRole('button', { name: /Lendários/ })
  expect(match.querySelector('img')).toHaveAttribute('src', 'https://img.test/c.jpg') // thumbnail shows which edition has a cover
  fireEvent.click(match)
  expect(screen.getByLabelText('Title')).toHaveValue('Lendários')
  expect(screen.getByLabelText('Author')).toHaveValue('Tracy Deonn')
  expect(screen.getByLabelText('Pages')).toHaveValue('480')
  expect(screen.getByLabelText('Language')).toHaveValue('Portuguese')
  expect(screen.getByLabelText('Cover URL')).toHaveValue('https://img.test/c.jpg')
  expect(screen.getByAltText('Cover preview')).toHaveAttribute('src', 'https://img.test/c.jpg')
})

test('a match without a cover says so', async () => {
  vi.spyOn(gb, 'findDetails').mockResolvedValue([{ ...cand, cover: null }])
  setup()
  type('Title', 'Lend')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  expect(await screen.findByText('No cover')).toBeInTheDocument()
})

test('a cover that fails to load shows "No cover" and is not picked; untitled says so', async () => {
  vi.spyOn(gb, 'findDetails').mockResolvedValue([{ ...cand, title: '' }])
  setup()
  type('Title', 'Lend')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  const match = await screen.findByRole('button', { name: /\(no title\)/ })
  fireEvent.error(match.querySelector('img')!)
  expect(screen.getByText('No cover')).toBeInTheDocument()
  fireEvent.click(match)
  expect(screen.getByLabelText('Cover URL')).toHaveValue('')
})

test('adding to a series searches in the series\' language', async () => {
  const spy = vi.spyOn(gb, 'findDetails').mockResolvedValue([])
  setup({ initial: { series: 'Harry Potter', series_number: 3, author: 'J. K. Rowling', language: 'Portuguese', bought: false } })
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  await screen.findByText(/No matches/)
  expect(spy).toHaveBeenCalledWith(expect.objectContaining({ series: 'Harry Potter', number: '3', language: 'Portuguese' }))
})

test('I want it saves an unbought book; price and genres are parsed', async () => {
  const { onSaved } = setup()
  type('Title', 'Marca')
  type('Price paid (€)', '24,90')
  type('Genres', ' fantasy, ,YA ')
  fireEvent.click(screen.getByRole('button', { name: 'I want it' }))
  fireEvent.click(screen.getByRole('button', { name: '4 stars' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(items.addItem).toHaveBeenCalledWith(expect.objectContaining({
    title: 'Marca', collection: 'book', bought: false, bought_on: null, price_cents: 2490, genres: ['fantasy', 'YA'], rating: 4,
  }))
})

test('I own it saves bought today', async () => {
  const { onSaved } = setup()
  type('Title', 'Marca')
  fireEvent.click(screen.getByRole('button', { name: 'I own it' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(items.addItem).toHaveBeenCalledWith(expect.objectContaining({ bought: true, bought_on: reads.todayISO(), genres: null, rating: null }))
})

test('form picker is labelled Form', () => {
  setup()
  expect(screen.getByRole('combobox', { name: 'Form' })).toBeInTheDocument()
})

test('title is required and bad price blocks saving', () => {
  setup()
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(screen.getByText('Add a title')).toBeInTheDocument()
  type('Title', 'x'); type('Price paid (€)', 'abc')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(items.addItem).not.toHaveBeenCalled()
})

test('editing an owned book updates it and its latest read dates; delete confirms in place', async () => {
  const initial = { id: 'b1', title: 'Old', bought: true, bought_on: '2026-01-01', collection: 'book' as const }
  const read = { id: 'r1', item_id: 'b1', started_on: '2026-02-01', finished_on: null, before_app: false }
  vi.mocked(items.updateItem).mockImplementation(async (id, p) => ({ ...initial, ...p, id }) as items.Item)
  vi.mocked(reads.updateRead).mockResolvedValue(read)
  const { onSaved } = setup({ initial, reads: [read] })
  type('Finished on', '2026-03-01')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(items.updateItem).toHaveBeenCalledWith('b1', expect.objectContaining({ title: 'Old', bought: true, bought_on: '2026-01-01' }))
  expect(reads.updateRead).toHaveBeenCalledWith('r1', { started_on: '2026-02-01', finished_on: '2026-03-01' })
})

test('delete confirms in the page', async () => {
  vi.mocked(items.deleteItem).mockResolvedValue()
  const { onSaved } = setup({ initial: { id: 'b1', title: 'Old', bought: true } })
  fireEvent.click(screen.getByRole('button', { name: 'Delete this book' }))
  expect(items.deleteItem).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(items.deleteItem).toHaveBeenCalledWith('b1'))
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(true))
})

const owned = { id: 'b1', title: 'Old', bought: true, bought_on: '2026-01-01', collection: 'book' as const }
const rr = (id: string, o: Partial<reads.Read>): reads.Read => ({ id, item_id: 'b1', started_on: null, finished_on: null, before_app: false, ...o })

test('finish before start and finish without start are rejected', () => {
  setup({ initial: owned, reads: [rr('r1', { started_on: '2026-02-01' })] })
  type('Finished on', '2026-01-15')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(screen.getByText("Finish can't be before start")).toBeInTheDocument()
  type('Started on', '')
  type('Finished on', '2026-03-01')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(screen.getByText('Add a start date first')).toBeInTheDocument()
  expect(reads.updateRead).not.toHaveBeenCalled()
  expect(items.updateItem).not.toHaveBeenCalled()
})

test('edits the latest read even when reads come out of order', () => {
  setup({ initial: owned, reads: [
    rr('old', { started_on: '2025-01-01', finished_on: '2025-02-01' }),
    rr('pre', { before_app: true }),
    rr('new', { started_on: '2026-03-01', finished_on: '2026-04-01' }),
  ] })
  expect(screen.getByLabelText('Started on')).toHaveValue('2026-03-01')
  cleanup()
  setup({ initial: owned, reads: [rr('done', { started_on: '2025-01-01', finished_on: '2026-09-01' }), rr('open', { started_on: '2024-01-01' })] })
  expect(screen.getByLabelText('Started on')).toHaveValue('2024-01-01')
})

test('editing an imported book (bought_on null) keeps bought_on null', async () => {
  const initial = { id: 'b1', title: 'Old', bought: true, bought_on: null, collection: 'book' as const }
  vi.mocked(items.updateItem).mockImplementation(async (id, p) => ({ ...initial, ...p, id }) as items.Item)
  const { onSaved } = setup({ initial })
  type('Title', 'New')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(items.updateItem).toHaveBeenCalledWith('b1', expect.objectContaining({ bought: true, bought_on: null }))
})

test('dating a before-the-app read makes it a dated read', async () => {
  const read = rr('pre', { before_app: true })
  vi.mocked(items.updateItem).mockImplementation(async (id, p) => ({ ...owned, ...p, id }) as items.Item)
  vi.mocked(reads.updateRead).mockResolvedValue(read)
  const { onSaved } = setup({ initial: owned, reads: [read] })
  type('Started on', '2026-02-01')
  type('Finished on', '2026-03-01')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(reads.updateRead).toHaveBeenCalledWith('pre', { started_on: '2026-02-01', finished_on: '2026-03-01', before_app: false })
})

test('a match fills an empty summary but never replaces one; the summary is saved', async () => {
  vi.spyOn(gb, 'findDetails').mockResolvedValue([{ ...cand, summary: 'From Google.' }])
  const { onSaved } = setup()
  type('Title', 'Lend')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  fireEvent.click(await screen.findByRole('button', { name: /Lendários/ }))
  expect(screen.getByLabelText('Summary')).toHaveValue('From Google.')
  type('Summary', 'Mine.')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  fireEvent.click(await screen.findByRole('button', { name: /Lendários/ }))
  expect(screen.getByLabelText('Summary')).toHaveValue('Mine.')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(false))
  expect(items.addItem).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Mine.' }))
})

test('price is labelled as paid when owned, as a price when wanted; Cancel cancels', () => {
  const { onCancel } = setup()
  expect(screen.getByLabelText('Price paid (€)')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'I want it' }))
  expect(screen.getByLabelText('Price (€)')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(onCancel).toHaveBeenCalled()
})

test('the shop link is saved normalized; a bad one shows the link error', async () => {
  const initial = { id: 'b1', title: 'Old', bought: false, url: 'https://shop.test/old', collection: 'book' as const }
  vi.mocked(items.updateItem).mockImplementation(async (id, p) => ({ ...initial, ...p, id }) as items.Item)
  const { onSaved } = setup({ initial })
  expect(screen.getByLabelText('Shop link')).toHaveValue('https://shop.test/old')
  type('Shop link', 'javascript:alert(1)')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(screen.getByText('Use a http or https link')).toBeInTheDocument()
  expect(items.updateItem).not.toHaveBeenCalled()
  type('Shop link', 'bertrand.pt/livro/x')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(items.updateItem).toHaveBeenCalledWith('b1', expect.objectContaining({ url: 'https://bertrand.pt/livro/x' }))
})

test('vinyl form says Artist and Format, suggests formats, and has no reading fields', async () => {
  setup({ collection: 'vinyl', forms: ['LP'] })
  expect(screen.getByRole('form', { name: 'Add record' })).toBeInTheDocument()
  for (const gone of ['Author', 'Series', 'Pages', 'Language']) expect(screen.queryByLabelText(gone)).toBeNull()
  type('Title', 'Blue')
  type('Artist', 'Joni Mitchell')
  type('Format', '2×LP')
  const list = document.getElementById(screen.getByLabelText('Format').getAttribute('list')!)!
  expect([...list.querySelectorAll('option')].map((o) => o.value)).toEqual(['LP', '2×LP', '7″', '10″', '12″ single'])
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(items.addItem).toHaveBeenCalledWith(expect.objectContaining({ title: 'Blue', author: 'Joni Mitchell', form: '2×LP', collection: 'vinyl' })))
})

test('vinyl: Find details searches MusicBrainz and a match fills artist, format and cover', async () => {
  const s = vi.spyOn(mb, 'searchRecords').mockResolvedValue([{ title: 'Blue', authors: ['Joni Mitchell'], pages: null, language: null,
    cover: 'https://coverartarchive.org/release/a/front-250', year: '1971', summary: null, isbn: null, form: 'LP' }])
  setup({ collection: 'vinyl', forms: ['LP'] })
  type('Title', 'Blue')
  type('Artist', 'Joni')
  fireEvent.click(screen.getByRole('button', { name: 'Find details' }))
  expect(s).toHaveBeenCalledWith('Blue', 'Joni')
  fireEvent.click(await screen.findByRole('button', { name: /Blue · Joni Mitchell · LP · 1971/ }))
  expect(screen.getByLabelText('Artist')).toHaveValue('Joni Mitchell')
  expect(screen.getByLabelText('Format')).toHaveValue('LP')
  expect(screen.getByLabelText('Cover URL')).toHaveValue('https://coverartarchive.org/release/a/front-250')
})
