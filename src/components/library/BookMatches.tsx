import { useState } from 'react'
import type { Candidate, LookupError } from '../../lib/googleBooks'

// Search results under the title: a reason on failure, a hint when empty, else tappable matches with thumbnails.
export default function BookMatches({ found, ai = false, aiError, onPick }: { found: Candidate[] | LookupError; ai?: boolean; aiError?: string; onPick: (c: Candidate) => void }) {
  const [broken, setBroken] = useState<Set<string>>(new Set()) // cover URLs that failed to load: shown as "No cover", never picked
  const note = aiError && <p className="ai-note">AI: {aiError.replace(/\.$/, '')}.</p> // so a silent AI failure is visible
  if ('ok' in found) return <>{note}<p>{ai ? found.reason.replace(/\.$/, '') : `Couldn't reach the book search (${found.reason})`}. Fill in the details yourself.</p></>
  if (found.length === 0) return <>{note}<p>No matches. Fill in the details yourself.</p></>
  const cover = (c: Candidate) => c.cover && !broken.has(c.cover) ? c.cover : null
  return (<>
    {note}
    <ul className="candidates" aria-label="Matches">
      {found.map((c, i) => (
        <li key={i}><button type="button" onClick={() => onPick({ ...c, cover: cover(c) })}>
          {cover(c) ? <img src={cover(c)!} alt="" onError={() => setBroken((b) => new Set(b).add(c.cover!))} /> : <span className="nocover">No cover</span>}
          <span>{c.title || '(no title)'}{c.authors.length > 0 && ` · ${c.authors.join(', ')}`}{c.form && ` · ${c.form}`}{c.year && ` · ${c.year}`}
            {c.ai && <small className="ai-tag"><b>AI</b>{!c.verified && ' unverified — check before saving'}</small>}</span>
        </button></li>
      ))}
    </ul>
  </>)
}
