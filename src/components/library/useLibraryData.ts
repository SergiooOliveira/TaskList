import { useCallback, useEffect, useState } from 'react'
import { listItems, type Item } from '../../lib/items'
import { listReads, type Read } from '../../lib/reads'
import { errorText, failText } from '../../lib/errorText'
import { toast } from '../Toast'

// Items + reads for the library screens, with local patching after a write and a short-lived error line.
// `failed` is the load failure in words ('' when loading or loaded).
export function useLibraryData() {
  const [data, setData] = useState<{ items: Item[]; reads: Read[] } | null>(null)
  const [failed, setFailed] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(() => {
    setFailed('')
    Promise.all([listItems(), listReads()]).then(([items, reads]) => setData({ items, reads }), (e) => setFailed(errorText(e)))
  }, [])
  useEffect(load, [load])

  const fail = (e: unknown) => {
    toast(failText('save', e))
    setError(errorText(e))
    setTimeout(() => setError(''), 4000)
  }
  const saveRead = (r: Read) => setData((d) => d && { ...d, reads: [...d.reads.filter((x) => x.id !== r.id), r] })
  const saveItems = (us: Item[]) => setData((d) => d && { ...d, items: d.items.map((x) => us.find((u) => u.id === x.id) ?? x) })
  return { data, failed, error, load, fail, saveRead, saveItems }
}
