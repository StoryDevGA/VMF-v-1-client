import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { clearTokens } from '../../utils/tokenStorage.js'
import DirectWebResearchPanel from './DirectWebResearchPanel.jsx'
const calls = vi.hoisted(() => ({ start: vi.fn(), lookup: {}, detail: {}, lookupArgs: vi.fn(), detailArgs: vi.fn(), refresh: vi.fn() }))
vi.mock('../../store/api/runtimeInstanceApi.js', () => ({ useStartWebResearchRunMutation: () => [calls.start],
  useGetWebResearchRunsQuery: (...args) => { calls.lookupArgs(...args); return calls.lookup },
  useGetWebResearchRunQuery: (...args) => { calls.detailArgs(...args); return calls.detail } }))
const scope = { runtimeInstanceId: 'unit-runtime', customerId: 'a'.repeat(24), tenantId: 'b'.repeat(24) }
const brief = { companyName: 'Unit company', targetOffer: 'Unit service', marketRegion: 'Unit region', notes: 'Unit instructions', websiteSources: ['https://unit.example/'] }
const key = '12345678-1234-4123-8123-123456789aba', id = '12345678-1234-4123-8123-123456789abc'
const row = () => ({ contractVersion: 'web-research.v1', scope: { ...scope, runtimeInstanceId: 'c'.repeat(24), runtimeInstanceKey: scope.runtimeInstanceId },
  runId: id, attemptId: '12345678-1234-4123-8123-123456789abd', status: 'RUNNING', active: true,
  input: { companyName: brief.companyName, websiteUrl: brief.websiteSources[0], productService: brief.targetOffer, marketRegion: brief.marketRegion, researchBrief: brief.notes, categories: ['WEBSITE'] },
  provider: 'OPENAI', model: 'unit-model', createdAt: '2026-11-27T12:00:00Z', deadlineAt: '2026-11-27T12:05:00Z', completedAt: null, result: null, reason: null,
  admissionAuditId: 'd'.repeat(24), terminalAuditId: null })
