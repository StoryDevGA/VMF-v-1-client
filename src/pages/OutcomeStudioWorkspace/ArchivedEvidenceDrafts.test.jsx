import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OutcomeStudioWorkspace from './OutcomeStudioWorkspace.jsx'
import WorkingDraftPreview from './WorkingDraftPreview.jsx'
import { clearTokens, getSessionRevision, setTokens } from '../../utils/tokenStorage.js'

const state = vi.hoisted(() => ({ query: {}, scope: {}, saveState: {}, save: vi.fn(), read: vi.fn() }))
vi.mock('../../hooks/useTenantContext.js', () => ({ useTenantContext: () => state.scope }))
// Ordinary provider hooks deliberately absent: mounting that path must fail this test.
vi.mock('../../store/api/runtimeInstanceApi.js', () => ({
  useGetArchivedEvidencePreviewQuery: (...args) => { state.read(...args); return state.query },
  useSaveArchivedEvidencePreviewMutation: () => [state.save, state.saveState],
}))

const runtimeKey = 'ss060-am02-0123456789abcdef01234567'
const draft = {
  draftId: 'retained-draft', title: 'Retained positioning', draftHash: 'saved-hash',
  buyerComprehension: 'Buyer comprehension remains open.', limitations: ['Archived material only.'],
  positioning: [{ evidenceId: 'source', claim: 'Source-attributed positioning.', url: 'https://example.com/' }],
  evidence: [{ evidenceId: 'source', excerpt: 'Retained excerpt.', url: 'https://example.com/', retrievedAt: '2026-11-17' }],
  stages: { GENERATION: { status: 'NOT_RUN' }, ARL: { status: 'NOT_RUN' } },
  manifestHash: 'manifest-hash', handoffHash: 'handoff-hash',
}

function renderWorkspace(query = '') {
  return render(<MemoryRouter initialEntries={[`/app/runtime/${runtimeKey}/outcome-studio${query}`]}>
    <Routes><Route path="/app/runtime/:runtimeInstanceId/outcome-studio" element={<OutcomeStudioWorkspace />} /></Routes>
  </MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks()
  state.scope = { customerId: 'customer', tenantId: 'tenant' }
  state.saveState = {}
  state.query = { currentData: { data: { status: 'INPUTS_VERIFIED', draft, runtimeHandoffStatus: 'VERIFIED' } }, refetch: vi.fn() }
})

