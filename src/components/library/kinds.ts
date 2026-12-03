import type { Kind } from '../../lib/route'

// Per-kind wording and behaviour for the shared library screens. Games and vinyl reuse the book columns:
// author = studio / artist, form = platform / format.
export type KindInfo = {
  title: string // library header
  noun: string // counted in the lede: "3 games"
  thing: string // "Add a game", "Edit game", "Delete this game"
  reading: boolean // reading state, series, pages/language and Find details (Google Books)
  theme: string
  author: string
  form: string
  chips: boolean // filter chips from `form`
  suggest: string[] // form suggestions besides the ones already used
}

const books = { title: 'Library', thing: 'book', reading: true, author: 'Author', form: 'Form', chips: true, suggest: [] }
export const KINDS: Record<Kind, KindInfo> = {
  book: { ...books, noun: 'book', theme: 'theme-nightshade' },
  manga: { ...books, noun: 'volume', theme: 'theme-higanbana' },
  game: { title: 'Games', noun: 'game', thing: 'game', reading: false, theme: 'theme-plain', author: 'Studio', form: 'Platform', chips: true,
    suggest: ['PS5', 'PS4', 'Switch', 'Switch 2', 'Xbox Series X', 'PC', 'Steam Deck'] },
  vinyl: { title: 'Vinyl', noun: 'record', thing: 'record', reading: false, theme: 'theme-plain', author: 'Artist', form: 'Format', chips: false,
    suggest: ['LP', '2×LP', '7″', '10″', '12″ single'] },
}

export const kindOf = (collection: string | null | undefined): Kind =>
  collection === 'manga' || collection === 'game' || collection === 'vinyl' ? collection : 'book'
