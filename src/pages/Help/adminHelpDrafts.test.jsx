import { act, waitFor } from '@testing-library/react'
import { baseQueryWithReauth } from '../../store/api/baseApi.js'
import { clearTokens, setTokens } from '../../utils/tokenStorage.js'
import { beforeEach, vi, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import EditorHelp from './EditorHelp'

vi.mock('../../store/api/baseApi.js', () => ({ baseQueryWithReauth: vi.fn() }))
vi.mock('react-redux', () => ({ useDispatch: () => dispatch }))
const dispatch = vi.fn()
const pages = {
  'framework-package-editor': '# Activation Readiness\n\ncertified verdict is ALLOW\n\n[UI Contract editor](ui-contract-editor.md) and [Discovery Evidence readiness](discovery-evidence-readiness.md)',
  'ui-contract-editor': '# UI Contract\n\nordinary Save stay unavailable\n\n[Framework Package editor](framework-package-editor.md)',
  'discovery-evidence-readiness': '# Discovery\n\nRe-run Checkpoint and do not rely on a computed preview\n\n[Framework Package editor](framework-package-editor.md)',
}

beforeEach(() => {
  baseQueryWithReauth.mockReset().mockImplementation(async ({ url }) => {
    const slug = url.split('/').pop()
    return { data: { data: { slug, source: pages[slug] } } }
  })
})

it.each([401, 403, 503])('shows no article on HTTP %s', async status => {
  baseQueryWithReauth.mockResolvedValueOnce({ error: { status } })
  render(<MemoryRouter initialEntries={['/#editor-help-ui-contract-editor']}><EditorHelp /></MemoryRouter>)
  expect(await screen.findByText('Help article unavailable')).toBeVisible()
  expect(screen.queryByRole('region')).toBeNull()
})

it.each(['logout', 'switch'])('ignores a late response after %s', async action => {
  let resolve
  baseQueryWithReauth.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    .mockResolvedValueOnce({ error: { status: 403 } })
  const view = render(<MemoryRouter initialEntries={['/#editor-help-ui-contract-editor']}><EditorHelp /></MemoryRouter>)
  await waitFor(() => expect(baseQueryWithReauth).toHaveBeenCalledTimes(1))
  act(() => action === 'logout' ? clearTokens() : setTokens({ accessToken: 'test', refreshToken: 'test' }))
  expect(await screen.findByText('Help article unavailable')).toBeVisible()
  await act(async () => resolve({ data: { data: { slug: 'ui-contract-editor', source: '# Old article' } } }))
  expect(screen.queryByText('Old article')).toBeNull()
  view.unmount()
  clearTokens()
})

it('rejects unknown editor articles', async () => {
  render(<MemoryRouter initialEntries={['/#editor-help-constructor']}><EditorHelp /></MemoryRouter>)
  expect(await screen.findByText('Help article unavailable')).toBeVisible()
})

it('keeps the editor query while following all four links and closing Help', async () => {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={['/new?cloneFrom=example']}>
    <EditorHelp topic="framework-package-editor" label="Editor Help" />
  </MemoryRouter>)
  await user.click(screen.getByText('Editor Help'))
  await screen.findByRole('region', { name: /Help article$/ })
  const article = () => screen.getByRole('region', { name: /Help article$/ })
  const follow = name => user.click(within(article()).getByRole('link', { name }))
  expect(article()).toHaveTextContent(/certified verdict is ALLOW/)
  expect(within(article()).getAllByRole('link')).toHaveLength(2)
  await follow('UI Contract editor')
  expect(article()).toHaveTextContent(/ordinary Save stay unavailable/)
  await follow('Framework Package editor')
  await follow('Discovery Evidence readiness')
  expect(article()).not.toHaveTextContent('|')
  expect(article()).toHaveTextContent(/Re-run Checkpoint/)
  expect(article()).toHaveTextContent(/do not rely on a computed preview/i)
  await follow('Framework Package editor')
  expect(article()).toHaveTextContent(/Activation Readiness/)
  expect(screen.getByText('Close Help')).toHaveAttribute('href', '/new?cloneFrom=example')
  await user.click(screen.getByText('Close Help'))
  expect(screen.getByText('Editor Help')).toBeVisible()
})