const otherRunId = '12345678-1234-4123-8123-123456789abe'
const Location = () => {
  const navigate = useNavigate(), location = useLocation()
  return <><output data-testid="location">{location.search}</output>
    <button onClick={() => navigate('?webResearchRunId=' + otherRunId)}>Select another saved Run</button>
    <button onClick={() => navigate(-1)}>Return to previous research route</button></>
}
const show = (props = {}, route = '/app/intelligence?view=context') => render(<MemoryRouter initialEntries={[route]}><DirectWebResearchPanel scope={scope} brief={brief} active onRecorded={calls.refresh} {...props} /><Location /></MemoryRouter>)
const website = () => fireEvent.click(screen.getByRole('checkbox', { name: 'Official website' }))
beforeEach(() => {
  calls.start.mockReset(); calls.lookupArgs.mockReset(); calls.detailArgs.mockReset(); calls.refresh.mockReset()
  calls.lookup = { isUninitialized: true }; calls.detail = { isUninitialized: true }
  calls.start.mockImplementation(() => { calls.detail = { currentData: { data: { run: row() } } }; return { unwrap: () => Promise.resolve({ data: { run: row(), replay: false } }) } })
})
describe('minimum direct research trigger and readback', () => {
  it('has only five direct categories, requires selection and never posts on mount', () => {
    show()
    expect(screen.getAllByRole('checkbox')).toHaveLength(5)
    expect(screen.queryByRole('checkbox', { name: 'LinkedIn' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start research' })).toBeDisabled()
    expect(calls.start).not.toHaveBeenCalled()
    expect(calls.lookupArgs.mock.calls.at(-1)[1].skip).toBe(true)
  })
  it('posts the exact current input once and retains the UUID for read-only recovery', async () => {
    show(); website()
    fireEvent.click(screen.getByRole('button', { name: 'Start research' }))
    await waitFor(() => expect(calls.start).toHaveBeenCalledTimes(1))
    expect(calls.start.mock.calls[0][0]).toMatchObject({ ...scope, body: { requestKey: expect.any(String), input: row().input } })
    expect(calls.start.mock.calls[0][0].body).not.toHaveProperty('fixture')
    await screen.findByLabelText('Saved web research result object')
    expect(screen.getByTestId('location')).toHaveTextContent('webResearchRequestKey=')
    expect(screen.getByTestId('location')).toHaveTextContent('webResearchRunId=' + id)
    expect(JSON.parse(screen.getByLabelText('Saved web research result object').value)).toEqual(row())
  })
  it('a reload with the request UUID reads only the original scoped request', async () => {
    calls.lookup = { currentData: { data: { run: null } }, refetch: vi.fn(() => ({ unwrap: () => Promise.resolve({ data: { run: row() } }) })) }
    show({}, '/app/intelligence?webResearchRequestKey=' + key)
    expect(calls.lookupArgs.mock.calls.at(-1)[0]).toMatchObject({ ...scope, requestKey: key, sessionRevision: expect.any(Number) })
    expect(screen.getByRole('alert')).toHaveTextContent('No saved Run was found')
    fireEvent.click(screen.getByRole('button', { name: 'Refresh saved research Run' }))
    await waitFor(() => expect(calls.lookup.refetch).toHaveBeenCalledTimes(1))
    expect(calls.start).not.toHaveBeenCalled()
  })
  it('does not globally disable a changed input while another Run is active', () => {
    calls.detail = { currentData: { data: { run: row() } } }
    show({}, '/app/intelligence?webResearchRunId=' + id); website()
    expect(screen.getByRole('button', { name: 'Start research' })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'News' }))
    expect(screen.getByRole('button', { name: 'Start research' })).toBeEnabled()
  })
  it('keeps uncertain same-input Start blocked and refresh never reposts', async () => {
    calls.start.mockReturnValue({ unwrap: () => Promise.reject({ data: { error: { message: 'Unit connection uncertain.' } } }) })
    calls.lookup = { currentData: { data: { run: null } }, refetch: vi.fn(() => ({ unwrap: () => Promise.resolve({ data: { run: null } }) })) }
    show(); website(); fireEvent.click(screen.getByRole('button', { name: 'Start research' }))
    await screen.findByText(/Unit connection uncertain/)
    expect(screen.getByRole('button', { name: 'Start research' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Refresh saved research Run' }))
    await waitFor(() => expect(calls.lookup.refetch).toHaveBeenCalledTimes(1))
    expect(calls.start).toHaveBeenCalledTimes(1)
  })
  it.each(['scope', 'session', 'disabled', 'inactive', 'input'])('rejects a retained Start handler after %s departure', async kind => {
    const view = show(); website()
    const button = screen.getByRole('button', { name: 'Start research' })
    const retained = button[Object.keys(button).find(key => key.startsWith('__reactProps'))].onClick
    const props = { scope, brief, active: true, onRecorded: calls.refresh }
    if (kind === 'scope') props.scope = { ...scope, tenantId: 'f'.repeat(24) }
    if (kind === 'session') act(() => clearTokens())
    if (kind === 'disabled') props.disabled = true
    if (kind === 'inactive') props.active = false
    if (kind === 'input') props.brief = { ...brief, notes: 'Changed unit instruction' }
    view.rerender(<MemoryRouter><DirectWebResearchPanel {...props} /><Location /></MemoryRouter>)
    await act(async () => retained())
    expect(calls.start).not.toHaveBeenCalled()
  })
  it.each(['scope', 'session', 'inactive', 'unmount'])('discards a late POST response after %s departure', async kind => {
    let resolve
    calls.start.mockReturnValue({ unwrap: () => new Promise(done => { resolve = done }) })
    const view = show(); website(); fireEvent.click(screen.getByRole('button', { name: 'Start research' }))
    if (kind === 'session') act(() => clearTokens())
    if (kind === 'unmount') view.unmount()
    if (kind === 'scope' || kind === 'inactive') view.rerender(<MemoryRouter><DirectWebResearchPanel scope={kind === 'scope' ? { ...scope, customerId: 'f'.repeat(24) } : scope} brief={brief} active={kind !== 'inactive'} /><Location /></MemoryRouter>)
    await act(async () => resolve({ data: { run: row(), replay: false } }))
    expect(screen.queryByText('The Run was saved. Refresh its recorded result below.')).not.toBeInTheDocument()
    expect(calls.refresh).not.toHaveBeenCalled()
  })
  it.each(['resolve', 'reject', 'leave-and-return'])('discards a late POST %s after external research-route departure', async outcome => {
    let resolve, reject
    calls.start.mockReturnValue({ unwrap: () => new Promise((done, fail) => { resolve = done; reject = fail }) })
    show(); website(); fireEvent.click(screen.getByRole('button', { name: 'Start research' }))
    const originalRequest = calls.start.mock.calls[0][0].body.requestKey
    expect(screen.getByTestId('location')).toHaveTextContent(originalRequest)
    fireEvent.click(screen.getByRole('button', { name: 'Select another saved Run' }))
    if (outcome === 'leave-and-return') fireEvent.click(screen.getByRole('button', { name: 'Return to previous research route' }))
    const selectedRoute = screen.getByTestId('location').textContent
    await act(async () => outcome === 'reject' ? reject({ data: { error: { message: 'OLD_ROUTE_FAILURE' } } }) : resolve({ data: { run: row(), replay: false } }))
    expect(screen.getByTestId('location').textContent).toBe(selectedRoute)
    expect(screen.queryByText(/OLD_ROUTE_FAILURE|The Run was saved/)).not.toBeInTheDocument()
    expect(calls.start).toHaveBeenCalledTimes(1)
    expect(calls.refresh).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Start research' })).toBeEnabled()
  })
  it('discards a late terminal refresh after selecting another saved Run', async () => {
    let resolve
    calls.lookup = { currentData: { data: { run: row() } }, refetch: vi.fn(() => ({ unwrap: () => new Promise(done => { resolve = done }) })) }
    show({}, '/app/intelligence?webResearchRequestKey=' + key)
    fireEvent.click(screen.getByRole('button', { name: 'Refresh saved research Run' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select another saved Run' }))
    await act(async () => resolve({ data: { run: { ...row(), status: 'FAILED', active: false, completedAt: '2026-11-27T12:01:00Z', terminalAuditId: 'e'.repeat(24), reason: 'TIMEOUT', result: {} } } }))
    expect(screen.getByTestId('location')).toHaveTextContent('webResearchRunId=' + otherRunId)
    expect(calls.refresh).not.toHaveBeenCalled()
    expect(calls.start).not.toHaveBeenCalled()
  })
  it('does not display an errored or wrong-scope cached Run as current', () => {
    calls.detail = { currentData: { data: { run: row() } }, error: { status: 503 } }
    const view = show({}, '/app/intelligence?webResearchRunId=' + id)
    expect(screen.queryByLabelText('Saved web research result object')).not.toBeInTheDocument()
    calls.detail.error = null; calls.detail.currentData.data.run.scope.tenantId = 'f'.repeat(24)
    view.rerender(<MemoryRouter><DirectWebResearchPanel scope={scope} brief={brief} active /><Location /></MemoryRouter>)
    expect(screen.queryByLabelText('Saved web research result object')).not.toBeInTheDocument()
  })
})
