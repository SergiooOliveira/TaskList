import { useEffect, useState } from 'react'
import { boughtPatch, formatEuro, updateItem, type Item } from '../../lib/items'
import { readState, todayISO, type Read } from '../../lib/reads'
import { forms, groupBooks, groupManga, nextInSeries, type SeriesGroup } from '../../lib/library'
import { href, type Kind } from '../../lib/route'
import BookForm from './BookForm'
import SeriesPanel from './SeriesPanel'
import VolumePanel from './VolumePanel'
import BookRow, { PlainRow, SeriesRow, WantedBookRow, madeBy } from './BookRow'
import { MangaShelfRow, MangaWishCard, sumCents } from './MangaRow'
import { KindArt } from './themes'
import { KINDS } from './kinds'
import { useLibraryData } from './useLibraryData'
import { LoadError, Skeleton } from '../LoadState'
import { toast } from '../Toast'

type View = 'shelf' | 'wishlist'
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export default function Library({ kind, view }: { kind: Kind; view: View }) {
  const { data, failed, error, load, fail, saveRead, saveItems } = useLibraryData()
  const k = KINDS[kind]
  const [form, setForm] = useState<string | null>(null)
  const [editing, setEditing] = useState<Partial<Item> | null>(null) // new-book BookForm initial values
  const [panel, setPanel] = useState<{ kind: 'series' | 'manga' | 'volumes'; name: string } | null>(null)

  useEffect(() => { if (editing) window.scrollTo(0, 0) }, [!!editing]) // the add form starts at its header
  useEffect(() => { try { sessionStorage.setItem('libKind', kind) } catch { /* private mode */ } }, [kind])

  const [buying, setBuying] = useState<string | null>(null) // a double tap must not send two updates
  const buy = (it: Item) => {
    setBuying(it.id)
    updateItem(it.id, boughtPatch(true, todayISO())).then((u) => { saveItems([u]); toast('Marked as bought') }, fail).finally(() => setBuying(null))
  }

  const mine = data?.items.filter((i) => i.collection === kind) ?? []
  const ids = new Set(mine.map((i) => i.id))
  const reads = data?.reads.filter((r) => ids.has(r.item_id)) ?? []
  const readsOf = (i: Item) => reads.filter((r) => r.item_id === i.id)
  const owned = mine.filter((i) => i.bought), wanted = mine.filter((i) => !i.bought)
  const allForms = forms(mine)
  const active = form && allForms.includes(form) ? form : null // a form that no longer exists falls back to All
  const shown = active ? mine.filter((i) => i.form?.toLowerCase() === active.toLowerCase()) : mine

  const hl = (s: string) => <span className="hl">{s}</span>
  const lede = !data ? <Skeleton line />
    : view === 'wishlist' ? <>{hl(plural(wanted.length, k.noun))} wanted, about {hl(formatEuro(sumCents(wanted)))}.</>
    : !k.reading ? <>{hl(plural(owned.length, k.noun))} on your shelf.</>
    : kind === 'book' ? <>{hl(plural(owned.length, 'book'))} on your shelf, {hl(String(owned.filter((i) => readState(readsOf(i)) === 'reading').length))} being read.</>
    : <>{hl(plural(owned.length, 'volume'))} from {hl(String(groupManga(mine, reads).filter((s) => s.owned.length).length))} series on your shelf.</>

  const theme = `library ${k.theme} kind-${kind}`
  // Adding a book takes over the screen; the shelf (and any open panel) comes back on Cancel or Save.
  if (editing) return (
    <div className={theme}>
      <div className="lib-art" aria-hidden="true" />
      <BookForm initial={editing} collection={kind} forms={allForms} library={mine} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />
    </div>
  )

  return (
    <div className={theme}>
      <KindArt kind={kind} />
      <header className="lib-head">
        <div>
          <a className="back" href={href({ name: 'home' })}>‹ Collections</a>
          <h1>{k.title}</h1>
        </div>
        <div className="lib-actions">
          {k.reading && <a className="icon" href={href({ name: 'stats' })} aria-label="Reading and spending">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 17V9M8 17V4M13 17v-6M18 17V7" stroke="currentColor" strokeWidth="1.6" fill="none" /></svg>
          </a>}
          <button className="icon" aria-label={kind === 'manga' ? 'Add a manga' : `Add a ${k.thing}`} onClick={() => setEditing(view === 'wishlist' ? { bought: false } : {})}>+</button>
        </div>
      </header>
      <p className="lede">{lede}</p>
      {k.reading && <div role="tablist" aria-label="Kind" className="lib-tabs">
        {(['book', 'manga'] as const).map((t) => (
          <a key={t} role="tab" aria-selected={t === kind} href={href({ name: 'library', kind: t, view })}>{t === 'book' ? 'BOOKS' : 'MANGA'}</a>
        ))}
      </div>}
      <div className="lib-bar">
        <div role="group" aria-label="Show" className="lib-switch">
          {(['shelf', 'wishlist'] as const).map((v) => (
            <a key={v} href={href({ name: 'library', kind, view: v })} aria-current={v === view ? 'page' : undefined}>
              {v === 'shelf' ? `Shelf · ${owned.length}` : `Wishlist · ${wanted.length}`}
            </a>
          ))}
        </div>
        {k.chips && allForms.length > 0 && (
          <div role="group" aria-label={k.form} className="lib-chips">
            {[null, ...allForms].map((f) => (
              <button key={f ?? ''} aria-pressed={active === f} onClick={() => setForm(f)}>{f ?? 'All'}</button>
            ))}
          </div>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {failed ? (
        <LoadError what="your library" error={failed} onRetry={load} />
      ) : !data ? <Skeleton /> : (
        <div className="lib-list">
          {kind === 'book' && view === 'shelf' && <BookShelf items={shown} reads={reads} onChange={saveRead} onError={fail} onOpen={(name) => setPanel({ kind: 'series', name })} />}
          {kind === 'book' && view === 'wishlist' && <>
            {shown.filter((i) => !i.bought).map((i) => <WantedBookRow key={i.id} item={i} busy={buying === i.id} onBought={buy} />)}
            <p className="foot">{wanted.length ? 'Tick Bought and the book moves to your shelf.' : 'Nothing wanted yet.'}</p>
          </>}
          {!k.reading && <PlainList items={shown} view={view} buying={buying} onBought={buy} />}
          {kind === 'manga' && <MangaList series={groupManga(shown, reads)} view={view} onChoose={(name) => setPanel({ kind: 'volumes', name })} onOpen={(name) => setPanel({ kind: 'manga', name })} />}
        </div>
      )}
      {data && (panel?.kind === 'series' || panel?.kind === 'manga') && (() => {
        const group = panel.kind === 'series' ? groupBooks(mine, reads).series.find((s) => s.name === panel.name)
          : toGroup(groupManga(mine, reads).find((s) => s.name === panel.name))
        return group && <SeriesPanel group={group} reads={reads} onClose={() => setPanel(null)} onChange={saveRead}
          onBought={(u) => saveItems([u])} onError={fail} onAddToSeries={(name, author) => setEditing({ series: name, author, bought: false, series_number: nextInSeries(mine, name), language: mine.find((i) => i.series === name && i.language)?.language })} />
      })()}
      {data && panel?.kind === 'volumes' && (() => {
        const series = groupManga(mine, reads).find((s) => s.name === panel.name)
        return series && <VolumePanel series={series} onClose={() => setPanel(null)} onMoved={saveItems} onError={fail} />
      })()}
    </div>
  )
}

// Shows a manga series in the book-series panel; owned and wanted volumes in number order.
const toGroup = (s?: ReturnType<typeof groupManga>[number]): SeriesGroup | undefined => s && {
  name: s.name, author: s.author, owned: s.owned.length, wanted: s.wanted.length, read: s.read,
  books: [...s.owned, ...s.wanted].sort((a, b) => (a.series_number ?? Infinity) - (b.series_number ?? Infinity)),
}

function BookShelf({ items, reads, onChange, onError, onOpen }: { items: Item[]; reads: Read[]; onChange: (r: Read) => void; onError: (e: unknown) => void; onOpen: (name: string) => void }) {
  const g = groupBooks(items, reads)
  const row = (i: Item) => <BookRow key={i.id} item={i} reads={reads.filter((r) => r.item_id === i.id)} onChange={onChange} onError={onError} />
  if (!g.reading.length && !g.series.length && !g.singles.length) return <p className="foot">Nothing on your shelf yet.</p>
  return <>
    {g.reading.length > 0 && <><h2>READING NOW</h2>{g.reading.map(row)}</>}
    {g.series.length > 0 && <><h2>SERIES</h2>{g.series.map((s) => <SeriesRow key={s.name} group={s} reads={reads} onOpen={() => onOpen(s.name)} />)}</>}
    {g.singles.length > 0 && <><h2>SINGLE BOOKS</h2>{g.singles.map(row)}</>}
  </>
}

function MangaList({ series, view, onChoose, onOpen }: { series: ReturnType<typeof groupManga>; view: View; onChoose: (name: string) => void; onOpen: (name: string) => void }) {
  const shelf = view === 'shelf'
  const list = series.filter((s) => (shelf ? s.owned : s.wanted).length > 0)
  return <>
    {list.map((s) => (shelf ? <MangaShelfRow key={s.name} s={s} onOpen={() => onOpen(s.name)} /> : <MangaWishCard key={s.name} s={s} onChoose={() => onChoose(s.name)} />))}
    <p className="foot">{list.length === 0 ? (shelf ? 'Nothing on your shelf yet.' : 'Nothing wanted yet.') : shelf ? '' : 'Bought volumes move to your shelf.'}</p>
  </>
}

// Vinyl: owned A–Z on the shelf; the wishlist ticks Bought like books.
function PlainList({ items, view, buying, onBought }: { items: Item[]; view: View; buying: string | null; onBought: (i: Item) => void }) {
  const list = items.filter((i) => i.bought === (view === 'shelf')).sort((a, b) => a.title.localeCompare(b.title))
  return <>
    {list.map((i) => view === 'shelf' ? <PlainRow key={i.id} item={i} />
      : <WantedBookRow key={i.id} item={i} sub={madeBy(i)} busy={buying === i.id} onBought={onBought} />)}
    <p className="foot">{view === 'shelf' ? (list.length ? '' : 'Nothing on your shelf yet.') : list.length ? 'Tick Bought and it moves to your shelf.' : 'Nothing wanted yet.'}</p>
  </>
}
