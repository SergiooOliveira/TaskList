import { fireEvent, render, screen } from '@testing-library/react'
import Home from './Home'
import * as items from '../lib/items'
import { supabase } from '../lib/supabase'
import type { Item } from '../lib/items'

vi.mock('../lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))
vi.mock('../lib/items', async (orig) => ({ ...(await orig<typeof items>()), listItems: vi.fn() }))

const mk = (collection: Item['collection'], bought: boolean) => ({ collection, bought }) as Item

it('shows a card per collection with its count and link, and signs out', async () => {
  vi.mocked(items.listItems).mockResolvedValue([
    mk(null, false), mk(null, false), mk(null, true), mk('book', true), mk('book', true), mk('book', true),
    mk('book', false), mk('manga', true), mk('manga', true), mk('game', true), mk('game', false), mk('game', false), mk('vinyl', true),
  ])
  render(<Home />)
  const card = (name: RegExp) => screen.getByRole('link', { name })
  expect(await screen.findByText('2 wanted')).toBeInTheDocument()
  expect(screen.getAllByRole('link').map((a) => a.textContent?.match(/^[A-Z][a-z]+/)?.[0])).toEqual(['Games', 'Books', 'Vinyl', 'Wishlist'])
  expect(card(/^Games/)).toHaveAttribute('href', '#/library/game/shelf')
  expect(card(/^Games/)).toHaveTextContent('1 owned · 2 wanted')
  expect(card(/^Books/)).toHaveAttribute('href', '#/library/book/shelf')
  expect(card(/^Books/)).toHaveTextContent('5 owned · 1 wanted') // books and manga together
  expect(card(/^Vinyl/)).toHaveAttribute('href', '#/library/vinyl/shelf')
  expect(card(/^Vinyl/)).toHaveTextContent('1 owned · 0 wanted')
  expect(card(/^Wishlist/)).toHaveAttribute('href', '#/wishlist')
  expect(card(/^Wishlist/)).toHaveTextContent('2 wanted')
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(supabase.auth.signOut).toHaveBeenCalled()
})

it('shows placeholders while loading, not zeros', () => {
  vi.mocked(items.listItems).mockReturnValue(new Promise(() => {}))
  render(<Home />)
  expect(screen.getAllByText('Loading…')).toHaveLength(4)
  expect(screen.queryByText(/0 wanted/)).toBeNull()
})

it('shows an error with retry when loading fails', async () => {
  vi.mocked(items.listItems).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue([])
  render(<Home />)
  expect(await screen.findByText("Couldn't load your collections.")).toBeInTheDocument()
  expect(screen.getByText("You're offline — check your connection.")).toBeInTheDocument()
  expect(screen.queryByText(/wanted/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('0 wanted')).toBeInTheDocument()
})
