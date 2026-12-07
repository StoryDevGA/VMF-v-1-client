import { render as renderWithDOM, screen, within } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import IntelligenceHub from './IntelligenceHub.jsx'

const state = vi.hoisted(() => ({ conflict: false, locked: false, evidenceCurrent: true, candidateCurrent: true, candidate: vi.fn(), evidence: vi.fn(), refresh: vi.fn(), accept: vi.fn() }))
vi.mock('./PostLockSubmissionPanel.jsx', () => ({ default: () => null, PostLockMaterial: () => null }))
vi.mock('./PostLockEvidenceHistory.jsx', () => ({ default: () => null }))
const readStore = configureStore({ reducer: () => ({ auth: { user: null } }) })
const render = (ui, options) => renderWithDOM(ui, { wrapper: ({ children }) => <Provider store={readStore}>{children}</Provider>, ...options })
vi.mock('../../hooks/useTenantContext.js', () => ({ useTenantContext: () => ({ customerId: 'customer', tenantId: 'tenant' }) }))
vi.mock('../../store/api/runtimeInstanceApi.js', () => ({
  // Neutral qualification is unavailable in these peer-route fixtures; its own suite verifies saves and receipts.
  useGetEvidenceNeutralQualificationQuery: () => ({ error: { status: 503 }, refetch: vi.fn() }),
  useGetEvidenceNeutralQualificationHistoryQuery: () => ({ error: { status: 503 }, refetch: vi.fn() }),
  useSaveEvidenceNeutralQualificationMutation: () => [vi.fn()],
  useLazyGetEvidenceNeutralQualificationReceiptQuery: () => [vi.fn()],
  useLazyGetEvidenceNeutralQualificationRequestQuery: () => [vi.fn()],

  // Package behavior is verified in its dedicated panel suite; these route fixtures expose an unavailable package read.
  // Existing Context research reads are explicitly unavailable in these non-research route fixtures.
  useGetResearchConfigurationQuery: () => ({ error: { status: 503 }, refetch: state.refresh }),
  useGetWebResearchRunsQuery: () => ({ error: { status: 503 }, isUninitialized: true, refetch: vi.fn() }),
  useGetWebResearchRunQuery: () => ({ error: { status: 503 }, isUninitialized: true, refetch: vi.fn() }),
  useStartWebResearchRunMutation: () => [vi.fn()],
  useCancelAcquisitionRunMutation: () => [vi.fn()],
  useGetEvidencePackageQuery: () => ({ error: { status: 503 }, refetch: vi.fn() }),
  useLazyGetEvidencePackageQuery: () => [vi.fn()],
  useLazyGetEvidencePackageReceiptQuery: () => [vi.fn()],
  useBatchReviewEvidenceMutation: () => [vi.fn()],
  useFreezeEvidencePackageMutation: () => [vi.fn()],
  useSaveEvidencePackageMutation: () => [vi.fn()],
  useGetRuntimePostLockOperationalCapabilityQuery: (_args, options) => ({ isUninitialized: options.skip, refetch: state.refresh }),
  useAcceptRuntimeDiscoveryMutation: () => [state.accept],
  useGetRuntimeStateFindingsQuery: (_args, options) => ({ isUninitialized: options.skip }),
  useGetRuntimeStateSourceSummaryQuery: () => ({ refetch: state.refresh }),
  useGetRuntimeStateEvidenceInventoryQuery: () => ({ refetch: state.refresh }),
  useGetRuntimeStateDiscoveryHealthQuery: () => ({ refetch: state.refresh }),
  useGetRuntimeStateLockBasisQuery: () => ({ refetch: state.refresh }),
  useGetAcquisitionRunsQuery: () => ({ refetch: state.refresh }),
  useGetAcquisitionRunQuery: () => ({}),
  useExecuteRuntimeActionMutation: () => [vi.fn()],
  useUpdateRuntimeDiscoveryInputsMutation: () => [vi.fn()],
  useReviewRuntimeDiscoveryEvidenceMutation: () => [vi.fn()],
  useReviewRuntimeDiscoveryContradictionMutation: () => [vi.fn()],
  useGetRuntimeStateSourcesQuery: () => ({ refetch: state.refresh }),
  useGetRuntimeRendererQuery: ({ runtimeInstanceId }) => ({ currentData: { data: {
    runtimeInstance: { id: runtimeInstanceId, customerId: 'customer', tenantId: state.conflict ? 'other' : 'tenant', name: 'Scoped workspace' },
    revision: { rootRuntimeInstanceKey: 'root', revisionNumber: 2, lineage: [{ relationship: 'CURRENT', runtimeInstanceId }] },
    lock: { locked: state.locked, state: state.locked ? 'LOCKED' : 'UNLOCKED' },
    discovery: { state: { status: 'ACCEPTED' }, sourceRegistrySummary: { count: 0 } },
  } }, refetch: state.refresh }),
  useGetReviewCompletionQuery: () => ({ isLoading: false, refetch: vi.fn() }),
  useCompleteReviewMutation: () => [vi.fn()],
  useGetRuntimeDiscoveryContradictionsQuery: (...args) => {
    state.candidate(...args)
    const data = { data: { candidates: [{ contradictionId: 'one', domain: 'Market', reviewStatus: 'UNREVIEWED' }] } }
    return { data, currentData: state.candidateCurrent ? data : undefined, refetch: state.refresh }
  },
  useGetRuntimeStateEvidenceQuery: (...args) => {
    state.evidence(...args)
    const data = { data: { evidenceObjects: [], total: 853 } }
    return { data, currentData: state.evidenceCurrent ? data : undefined, refetch: state.refresh }
  },
  useGetRuntimeStateGraphManifestQuery: () => ({}),
  useGetRuntimeStateGraphNeighbourhoodQuery: () => ({}),
  useGetRuntimeStateGraphProjectionQuery: () => ({}),
  useGetRuntimeIntelligenceGraphCoverageQuery: () => ({}),
}))
function LocationProbe() {
  const location = useLocation()
  return <output aria-label="Current route">{location.pathname}{location.search}</output>
}
const show = (entry = '/app/intelligence?runtimeInstanceId=root&revisionId=rev-2&view=evidence-readiness') => render(<MemoryRouter initialEntries={[entry]}><LocationProbe /><Routes><Route path="/app/intelligence" element={<IntelligenceHub />} /><Route path="/app/intelligence/quality" element={<p>Quality destination</p>} /></Routes></MemoryRouter>)

