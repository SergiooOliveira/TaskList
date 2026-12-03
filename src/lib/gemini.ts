import { findDetails, isIsbn, mergeCandidates, rankCandidates, searchBooks, type Candidate, type LookupError } from './googleBooks'
import { searchOpenLibrary } from './openLibrary'
import { errorText } from './errorText'
import { supabase } from './supabase'

const UNREADABLE = "The AI's answer couldn't be read"

export type AskFields = { kind: 'book' | 'manga' | 'vinyl'; title: string; author: string; series?: string; number?: string; language?: string; known?: string[]; form?: string }

const line = (label: string, v?: string) => (v?.trim() ? `${label}: ${v.trim()}\n` : '')

export function buildPrompt(f: AskFields): string {
  const rules = 'Use null for anything you did not find. Never invent ISBNs or URLs. Reply with ONLY a JSON array (at most 5 objects) in a ```json fence, nothing else.'
  if (f.kind === 'vinyl') return `Find this vinyl record:\n${line('Title', f.title)}${line('Artist', f.author)}${line('Format', f.form)}\n`
    + `Return objects with: title, artist, format, year, summary (2–3 sentences; no tracklist), cover (direct image URL, only if you saw it on a page).\n${rules}`
  const what = f.kind === 'manga' ? 'manga volume' : 'book', lang = f.language?.trim(), series = f.series?.trim(), n = f.number?.trim()
  const head = series && n ? `Find ${what} number ${n} of the series "${series}"${f.author.trim() ? ` by ${f.author.trim()}` : ''}.\n${line('Title (may be partial)', f.title)}`
    : `Find this ${what}:\n${line('Title', f.title)}${line('Author', f.author)}${line('Series', series)}${line('Number', n)}`
  // The language and the user's other volumes pin the edition: same translation, same publisher, same naming.
  const edition = lang ? `It must be the ${lang} edition${/^portug/i.test(lang) && !f.known?.length ? ' published in Portugal (not Brazil) when one exists' : ''}: `
    + `give the title exactly as printed on that edition, not the original title or another translation. Results in other languages are wrong.\n` : ''
  const known = f.known?.length ? `The user already has these books of the series, in the edition to match:\n${f.known.map((k) => `- ${k}\n`).join('')}` : ''
  return head + edition + known + '\n'
    + 'Return objects with: title, authors (array), series_number (number), pages (number), language (English name), year, isbn (13 digits, only if you saw it on a page), '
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
  const authors = Array.isArray(x.authors) ? x.authors.map(str).filter((a): a is string => !!a) : [str(x.artist)].filter((a): a is string => !!a)
  const pages = Number(x.pages), isbn = str(x.isbn)?.replace(/[\s-]/g, '') ?? null, year = str(String(x.year ?? ''))
  return {
    title: str(x.title) ?? '', authors, pages: Number.isInteger(pages) && pages > 0 ? pages : null, language: str(x.language),
    cover: url(x.cover), year: year?.slice(0, 4) ?? null, summary: str(x.summary),
    isbn: isbn && isIsbn(isbn) ? isbn : null, form: str(x.format), ai: true, verified: false,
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
  if (res.status === 403) return { ok: false, reason: "AI lookup isn't allowed for this account (ALLOWED_EMAILS)" }
  const body = await res.json().catch(() => null) as { error?: { message?: string }; candidates?: { content?: { parts?: { text?: string }[] } }[] } | null
  // Supabase's own 404 (no such function) has no Google `error.message`; Google's 404 means an unknown model name (GEMINI_MODEL).
  if (res.status === 404) return { ok: false, reason: body?.error?.message
    ? `The AI model wasn't found — check GEMINI_MODEL (${body.error.message})` : "AI lookup isn't set up yet (deploy the ask-ai function)" }
  // Google's text says which limit: per minute, per day, or "limit: 0" (that model isn't on the free tier).
  if (res.status === 429) return { ok: false, reason: `Too many AI requests — wait a minute${body?.error?.message ? ` (${body.error.message.split('\n')[0].slice(0, 200)})` : ''}` }
  if (!res.ok) return { ok: false, reason: `AI lookup failed (${res.status})${body?.error?.message ? `: ${body.error.message}` : ''}` }
  const items = parseAnswer(body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '')
  if (!items) return { ok: false, reason: UNREADABLE }
  const cs = items.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object').filter((x) => !f.number || x.series_number == null || Number(x.series_number) === Number(f.number)) // the wrong volume is useless
    .map(toCandidate).filter((c) => c.title).slice(0, 5)
  return f.kind === 'book' || f.kind === 'manga' ? Promise.all(cs.map(verify)) : cs
}

// Find details: the book databases (books/manga) and the AI together, top 5. When a database answered, an AI failure
// comes back as a side note instead of hiding the results.
export type Found = { found: Candidate[] | LookupError; aiError?: string }
export async function findAll(f: AskFields): Promise<Found> {
  if (f.kind === 'vinyl') return { found: await askAI(f) }
  const [d, a] = await Promise.all([findDetails(f), askAI(f)])
  if (!Array.isArray(d) && !Array.isArray(a)) return { found: d, aiError: a.reason }
  // Databases first, so their real data wins wherever an AI answer is the same book.
  const found = rankCandidates(mergeCandidates([...(Array.isArray(d) ? d : []), ...(Array.isArray(a) ? a : [])]), f).slice(0, 5)
  return { found, aiError: Array.isArray(a) ? (a.length ? undefined : 'the AI found nothing') : a.reason }
}
