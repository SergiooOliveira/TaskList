import { mergeCandidates, type Candidate, type LookupError } from './googleBooks'

type Release = {
  id: string; title?: string; date?: string
  'artist-credit'?: { name?: string; joinphrase?: string }[]
  media?: { format?: string }[]
}

// '12" Vinyl' ×2 → '2×LP'; 7" / 10" keep their size. Anything else (CD, cassette) as MusicBrainz names it.
export function formatOf(media: Release['media'] = []): string | null {
  const f = media[0]?.format
  if (!f) return null
  if (!/vinyl/i.test(f)) return f
  const size = f.match(/(7|10)"/)?.[1]
  const one = size ? `${size}″` : 'LP'
  return media.length > 1 ? `${media.length}×${one}` : one
}

export function toCandidate(r: Release): Candidate {
  const artist = (r['artist-credit'] ?? []).map((a) => `${a.name ?? ''}${a.joinphrase ?? ''}`).join('').trim()
  return {
    title: r.title ?? '', authors: artist ? [artist] : [], pages: null, language: null,
    // 404s when the archive has no front cover; BookMatches then shows "No cover".
    cover: `https://coverartarchive.org/release/${r.id}/front-250`,
    year: r.date?.slice(0, 4) || null, summary: null, isbn: null, form: formatOf(r.media),
  }
}

const quoted = (s: string) => `"${s.replace(/["\\]/g, ' ').trim()}"`

// Free, no key, CORS open (about 1 request a second). Vinyl pressings first; if none, any format.
export async function searchRecords(title: string, artist = ''): Promise<Candidate[] | LookupError> {
  const base = [`release:${quoted(title)}`, ...(artist.trim() ? [`artist:${quoted(artist)}`] : [])].join(' AND ')
  const get = async (q: string) => {
    const res = await fetch(`https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(q)}&fmt=json&limit=15`)
    if (!res.ok) throw new Error(`MusicBrainz ${res.status}`)
    return ((await res.json()) as { releases?: Release[] }).releases ?? []
  }
  try {
    let rs = await get(`${base} AND format:vinyl`)
    if (!rs.length) rs = await get(base)
    // Many pressings of one album: same title + artist merge into one, the first (best-scored) pressing's data wins.
    return mergeCandidates(rs.map(toCandidate)).slice(0, 5)
  } catch (e) {
    return { ok: false, reason: e instanceof Error && e.message.startsWith('MusicBrainz') ? e.message : 'network error' }
  }
}
