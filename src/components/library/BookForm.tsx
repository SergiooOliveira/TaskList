import { useState } from 'react'
import { addItem, deleteItem, updateItem, type Item, type NewItem } from '../../lib/items'
import { buildQuery, type Candidate } from '../../lib/googleBooks'
import { findAll, type Found } from '../../lib/gemini'
import BookMatches from './BookMatches'
import { parsePrice } from '../../lib/price'
import { normalizeUrl } from '../../lib/url'
import { todayISO, updateRead, type Read } from '../../lib/reads'
import TypePicker from '../TypePicker'
import { errorText, failText } from '../../lib/errorText'
import { toast } from '../Toast'
import type { Kind } from '../../lib/route'
import { KINDS } from './kinds'

const LINK_ERR = 'Use a http or https link'
const text = (v: unknown) => (v == null ? '' : String(v))
const intOrNull = (s: string) => (s.trim() === '' ? null : /^\d+$/.test(s.trim()) ? Number(s) : undefined)

// The open read, else the one with the latest date; before-the-app reads (no dates) come last. listReads has no order.
const latestRead = (rs: Read[]) => [...rs].sort((a, b) => Number(!b.finished_on && !b.before_app) - Number(!a.finished_on && !a.before_app)
  || (b.finished_on ?? b.started_on ?? '').localeCompare(a.finished_on ?? a.started_on ?? ''))[0] ?? null

type Props = {
  initial: Partial<Item>
  collection: Kind
  forms: string[]
  reads?: Read[] // the book's reads; the latest one's dates are editable
  library?: Item[] // the user's items: series siblings tell the AI which edition to find
  onSaved: (deleted: boolean) => void // the caller reloads
  onCancel: () => void
}

