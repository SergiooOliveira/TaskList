import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import ItemForm from './ItemForm'

const setup = (initial = {}) => {
  const onSave = vi.fn()
  render(<ItemForm initial={{ url: 'https://www.x.test/a', title: 'Cam', ...initial }} onSave={onSave} onCancel={vi.fn()} />)
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  return { onSave, type, save }
}

it('requires a name', () => {
  const { onSave, type, save } = setup()
  type('Name', '  ')
  save()
  expect(screen.getByText('Add a name')).toBeInTheDocument()
  expect(onSave).not.toHaveBeenCalled()
})
it('converts the price to cents', () => {
  const { onSave, type, save } = setup()
  type('Price (€)', '1.299,99')
  save()
  expect(onSave).toHaveBeenCalledWith({ url: 'https://www.x.test/a', title: 'Cam', image_url: null, store: 'x.test', price_cents: 129999, category: null })
})
it('saves an empty price as null', () => {
  const { onSave, save } = setup()
  save()
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ price_cents: null }))
})
it('rejects a non-http link', () => {
  const { onSave, type, save } = setup()
  type('Link', 'javascript:x')
  save()
  expect(screen.getByText('Use a http or https link')).toBeInTheDocument()
  expect(onSave).not.toHaveBeenCalled()
})
it('rejects an unparseable price and a bad picture URL', () => {
  const { onSave, type, save } = setup()
  type('Price (€)', 'abc')
  save()
  expect(screen.getByText('Use a price like 12,99')).toBeInTheDocument()
  type('Price (€)', '')
  type('Picture URL', 'ftp://x')
  save()
  expect(screen.getAllByText('Use a http or https link')).toHaveLength(1)
  expect(onSave).not.toHaveBeenCalled()
})
it('shows Saving… and disables Save while saving so a double click saves once', async () => {
  let done!: () => void
  const onSave = vi.fn(() => new Promise<void>((r) => (done = r)))
  render(<ItemForm initial={{ url: 'https://x.test/a', title: 'Cam' }} onSave={onSave} onCancel={vi.fn()} />)
  const btn = screen.getByRole('button', { name: 'Save' })
  fireEvent.click(btn)
  fireEvent.click(btn)
  expect(onSave).toHaveBeenCalledTimes(1)
  expect(btn).toBeDisabled()
  expect(btn).toHaveTextContent('Saving…')
  expect(btn).toHaveAttribute('aria-busy', 'true')
  done()
  await waitFor(() => expect(btn).toBeEnabled())
  expect(btn).toHaveTextContent('Save')
  expect(btn).not.toHaveAttribute('aria-busy')
})
it('keeps the form open with the reason when saving fails', async () => {
  const onSave = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
  render(<ItemForm initial={{ url: 'https://x.test/a', title: 'Cam' }} onSave={onSave} onCancel={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("You're offline — check your connection.")
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
})
it('picks an existing type from the list', () => {
  const onSave = vi.fn()
  render(<ItemForm initial={{ url: 'https://x.test/a', title: 'Cam' }} types={['Books', 'Vinyls']} onSave={onSave} onCancel={vi.fn()} />)
  fireEvent.focus(screen.getByLabelText('Type'))
  fireEvent.click(screen.getByRole('option', { name: 'Vinyls' }))
  expect(screen.getByLabelText('Type')).toHaveValue('Vinyls')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ category: 'Vinyls' }))
})

it('saves a typed type trimmed', () => {
  const onSave = vi.fn()
  render(<ItemForm initial={{ url: 'https://x.test/a', title: 'Cam' }} onSave={onSave} onCancel={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Type'), { target: { value: '  Vinyls ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ category: 'Vinyls' }))
})
