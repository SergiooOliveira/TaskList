import type { Kind } from '../../lib/route'

// Per-kind wording and behaviour for the shared library screens. Vinyl reuses the book columns:
// author = artist, form = format.
export type KindInfo = {
  title: string // library header
  noun: string // counted in the lede: "3 records"
  thing: string // "Add a record", "Edit record", "Delete this record"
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
  vinyl: { title: 'Vinyl', noun: 'record', thing: 'record', reading: false, theme: 'theme-plain', author: 'Artist', form: 'Format', chips: false,
    suggest: ['LP', '2×LP', '7″', '10″', '12″ single'] },
}

export const kindOf = (collection: string | null | undefined): Kind =>
  collection === 'manga' || collection === 'vinyl' ? collection : 'book'
