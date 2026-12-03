import { errorText, failText } from './errorText'

afterEach(() => vi.restoreAllMocks())

it('maps a failed fetch to the offline line', () => {
  expect(errorText(new TypeError('Failed to fetch'))).toBe("You're offline — check your connection.")
  expect(errorText({ message: 'TypeError: Failed to fetch' })).toBe("You're offline — check your connection.")
  expect(failText('save', new TypeError('Load failed'))).toBe("Couldn't save — check your connection")
})

it('maps any error to the offline line when the browser is offline', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  expect(errorText(new Error('boom'))).toBe("You're offline — check your connection.")
})

it('keeps other messages', () => {
  expect(errorText(new Error('JWT expired'))).toBe('JWT expired')
  expect(errorText({ message: 'duplicate key' })).toBe('duplicate key')
  expect(errorText(null)).toBe('Something went wrong.')
  expect(failText('delete', new Error('x'))).toBe("Couldn't delete")
})