export default function BookForm({ initial, collection, forms, reads = [], library = [], onSaved, onCancel }: Props) {
  const k = KINDS[collection]
  const latest = latestRead(reads)
  const [v, setV] = useState({
    title: text(initial.title), author: text(initial.author), series: text(initial.series), number: text(initial.series_number),
    form: text(initial.form), genres: (initial.genres ?? []).join(', '), pages: text(initial.pages), language: text(initial.language),
    price: initial.price_cents != null ? (initial.price_cents / 100).toFixed(2).replace('.', ',') : '', store: text(initial.store),
    cover: text(initial.image_url), link: text(initial.url), summary: text(initial.summary), started: text(latest?.started_on), finished: text(latest?.finished_on),
  })
  const [rating, setRating] = useState(initial.rating ?? 0)
  const [own, setOwn] = useState(initial.bought ?? true)
  const [found, setFound] = useState<{ ai: boolean } & Found | null>(null)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<false | 'save' | 'delete'>(false)
  const [finding, setFinding] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [failure, setFailure] = useState('')
  const set = (k: keyof typeof v) => (x: string) => setV((o) => ({ ...o, [k]: x }))

  const fields = { title: v.title, author: v.author, series: v.series, number: v.number, language: v.language }
  const lookup = () => {
    setFinding(true)
    const known = library.filter((i) => v.series.trim() && i.series === v.series.trim() && i.id !== initial.id && i.title)
      .sort((a, b) => (a.series_number ?? 0) - (b.series_number ?? 0)).slice(0, 5)
      .map((i) => `${i.series_number != null ? `#${i.series_number} ` : ''}"${i.title}"${i.language ? ` (${i.language})` : ''}`)
    findAll({ ...fields, kind: collection, form: v.form, known })
      .then((r) => { setFinding(false); setFound({ ai: !k.reading, ...r }) }, () => setFinding(false))
  }
  const pick = (c: Candidate) => {
    setV((o) => ({ ...o, title: c.title || o.title, author: c.authors.join(', ') || o.author,
      pages: c.pages != null ? String(c.pages) : o.pages, language: c.language ?? o.language, cover: c.cover ?? o.cover, form: c.form ?? o.form,
      summary: o.summary.trim() ? o.summary : c.summary ?? '' })) // never overwrite a summary the user already has
    setFound(null)
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    const e2: Record<string, string> = {}
    if (!v.title.trim()) e2.title = 'Add a title'
    const cents = v.price.trim() ? parsePrice(v.price) : null
    if (cents === undefined) e2.price = 'Use a price like 12,99'
    const pages = intOrNull(v.pages), number = intOrNull(v.number)
    if (pages === undefined) e2.pages = 'Use a whole number'
    if (number === undefined) e2.number = 'Use a whole number'
    const cover = v.cover.trim() ? normalizeUrl(v.cover) : null
    if (v.cover.trim() && !cover) e2.cover = LINK_ERR
    const url = v.link.trim() ? normalizeUrl(v.link) : null
    if (v.link.trim() && !url) e2.link = LINK_ERR
    if (initial.id && own && latest) {
      if (v.finished && !v.started) e2.started = 'Add a start date first'
      else if (v.finished && v.started > v.finished) e2.finished = "Finish can't be before start"
    }
    setErrs(e2)
    if (Object.keys(e2).length) return
    const genres = v.genres.split(',').map((g) => g.trim()).filter(Boolean)
    const n = (s: string) => s.trim() || null
    const fields: NewItem = {
      title: v.title.trim(), author: n(v.author), series: n(v.series), series_number: number ?? null, form: n(v.form),
      genres: genres.length ? genres : null, pages: pages ?? null, language: n(v.language), price_cents: cents ?? null,
      store: n(v.store), url, image_url: cover, summary: n(v.summary), rating: rating || null,
      bought: own, bought_on: own ? (initial.bought ? initial.bought_on ?? null : todayISO()) : null, // owned stays as-is (imports have no date)
    }
    run(async () => {
      if (initial.id) {
        await updateItem(initial.id, fields)
        const [s, f] = [n(v.started), n(v.finished)]
        if (own && latest && (s !== latest.started_on || f !== latest.finished_on)) await updateRead(latest.id, { started_on: s, finished_on: f, ...(latest.before_app && { before_app: false }) })
      } else await addItem({ ...fields, collection })
    })
  }
  const run = (p: () => Promise<unknown>, deleted = false) => {
    setSaving(deleted ? 'delete' : 'save'); setFailure('')
    p().then(() => {
      toast(deleted ? 'Deleted' : initial.id || own ? 'Saved' : 'Added to wishlist')
      onSaved(deleted)
    }, (x) => { toast(failText(deleted ? 'delete' : 'save', x)); setFailure(errorText(x)); setSaving(false) })
  }

  const err = (k: string) => errs[k] && <small role="alert">{errs[k]}</small>
  const field = (k: keyof typeof v, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label>{label}<input value={v[k]} onChange={(e) => set(k)(e.target.value)} aria-invalid={!!errs[k]} {...props} /></label>
      {err(k)}
    </div>
  )
  const name = `${initial.id ? 'Edit' : 'Add'} ${k.thing}`
  // Vinyl: free text with suggestions (what's used plus common ones).
  const suggestions = [...forms, ...k.suggest.filter((x) => !forms.some((f) => f.toLowerCase() === x.toLowerCase()))]
  const formField = k.reading ? <TypePicker label="Form" value={v.form} onChange={set('form')} types={forms} />
    : <>{field('form', k.form, { list: 'form-suggestions', autoComplete: 'off' })}<datalist id="form-suggestions">{suggestions.map((f) => <option key={f} value={f} />)}</datalist></>

  return (
    <form className="form bookform" aria-label={name} onSubmit={submit} noValidate>
      <header className="edit-head">
        <button type="button" className="cancel" onClick={onCancel}>Cancel</button>
        <h1>{name}</h1>
        <button type="submit" disabled={!!saving} aria-busy={saving === 'save' || undefined}>{saving === 'save' ? 'Saving…' : 'Save'}</button>
      </header>
      <div className="edit-top">
        {v.cover.trim() ? <img className="cover-preview" src={v.cover.trim()} alt="Cover preview" /> : <span className="cover-preview" aria-hidden="true" />}
        <div className="edit-title">
          {field('title', 'Title')}
          {/* Find details: Google Books + Open Library + the AI for books & manga; the AI alone for vinyl. */}
          <div className="row">
            <button type="button" className="ghost" disabled={!(k.reading ? buildQuery(fields) : v.title.trim()) || finding} aria-busy={finding || undefined} onClick={lookup}>
              {finding ? 'Searching…' : 'Find details'}
            </button>
          </div>
        </div>
      </div>
      {found && <BookMatches found={found.found} ai={found.ai} aiError={found.aiError} onPick={pick} />}
      <section>
        <h2>{k.reading ? 'BOOK' : k.thing.toUpperCase()}</h2>
        {field('author', k.author)}
        {k.reading && <div className="pair narrow">{field('series', 'Series')}{field('number', 'Number', { inputMode: 'numeric' })}</div>}
        <label>Summary<textarea rows={4} value={v.summary} onChange={(e) => set('summary')(e.target.value)} /></label>
      </section>
      <section>
        <h2>DETAILS</h2>
        <div className="pair">{formField}{k.reading ? field('pages', 'Pages', { inputMode: 'numeric' }) : field('cover', 'Cover URL', { inputMode: 'url' })}</div>
        {field('genres', 'Genres')}
        {k.reading && <div className="pair"><TypePicker label="Language" value={v.language} onChange={set('language')}
          types={[...new Set(['English', 'Portuguese', ...library.map((i) => i.language ?? '').filter(Boolean)])]} />{field('cover', 'Cover URL', { inputMode: 'url' })}</div>}
      </section>
      <section>
        <h2>MY COPY</h2>
        <div role="group" aria-label="Ownership" className="lib-switch own">
          {[true, false].map((o) => (
            <button key={String(o)} type="button" aria-pressed={own === o} onClick={() => setOwn(o)}>{o ? 'I own it' : 'I want it'}</button>
          ))}
        </div>
        <div className="pair">{field('price', own ? 'Price paid (€)' : 'Price (€)')}{field('store', 'Store')}</div>
        {field('link', 'Shop link', { inputMode: 'url' })}
        {initial.id && own && latest && <div className="pair">{field('started', 'Started on', { type: 'date' })}{field('finished', 'Finished on', { type: 'date' })}</div>}
        <div role="group" aria-label="Rating" className="rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-pressed={rating === n} aria-label={`${n} star${n === 1 ? '' : 's'}`}
              className={n <= rating ? 'on' : undefined} onClick={() => setRating(rating === n ? 0 : n)}>★</button>
          ))}
        </div>
      </section>
      {failure && <p role="alert">{failure}</p>}
      {initial.id && (confirming ? (
        <div className="row confirm">
          <span>Delete this {k.thing}?</span>
          <button type="button" className="danger" disabled={!!saving} aria-busy={saving === 'delete' || undefined}
            onClick={() => run(() => deleteItem(initial.id!), true)}>{saving === 'delete' ? 'Deleting…' : 'Yes'}</button>
          <button type="button" onClick={() => setConfirming(false)}>No</button>
        </div>
      ) : <button type="button" className="danger" onClick={() => setConfirming(true)}>Delete this {k.thing}</button>)}
    </form>
  )
}