describe('archived drafts in the existing Outcome Studio page', () => {
  it('offers only explicit completion when a verified historical handoff needs its output-contract upgrade', async () => {
    state.query.currentData.data = { status: 'INPUTS_VERIFIED', draft: null,
      successorAvailable: true, runtimeHandoffStatus: 'VERIFIED' }
    state.save.mockResolvedValue({ data: {} })
    renderWorkspace()
    expect(screen.queryByRole('button', { name: 'Save to Outcome Studio' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Preview' })).not.toBeInTheDocument()
    expect(screen.queryByText('Source-attributed positioning.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save completed handoff' })).toBeEnabled()
    expect(state.save).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Save completed handoff' }))
    expect(state.save).toHaveBeenCalledOnce()
    expect(state.query.refetch).toHaveBeenCalledOnce()
  })

  it('clears the opened preview and requests a separate cache entry after a same-scope account change', async () => {
    renderWorkspace()
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(screen.getByRole('article', { name: 'Saved preview' })).toBeInTheDocument()
    const previousRevision = state.read.mock.lastCall[0].sessionRevision
    state.query = { currentData: undefined, isFetching: true, refetch: vi.fn() }
    act(() => setTokens({ accessToken: 'replacement-account', refreshToken: 'replacement-refresh' }))
    expect(state.read.mock.lastCall[0]).toEqual(expect.objectContaining({
      customerId: 'customer', tenantId: 'tenant', sessionRevision: getSessionRevision(),
    }))
    expect(getSessionRevision()).toBeGreaterThan(previousRevision)
    expect(screen.queryByRole('article', { name: 'Saved preview' })).not.toBeInTheDocument()
    expect(state.save).not.toHaveBeenCalled()
  })

  it.each(['logout', 'account', 'customer', 'tenant', 'unmount'])('ignores a late save after %s changes', async (change) => {
    state.query.currentData.data.draft = null
    state.query.currentData.data.successorAvailable = true
    const oldRefetch = state.query.refetch
    let complete
    state.save.mockReturnValue(new Promise(resolve => { complete = resolve }))
    const view = renderWorkspace()
    await userEvent.click(screen.getByRole('button', { name: 'Save completed handoff' }))
    if (change === 'logout') act(() => clearTokens())
    if (change === 'account') act(() => setTokens({ accessToken: 'new-account', refreshToken: 'new-refresh' }))
    if (change === 'customer' || change === 'tenant') {
      state.scope = { ...state.scope, [`${change}Id`]: `different-${change}` }
      view.rerender(<MemoryRouter><Routes><Route path="/app/runtime/:runtimeInstanceId/outcome-studio" element={<OutcomeStudioWorkspace />} /></Routes></MemoryRouter>)
    }
    if (change === 'unmount') view.unmount()
    await act(async () => { complete({ data: { data: { draft } } }) })
    expect(oldRefetch).not.toHaveBeenCalled()
    expect(screen.queryByRole('article', { name: 'Saved preview' })).not.toBeInTheDocument()
  })

  it('shows a failed save without refetching or presenting success', async () => {
    state.query.currentData.data.draft = null
    state.query.currentData.data.successorAvailable = true
    state.save.mockResolvedValue({ error: { status: 409 } })
    const view = renderWorkspace()
    await userEvent.click(screen.getByRole('button', { name: 'Save completed handoff' }))
    state.saveState = { isError: true }
    view.rerender(<MemoryRouter><Routes><Route path="/app/runtime/:runtimeInstanceId/outcome-studio" element={<OutcomeStudioWorkspace />} /></Routes></MemoryRouter>)
    expect(screen.getByRole('alert')).toHaveTextContent('The preview draft could not be saved.')
    expect(state.query.refetch).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Preview' })).not.toBeInTheDocument()
  })

  it('renders the saved schema order, exact source span and unknowns in the shared Preview', async () => {
    const titles = ['Request purpose/question', 'Source-attributed positioning', 'Supporting evidence and source lineage',
      'Open questions', 'Limitations and evidence gaps', 'Follow-up evidence needed and route state']
    state.query.currentData.data.draft = { ...draft, executiveSnapshot: 'Legacy summary must not render',
      framework_state: { website_analysis: { report_brief: { outcome_studio_request_payload: {
        customerIntake: { status: 'NOT_SUPPLIED', reason: 'Only archived source evidence is in scope.' },
      } } } },
      sections: titles.map((title, index) => ({ title,
        ...(index === 0 ? { paragraphs: ['Bounded positioning question.'] } : {}),
        ...(index === 1 ? { executiveSnapshot: 'Quoted source summary.', claims: draft.positioning } : {}),
        ...(index === 2 ? { evidence: [{ ...draft.evidence[0], sourceId: 'retained-source',
          span: { start: 12, end: 29, coordinateSystem: 'UTF16_CODE_UNIT' }, mappingStatus: 'UNASSIGNED' }] } : {}),
        ...(index === 4 ? { qualifications: [{ evidenceId: 'source', qualifications: ['SOURCE_ASSERTION_NOT_INDEPENDENTLY_VERIFIED'],
          recordedConfidence: null, unknowns: [{ field: 'certainty', reason: 'NOT_RECORDED' }] }] } : {}),
      })) }
    renderWorkspace()
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }))
    const article = screen.getByRole('article', { name: 'Saved preview' })
    expect(within(article).getAllByRole('heading', { level: 3 }).map(node => node.textContent)).toEqual(titles)
    expect(article).toHaveTextContent('Extracted-text span 12–29 (UTF16_CODE_UNIT)')
    expect(article).toHaveTextContent('certainty (NOT_RECORDED)')
    expect(article).toHaveTextContent('Confidence: Not recorded')
    expect(article).toHaveTextContent('UNASSIGNED')
    expect(article).toHaveTextContent('Customer intake: none supplied. Only archived source evidence is in scope.')
    expect(within(article).getByRole('link', { name: 'Snapshot source 1' })).toHaveAttribute('href', 'https://example.com/')
    expect(article).not.toHaveTextContent('Legacy summary must not render')
    expect(state.save).not.toHaveBeenCalled()
  })

  it('opens shared Content/Governance without generation or approval actions', async () => {
    const user = userEvent.setup()
    renderWorkspace()
    expect(screen.getByRole('heading', { name: 'Outcome Studio', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Working Drafts' })).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    const preview = screen.getByRole('region', { name: 'Outcome Studio working draft preview' })
    expect(within(preview).getByText('saved-hash')).toBeInTheDocument()
    expect(within(preview).getByRole('link', { name: 'Homepage source 1' })).toHaveAttribute('href', 'https://example.com/')
    expect(preview).toHaveTextContent('Buyer comprehension remains open.')
    await user.click(within(preview).getByRole('tab', { name: 'Governance' }))
    expect(preview).toHaveTextContent('Runtime handoff verified')
    expect(preview).toHaveTextContent('GENERATION: NOT_RUN')
    expect(within(preview).queryByRole('tab', { name: 'Compare' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Conversation', exact: true }))
    expect(screen.getByText(/Generation is unavailable/)).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Approved Outputs', exact: true }))
    expect(within(screen.getByRole('tabpanel', { name: 'Approved Outputs' })).getByText(/Approval, finalisation and publication are unavailable/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /generate|approve|publish|discard/i })).not.toBeInTheDocument()
    expect(state.save).not.toHaveBeenCalled()
  })

  it.each([
    ['?draft=archived-excerpts', false, false],
    ['?draft=archived-positioning', true, false],
    ['?draft=website-analysis', false, true],
  ])('selects the exact saved variant for %s', (query, synthesis, handoff) => {
    renderWorkspace(query)
    expect(state.read).toHaveBeenCalledWith(expect.objectContaining({ runtimeInstanceId: runtimeKey, synthesis, handoff }), expect.any(Object))
    expect(state.save).not.toHaveBeenCalled()
  })

  it.each(['loading', 'error', 'missing'])('hides saved preview while %s', (mode) => {
    if (mode === 'loading') state.query.isFetching = true
    if (mode === 'error') state.query.isError = true
    if (mode === 'missing') state.query.currentData = undefined
    renderWorkspace()
    expect(screen.queryByRole('button', { name: 'Preview' })).not.toBeInTheDocument()
    expect(screen.queryByText('Source-attributed positioning.')).not.toBeInTheDocument()
    expect(state.save).not.toHaveBeenCalled()
  })

  it('keeps the original excerpt-only save without creating a new synthesis or historical handoff', () => {
    state.query.currentData.data.draft = null
    renderWorkspace('?draft=archived-excerpts')
    expect(screen.getByRole('button', { name: 'Save preview draft' })).toBeEnabled()
    expect(state.save).not.toHaveBeenCalled()
  })

  it.each(['', '?draft=archived-positioning'])('does not offer a first save or legacy binding for %s', query => {
    state.query.currentData.data.draft = null
    state.query.currentData.data.runtimeHandoffStatus = 'PENDING_BINDING'
    renderWorkspace(query)
    expect(screen.queryByRole('button', { name: /Save|Bind/ })).not.toBeInTheDocument()
    expect(state.save).not.toHaveBeenCalled()
  })

  it('shows the existing blocked message and next action without exposing a stale draft or bind control', () => {
    state.query.currentData.data = { status: 'BLOCKED', route: 'ESCALATE', draft,
      runtimeHandoffStatus: 'PENDING_BINDING', blockers: [{
        message: 'The archived evidence could not be verified.', nextAction: 'Ask the administrator to verify the receipt bindings.',
      }] }
    renderWorkspace()
    expect(screen.getByRole('alert')).toHaveTextContent('The archived evidence could not be verified.')
    expect(screen.getByRole('alert')).toHaveTextContent('Ask the administrator to verify the receipt bindings.')
    expect(screen.queryByRole('button', { name: /Preview|Bind handoff|Save/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Source-attributed positioning.')).not.toBeInTheDocument()
    expect(state.save).not.toHaveBeenCalled()
  })
})

describe('shared working draft preview', () => {
  it('retains disabled Compare and controlled tab changes', async () => {
    const changed = vi.fn()
    render(<WorkingDraftPreview title="Draft" available activeTab={0} onTabChange={changed} showCompare content="Body" governance="Checks" />)
    expect(screen.getByRole('tab', { name: 'Compare' })).toBeDisabled()
    await userEvent.click(screen.getByRole('tab', { name: 'Governance' }))
    expect(changed).toHaveBeenCalledWith(1)
    expect(screen.getByRole('tab', { name: 'Content' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows the supplied error instead of content in both tabs', async () => {
    render(<WorkingDraftPreview title="Draft" hasError error={<p role="alert">Read refused</p>} content="Old body" governance="Old checks" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Read refused')
    expect(screen.queryByText('Old body')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Governance' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Read refused')
    expect(screen.queryByText('Old checks')).not.toBeInTheDocument()
  })
})
