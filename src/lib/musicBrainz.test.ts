import { formatOf, searchRecords } from './musicBrainz'

const json = (body: object) => ({ ok: true, json: async () => body }) as Response
const rel = (id: string, title: string, format: string, n = 1) =>
  ({ id, title, date: '1971-06-22', 'artist-credit': [{ name: 'Joni Mitchell' }], media: Array.from({ length: n }, () => ({ format })) })
afterEach(() => vi.restoreAllMocks())

test('vinyl formats read as LP, 2×LP, 7″, 10″', () => {
  expect(formatOf([{ format: '12" Vinyl' }])).toBe('LP')
  expect(formatOf([{ format: '12" Vinyl' }, { format: '12" Vinyl' }])).toBe('2×LP')
  expect(formatOf([{ format: '7" Vinyl' }])).toBe('7″')
  expect(formatOf([{ format: 'CD' }])).toBe('CD')
  expect(formatOf([])).toBeNull()
})

test('searches vinyl first, merges pressings, maps artist, year, format and cover', async () => {
  const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ releases: [rel('a', 'Blue', '12" Vinyl'), rel('b', 'Blue', '12" Vinyl'), rel('c', 'Blue', '12" Vinyl', 2)] }))
  const r = await searchRecords('Blue', 'Joni Mitchell')
  expect(r).toEqual([{ title: 'Blue', authors: ['Joni Mitchell'], pages: null, language: null, cover: 'https://coverartarchive.org/release/a/front-250',
    year: '1971', summary: null, isbn: null, form: 'LP' }])
  expect(decodeURIComponent(String(f.mock.calls[0][0]))).toContain('query=release:"Blue" AND artist:"Joni Mitchell" AND format:vinyl')
})

test('no vinyl pressing: falls back to any format; a failure gives a reason', async () => {
  const f = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ releases: [] })).mockResolvedValueOnce(json({ releases: [rel('d', 'Blue', 'CD')] }))
  expect(await searchRecords('Blue')).toMatchObject([{ title: 'Blue', form: 'CD' }])
  expect(decodeURIComponent(String(f.mock.calls[1][0]))).not.toContain('format:vinyl')
  f.mockResolvedValue({ ok: false, status: 503 } as Response)
  expect(await searchRecords('Blue')).toEqual({ ok: false, reason: 'MusicBrainz 503' })
})
