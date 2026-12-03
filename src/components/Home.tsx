import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { listItems, type Item } from '../lib/items'
import { errorText } from '../lib/errorText'
import { LoadError, Skeleton } from './LoadState'
import './Home.css'

// Thin-line icons: stroke only, so they stay plain black & white.
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)
const HEART = 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'
const BOOK = 'M3 5.5c3-1.3 6-1.3 9 .5 3-1.8 6-1.8 9-.5V19c-3-1.3-6-1.3-9 .5-3-1.8-6-1.8-9-.5zM12 6v13.5'
const RECORD = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM12 11.6v.8M12 6a6 6 0 0 0-6 6M18 12a6 6 0 0 1-6 6'

const Card = ({ href, icon, label, line }: { href: string; icon: string; label: string; line: ReactNode }) => (
  <a className="home-card" href={href}><Icon d={icon} /><span className="home-label">{label}</span><span className="home-line">{line}</span></a>
)

export default function Home() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [failed, setFailed] = useState('')
  const load = useCallback(() => {
    setFailed('')
    listItems().then(setItems, (e) => setFailed(errorText(e)))
  }, [])
  useEffect(load, [load])
  const n = (f: (i: Item) => boolean) => items?.filter(f).length
  const lib = (...cs: Item['collection'][]) => {
    const has = (i: Item) => cs.includes(i.collection)
    return items ? `${n((i) => has(i) && i.bought)} owned · ${n((i) => has(i) && !i.bought)} wanted` : <Skeleton line />
  }
  return (
    <div className="home">
      <div className="top">
        <b>Collections</b>
        <button onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
      {failed ? (
        <LoadError what="your collections" error={failed} onRetry={load} />
      ) : (
        <nav className="home-grid">
          <Card href="#/library/book/shelf" icon={BOOK} label="Books" line={lib('book', 'manga')} />
          <Card href="#/library/vinyl/shelf" icon={RECORD} label="Vinyl" line={lib('vinyl')} />
          <Card href="#/wishlist" icon={HEART} label="Wishlist" line={items ? `${n((i) => !i.collection && !i.bought)} wanted` : <Skeleton line />} />
        </nav>
      )}
    </div>
  )
}