describe('Evidence readiness selected-context integration', () => {
  beforeEach(() => { state.conflict = false; state.locked = false; state.evidenceCurrent = true; state.candidateCurrent = true; state.candidate.mockClear(); state.evidence.mockClear(); state.refresh.mockClear() })
  it.each([
    ['editable', false, true],
    ['locked', true, true],
    ['locked unavailable', true, false],
  ])('preserves exact context in both footer destinations with expanded inspection: %s', async (_name, locked, current) => {
    state.locked = locked
    state.evidenceCurrent = current
    state.candidateCurrent = current
    const user = userEvent.setup()
    const rendered = show()
    const tabs = within(screen.getByRole('tablist', { name: 'Intelligence Hub views' }))
    const panel = () => within(screen.getByRole('tabpanel', { name: 'Readiness & publish' }))
    await user.click(panel().getByRole('button', { name: 'Advanced evidence inspection' }))
    await user.click(panel().getByRole('button', { name: '← Review', exact: true }))
    expect(tabs.getByRole('tab', { name: 'Review', exact: true })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/app/intelligence?runtimeInstanceId=root&revisionId=rev-2&view=review')
    await user.click(tabs.getByRole('tab', { name: 'Readiness & publish', exact: true }))
    await user.click(panel().getByRole('button', { name: 'Inspect evidence readiness', exact: true }))
    const dialog = within(screen.getByRole('dialog', { name: 'Detailed evidence readiness' }))
    await user.click(dialog.getByText('Advanced evidence inspection', { selector: 'summary' }))
    await user.click(dialog.getByRole('button', { name: 'Open evidence readiness' }))
    await user.click(panel().getByRole('button', { name: 'Advanced evidence inspection' }))
    await user.click(panel().getByRole('button', { name: 'Readiness & publish →', exact: true }))
    expect(tabs.getByRole('tab', { name: 'Readiness & publish', exact: true })).toHaveAttribute('aria-selected', 'true')
    const route = screen.getByLabelText('Current route').textContent
    expect(route).toBe('/app/intelligence?runtimeInstanceId=root&revisionId=rev-2&view=readiness-publish')
    expect(state.refresh).not.toHaveBeenCalled()
    rendered.unmount()
    show(route)
    expect(screen.getByRole('tab', { name: 'Readiness & publish', exact: true })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('link', { name: '← Back' })).toHaveAttribute('href', '/app/runtime/rev-2')
  })
  it('hosts the bookmarked capability under publish and requests only the current scoped bounded reads', () => {
    show()
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Overview', 'Context', 'Sources', 'Review', 'Readiness & publish', 'After lock', 'Coverage', 'Intelligence Graph'])
    expect(screen.getByRole('tab', { name: 'Readiness & publish', exact: true })).toHaveAttribute('aria-selected', 'true')
    expect(state.candidate.mock.calls.at(-1)).toEqual([{ runtimeInstanceId: 'rev-2', customerId: 'customer', tenantId: 'tenant', sessionRevision: expect.any(Number) }, { skip: false }])
    const active = state.evidence.mock.calls.filter(([, options]) => !options.skip)
    expect(active).toHaveLength(1)
    expect(active[0][0]).toMatchObject({ runtimeInstanceId: 'rev-2', customerId: 'customer', tenantId: 'tenant', page: 1, pageSize: 1 })
  })
  it('keeps eight primary keyboard destinations and exposes evidence readiness inside publish', async () => {
    const user = userEvent.setup()
    show()
    const tabs = within(screen.getByRole('tablist', { name: 'Intelligence Hub views' }))
    const panel = () => within(screen.getByRole('tabpanel', { name: 'Readiness & publish' }))
    await user.click(tabs.getByRole('tab', { name: 'Review', exact: true }))
    await user.keyboard('{ArrowRight}')
    expect(tabs.getByRole('tab', { name: 'Readiness & publish', exact: true })).toHaveAttribute('aria-selected', 'true')
    await user.click(panel().getByRole('button', { name: 'Inspect evidence readiness', exact: true }))
    expect(screen.getByRole('dialog', { name: 'Detailed evidence readiness' })).toBeInTheDocument()
    expect(tabs.getByRole('tab', { name: 'Readiness & publish', exact: true })).toHaveAttribute('aria-selected', 'true')
    await user.click(within(screen.getByRole('dialog', { name: 'Detailed evidence readiness' })).getByRole('button', { name: 'Return to Readiness & publish' }))
    await user.click(tabs.getByRole('tab', { name: 'Readiness & publish', exact: true }))
    await user.keyboard('{ArrowLeft}')
    expect(tabs.getByRole('tab', { name: 'Review', exact: true })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('link', { name: '← Back' })).toHaveAttribute('href', '/app/runtime/rev-2')
    expect(state.refresh).not.toHaveBeenCalled()
  })
  it('fails closed for a conflicting selected tenant', () => {
    state.conflict = true
    show()
    expect(state.candidate.mock.calls.at(-1)[1].skip).toBe(true)
    expect(state.evidence.mock.calls.every(([, options]) => options.skip)).toBe(true)
    expect(screen.queryByRole('region', { name: 'Evidence readiness details' })).not.toBeInTheDocument()
  })
  it('ignores cached evidence and candidates without currentData', () => {
    state.evidenceCurrent = false
    state.candidateCurrent = false
    show()
    expect(screen.getByText('Evidence object total is unavailable.')).toBeInTheDocument()
    expect(screen.queryByText('1 returned candidates')).not.toBeInTheDocument()
  })
  it('refreshes exactly six active reads including source summary, inventory and recorded lock basis and keeps Source verification reads before stopping on Overview', async () => {
    const user = userEvent.setup()
    show()
    await user.click(screen.getByRole('button', { name: '↻ Refresh' }))
    expect(state.refresh).toHaveBeenCalledTimes(6)
    await user.click(screen.getByRole('button', { name: 'Inspect sources' }))
    expect(screen.getByRole('tab', { name: 'Sources', exact: true })).toHaveAttribute('aria-selected', 'true')
    expect(state.candidate.mock.calls.at(-1)[1].skip).toBe(false)
    await user.click(screen.getByRole('tab', { name: 'Overview', exact: true }))
    expect(state.candidate.mock.calls.at(-1)[1].skip).toBe(true)
    expect(state.accept).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: '← Back' })).toHaveAttribute('href', '/app/runtime/rev-2')
  })
})
