import { useState } from 'react'
import { dropPercent, formatEuro, type Item } from '../lib/items'
import { typeColor } from '../lib/typeColor'

type Props = {
  item: Item
  onToggleBought: (item: Item) => void | Promise<unknown>
  onEdit: (item: Item) => void
  onDelete: (item: Item) => void | Promise<unknown>
}

export default function ItemRow({ item, onToggleBought, onEdit, onDelete }: Props) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null) // remembers which URL failed, so a new URL retries
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState<'bought' | 'delete' | null>(null) // a double tap must not send two updates
  const run = (k: 'bought' | 'delete', p: void | Promise<unknown>) => {
    setBusy(k)
    Promise.resolve(p).finally(() => setBusy(null))
  }
  const { price_cents: cur, previous_price_cents: prev } = item
  const dropped = cur !== null && prev !== null && prev > cur

  return (
    <div className="item">
      {item.image_url && item.image_url !== brokenUrl ? (
        <img className="thumb" src={item.image_url} alt="" onError={() => setBrokenUrl(item.image_url)} />
      ) : (
        <div className="thumb" aria-hidden="true">{item.title.charAt(0).toUpperCase()}</div>
      )}
      <div className="name">
        <a href={item.url ?? undefined} target="_blank" rel="noopener noreferrer">{item.title}</a>
        <div className="meta">
          {item.store && <span className="store">{item.store}</span>}
          {item.category && <span className="tag" style={{ '--c': typeColor(item.category) } as React.CSSProperties}>{item.category}</span>}
          {cur !== null && <span className="price">{formatEuro(cur)}</span>}
          {dropped && (
            <>
              <s className="was">{formatEuro(prev)}</s>
              <span className="drop">−{dropPercent(prev, cur)}%</span>
            </>
          )}
        </div>
      </div>
      <div className="actions">
        {confirming ? (
          <>
            <span>Delete?</span>
            <button disabled={busy === 'delete'} aria-busy={busy === 'delete' || undefined} onClick={() => run('delete', onDelete(item))}>
              {busy === 'delete' ? 'Deleting…' : 'Yes'}
            </button>
            <button onClick={() => setConfirming(false)}>No</button>
          </>
        ) : (
          <>
            <input type="checkbox" className="box" aria-label="Bought" checked={item.bought}
              disabled={busy === 'bought'} aria-busy={busy === 'bought' || undefined} onChange={() => run('bought', onToggleBought(item))} />
            <button aria-label="Edit" onClick={() => onEdit(item)}>✎</button>
            <button aria-label="Delete" onClick={() => setConfirming(true)}>🗑</button>
          </>
        )}
      </div>
    </div>
  )
}
