import { findDetails, isIsbn, mergeCandidates, rankCandidates, searchBooks, type Candidate, type LookupError } from './googleBooks'
import { searchOpenLibrary } from './openLibrary'
import { errorText } from './errorText'
import { supabase } from './supabase'

const UNREADABLE = "The AI's answer couldn't be read"

export type AskFields = { kind: 'book' | 'manga' | 'game' | 'vinyl'; title: string; author: string; series?: string; number?: string; language?: string; form?: string }

const line = (label: string, v?: string) => (v?.trim() ? `${label}: ${v.trim()}\n` : '')

export function buildPrompt(f: AskFields): string {
  const rules = 'Use null for anything you did not find. Never invent ISBNs or URLs. Reply with ONLY a JSON array (at most 5 objects) in a ```json fence, nothing else.'
  if (f.kind === 'game') return `Find this video game:\n${line('Title', f.title)}${line('Studio', f.author)}${line('Platform', f.form)}\n`
    + `Return objects with: title, studio, platform, year, summary (2–3 sentences), cover (direct image URL, only if you saw it on a page).\n${rules}`
  if (f.kind === 'vinyl') return `Find this vinyl record:\n${line('Title', f.title)}${line('Artist', f.author)}${line('Format', f.form)}\n`
    + `Return objects with: title, artist, format, year, summary (2–3 sentences; no tracklist), cover (direct image URL, only if you saw it on a page).\n${rules}`
  return `Find the edition of this ${f.kind === 'manga' ? 'manga volume' : 'book'}:\n${line('Title', f.title)}${line('Author', f.author)}${line('Series', f.series)}${line('Number', f.number)}`
    + `${f.language?.trim() ? `Prefer the edition in ${f.language.trim()}.\n` : ''}\n`
    + 'Return objects with: title, authors (array), pages (number), language (English name), year, isbn (13 digits, only if you saw it on a page), '
    + "summary (2–3 sentences in the book's language), cover (direct image URL, only if you saw it on a page).\n" + rules
}

// Grounded answers can't use JSON mode, so take whatever sits between the first [ and the last ].
export function parseAnswer(text: string): unknown[] | null {
  const s = text.replace(/```(json)?/gi, '')
  const a = s.indexOf('['), b = s.lastIndexOf(']')
  if (a < 0 || b < a) return null
  try {
    const v = JSON.parse(s.slice(a, b + 1))
    return Array.isArray(v) ? v : null
  } catch { return null }
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() && v.trim() !== 'null' ? v.trim() : null)
const url = (v: unknown) => { const s = str(v); return s && /^https?:\/\//i.test(s) ? s.replace(/^http:/i, 'https:') : null }

export function toCandidate(x: Record<string, unknown>): Candidate {
  const authors = Array.isArray(x.authors) ? x.authors.map(str).filter((a): a is string => !!a) : [str(x.studio) ?? str(x.artist)].filter((a): a is string => !!a)
  const pages = Number(x.pages), isbn = str(x.isbn)?.replace(/[\s-]/g, '') ?? null, year = str(String(x.year ?? ''))
  return {
    title: str(x.title) ?? '', authors, pages: Number.isInteger(pages) && pages > 0 ? pages : null, language: str(x.language),
    cover: url(x.cover), year: year?.slice(0, 4) ?? null, summary: str(x.summary),
    isbn: isbn && isIsbn(isbn) ? isbn : null, form: str(x.platform) ?? str(x.format), ai: true, verified: false,
  }
}

// An ISBN either database knows is a real edition: its data wins for title/pages/cover. Unknown ISBNs stay unverified.
export async function verify(c: Candidate): Promise<Candidate> {
  if (!c.isbn) return c
  const rs = await Promise.all([searchBooks(`isbn:${c.isbn}`), searchOpenLibrary({ isbn: c.isbn })])
  const real = mergeCandidates(rs.filter((r): r is Candidate[] => Array.isArray(r)).flat())[0]
  if (!real) return c
  return { ...c, title: real.title || c.title, authors: real.authors.length ? real.authors : c.authors, pages: real.pages ?? c.pages,
    cover: real.cover ?? c.cover, language: c.language ?? real.language, year: c.year ?? real.year, summary: c.summary ?? real.summary, verified: true }
}

export async function askAI(f: AskFields): Promise<Candidate[] | LookupError> {
  // The Gemini key lives in the ask-ai Edge Function (supabase/functions/ask-ai); we send the user's login token.
  let res: Response
  try {
    const { data } = await supabase.auth.getSession()
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ask-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify({ prompt: buildPrompt(f) }),
    })
  } catch (e) {
    return { ok: false, reason: errorText(e) }
  }
  if (res.status === 404) return { ok: false, reason: "AI lookup isn't set up yet (deploy the ask-ai function)" }
  if (res.status === 403) return { ok: false, reason: "AI lookup isn't allowed for this account (ALLOWED_EMAILS)" }
  if (res.status === 429) return { ok: false, reason: 'Too many AI requests — wait a minute' }
  const body = await res.json().catch(() => null) as { error?: { message?: string }; candidates?: { content?: { parts?: { text?: string }[] } }[] } | null
  if (!res.ok) return { ok: false, reason: `AI lookup failed (${res.status})${body?.error?.message ? `: ${body.error.message}` : ''}` }
  const items = parseAnswer(body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '')
  if (!items) return { ok: false, reason: UNREADABLE }
  const cs = items.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object').map(toCandidate).filter((c) => c.title).slice(0, 5)
  return f.kind === 'book' || f.kind === 'manga' ? Promise.all(cs.map(verify)) : cs
}

// Find details: the book databases (books/manga) and the AI together, top 5. An AI failure stays silent when a database answered.
export async function findAll(f: AskFields): Promise<Candidate[] | LookupError> {
  if (f.kind === 'game' || f.kind === 'vinyl') return askAI(f)
  const [d, a] = await Promise.all([findDetails(f), askAI(f)])
  if (!Array.isArray(d) && !Array.isArray(a)) return d
  // Databases first, so their real data wins wherever an AI answer is the same book.
  return rankCandidates(mergeCandidates([...(Array.isArray(d) ? d : []), ...(Array.isArray(a) ? a : [])]), f).slice(0, 5)
}
