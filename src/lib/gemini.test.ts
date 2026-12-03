import { askAI, buildPrompt, findAll, parseAnswer } from './gemini'
import * as gb from './googleBooks'

const answer = (text: string) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) }) as Response
const fenced = (x: unknown) => `Here you go:\n\`\`\`json\n${JSON.stringify(x)}\n\`\`\``
const book = { kind: 'book' as const, title: 'Lendários', author: 'Tracy Deonn', language: 'Portuguese' }

vi.mock('./supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) } } }))
beforeEach(() => { vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co'); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon') })
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

test('parses a fenced JSON answer and posts a grounded request', async () => {
  const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer(fenced([{ title: 'Blue', artist: 'Joni Mitchell', format: 'LP', year: 1971, summary: 'Folk.', cover: null }])))
  const r = await askAI({ kind: 'vinyl', title: 'Blue', author: '' })
  expect(r).toEqual([{ title: 'Blue', authors: ['Joni Mitchell'], pages: null, language: null, cover: null, year: '1971', summary: 'Folk.', isbn: null, form: 'LP', ai: true, verified: false }])
  const [url, init] = f.mock.calls[0]
  expect(url).toBe('https://x.supabase.co/functions/v1/ask-ai') // the key stays in the Edge Function
  expect(init!.headers).toMatchObject({ apikey: 'anon', Authorization: 'Bearer tok' })
  expect(JSON.parse(String(init!.body)).prompt).toContain('Find this vinyl record')
})

test('prompt asks for the language and forbids invented ISBNs', () => {
  const p = buildPrompt(book)
  expect(p).toContain('It must be the Portuguese edition')
  expect(p).toContain('Never invent ISBNs or URLs')
  expect(buildPrompt({ kind: 'vinyl', title: 'Blue', author: '' })).toContain('artist, format')
  expect(parseAnswer('no json here')).toBeNull()
})

test('an unreadable answer, a 429, a 403 and a missing function each give a readable reason', async () => {
  const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer('Sorry, I could not find it [maybe'))
  expect(await askAI(book)).toEqual({ ok: false, reason: "The AI's answer couldn't be read" })
  f.mockResolvedValue({ ok: false, status: 429, json: async () => ({}) } as Response)
  expect(await askAI(book)).toEqual({ ok: false, reason: 'Too many AI requests — wait a minute' })
  f.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: { message: 'API key not valid.' } }) } as Response)
  expect(await askAI(book)).toEqual({ ok: false, reason: 'AI lookup failed (400): API key not valid.' })
  f.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) } as Response)
  expect(await askAI(book)).toEqual({ ok: false, reason: "AI lookup isn't set up yet (deploy the ask-ai function)" })
})

test('a book ISBN known to Google Books is verified and its real data wins', async () => {
  const ai = [{ title: 'Lendarios', authors: ['Tracy Deonn'], pages: 999, language: 'Portuguese', isbn: '9789722512345', summary: 'Resumo.', cover: null },
    { title: 'Made up', authors: ['X'], isbn: '9780000000002' }]
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => {
    const s = String(u)
    if (s.includes('/functions/v1/ask-ai')) return answer(fenced(ai))
    if (s.includes('googleapis.com/books') && s.includes('9789722512345'))
      return { ok: true, json: async () => ({ items: [{ volumeInfo: { title: 'Lendários', authors: ['Tracy Deonn'], pageCount: 480, imageLinks: { thumbnail: 'https://books.test/c.jpg' } } }] }) } as Response
    return { ok: true, json: async () => ({}) } as Response
  })
  const r = await askAI(book)
  expect(r).toMatchObject([
    { title: 'Lendários', pages: 480, cover: 'https://books.test/c.jpg', summary: 'Resumo.', isbn: '9789722512345', ai: true, verified: true },
    { title: 'Made up', verified: false },
  ])
})

test('findAll: databases and AI together, the same book merged, top 5; an AI failure is a side note', async () => {
  const real = (title: string): gb.Candidate => ({ title, authors: ['Tracy Deonn'], pages: 480, language: 'Portuguese', cover: 'https://c/x.jpg', year: '2021', summary: null, isbn: null })
  vi.spyOn(gb, 'findDetails').mockResolvedValue([real('Lendários'), real('Sangrentos'), real('A'), real('B')])
  const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer(fenced([{ title: 'Lendários', authors: ['Tracy Deonn'], summary: 'Resumo longo.' }, { title: 'Encantados', authors: ['Tracy Deonn'] }])))
  const r = (await findAll(book)).found as gb.Candidate[]
  expect(r).toHaveLength(5)
  expect(r.find((c) => c.title === 'Lendários')).toMatchObject({ pages: 480, summary: 'Resumo longo.' }) // one entry, real data + AI summary
  expect(r.map((c) => c.title)).toContain('Encantados')
  f.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) } as Response)
  const after = await findAll(book)
  expect(after.found).toHaveLength(4)
  expect(after.aiError).toBe("AI lookup isn't set up yet (deploy the ask-ai function)")
})

test('series + number: asks for that volume in that edition, lists the user\'s other volumes, drops a wrong volume', async () => {
  const f = { kind: 'book' as const, title: '', author: 'J. K. Rowling', series: 'Harry Potter', number: '4', language: 'Portuguese',
    known: ['#1 "Harry Potter e a Pedra Filosofal" (Portuguese)'] }
  const p = buildPrompt(f)
  expect(p).toContain('book number 4 of the series "Harry Potter" by J. K. Rowling')
  expect(p).toContain('It must be the Portuguese edition: ') // known volumes pin the edition, so no Portugal-vs-Brazil guess
  expect(buildPrompt({ ...f, known: [] })).toContain('Portuguese edition published in Portugal')
  expect(p).toContain('- #1 "Harry Potter e a Pedra Filosofal" (Portuguese)')
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer(fenced([
    { title: 'Harry Potter e o Prisioneiro de Azkaban', authors: ['J. K. Rowling'], series_number: 3 },
    { title: 'Harry Potter e o Cálice de Fogo', authors: ['J. K. Rowling'], series_number: 4 }])))
  expect((await askAI(f) as gb.Candidate[]).map((c) => c.title)).toEqual(['Harry Potter e o Cálice de Fogo'])
})

test("a 429 keeps Google's reason, so a daily or free-tier limit is told apart from a per-minute one", async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 429, json: async () => ({ error: { message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0\nmore' } }) } as Response)
  expect(await askAI(book)).toEqual({ ok: false, reason: 'Too many AI requests — wait a minute (Quota exceeded for metric: generate_content_free_tier_requests, limit: 0)' })
})

test("a 404 from Google names the model problem; Supabase's own 404 says the function is missing", async () => {
  const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: { code: 404, message: 'models/gemini-x is not found for API version v1beta' } }) } as Response)
  expect(await askAI(book)).toEqual({ ok: false, reason: "The AI model wasn't found — check GEMINI_MODEL (models/gemini-x is not found for API version v1beta)" })
  f.mockResolvedValue({ ok: false, status: 404, json: async () => ({ code: 'NOT_FOUND', message: 'Requested function was not found' }) } as Response)
  expect(await askAI(book)).toEqual({ ok: false, reason: "AI lookup isn't set up yet (deploy the ask-ai function)" })
})
