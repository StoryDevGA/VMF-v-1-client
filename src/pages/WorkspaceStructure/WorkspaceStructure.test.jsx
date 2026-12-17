import { uploadPolicyRead, stagedDocumentReferences, testSectionDocumentId } from '../../test/documentUploadFixtures.js'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ScopedStructure } from './WorkspaceStructure.jsx'
import { readUnderstandingCatalogue, readUnderstandingBasis, readRevisionContinuity, understandingLineageHref } from './understandingModel.js'
import { readGraphInspection } from '../IntelligenceHub/intelligenceGraphModel.js'
import { clearTokens, getSessionRevision } from '../../utils/tokenStorage.js'

const calls = vi.hoisted(() => ({ release: vi.fn(), transfer: vi.fn(), policy: vi.fn(), find: vi.fn(), getRun: vi.fn(), execute: vi.fn(), accept: vi.fn(), mutate: vi.fn(), upload: vi.fn(), review: vi.fn(), renderer: vi.fn(), bootstrap: vi.fn(), section: vi.fn(), availability: vi.fn() }))
vi.mock('../IntelligenceHub/PostLockAvailability.jsx', () => ({ default: props => { calls.availability(props); return <p>Availability read boundary</p> } }))
vi.mock('../../utils/documentUploads.js', async importOriginal => ({ ...await importOriginal(), releaseDocumentUploads: (...args) => calls.release(...args), uploadDocuments: (...args) => calls.transfer(...args) }))
vi.mock('../../store/api/runtimeInstanceApi.js', () => ({
  useGetDocumentUploadPolicyQuery: (...args) => calls.policy(...args),
  useLazyGetAcquisitionRunsQuery: () => [calls.find], useLazyGetAcquisitionRunQuery: () => [calls.getRun],
  useGetRuntimeRendererQuery: (...args) => calls.renderer(...args),
  useGetRuntimeStateBootstrapQuery: (...args) => calls.bootstrap(...args),
  useGetRuntimeStateSectionSummaryQuery: (...args) => calls.section(...args),
  useExecuteRuntimeActionMutation: () => [calls.execute], useAcceptRuntimeSectionMutation: () => [calls.accept], useMutateRuntimeStateMutation: () => [calls.mutate],
  useUpdateRuntimeSectionEvidenceMutation: () => [calls.upload],
  useReviewRuntimeSectionEvidenceMutation: () => [calls.review],
  useReviewRuntimeDiscoveryEvidenceMutation: () => [vi.fn()], useReviewRuntimeDiscoveryContradictionMutation: () => [vi.fn()],
}))
const confirmations = vi.hoisted(() => ({ current: null }))
vi.mock('../../components/ConfirmationDialog', async importOriginal => {
  const actual = await importOriginal()
  return { ...actual, ConfirmationDialog: props => {
    if (props.open) confirmations.current = props.onConfirm
    return <actual.ConfirmationDialog {...props} />
  } }
})
const scope = { workspaceId: 'root-1', runtimeInstanceId: 'revision-1', customerId: 'customer-1', tenantId: 'tenant-1' }
const stamp = '2026-10-10T17:40:06.266Z'
const generated = () => ({ content: 'Synthetic fixture understanding only.', generatedAt: stamp, inputHash: 'input-1', truthEligibility: { eligible: true } })
function fixture(version = 'v1', updatedAt = stamp) {
  const control = { id: 'id-1', runtimeInstanceKey: scope.runtimeInstanceId, customerId: scope.customerId, tenantId: scope.tenantId,
    packageId: 'pack-id', packageKey: 'pack-1', packageVersion: '3.2.0', stateVersion: version, updatedAt }
  const section = { sectionKey: 'customer-context', runtimePath: 'framework_state.sections.customer_context', label: 'Customer Context',
    control: 'TEXTAREA', dataType: 'STRING', allowedOperations: ['READ', 'WRITE'],
    visible: true, editable: true, generationEligibility: { canGenerate: true } }
  const renderer = { runtimeInstance: control, sectionStateSource: 'runtime_state_v2', package: { packageName: 'Fixture package', frameworkVersion: '3.2.0' },
    revision: { rootRuntimeInstanceKey: scope.workspaceId, revisionNumber: 1, lineage: [{ relationship: 'CURRENT', runtimeInstanceKey: scope.runtimeInstanceId }] },
    lock: { state: 'UNLOCKED' }, lifecycle: { stage: 'DRAFT' }, discovery: { accepted: true }, sections: [section],
    actions: ['GENERATE_SECTION', 'REGENERATE_SECTION'].map(actionKey => ({ actionKey, governedAction: actionKey, enabled: true })) }
  const native = { sectionKey: 'customer_context', stateVersion: version, sourceStateVersion: version,
    projectionReceipt: { receiptHash: '', sourceStateVersion: '' },
    sectionDetail: { generated: null, accepted: null, additionalEvidence: { documents: [] }, evidenceObjects: [], state: { status: 'DRAFT' }, review: {}, revisions: [], lineage: { sectionKey: section.sectionKey, runtimePath: section.runtimePath } } }
  return { renderer, bootstrap: { control, sections: [native] }, detail: { control, section: native } }
}
const catalogue = f => readUnderstandingCatalogue(f.renderer, f.bootstrap, scope)
const basis = f => readUnderstandingBasis(catalogue(f), f.detail, 'customer-context', true)
const mount = (f, overrides = {}, current = false) => {
  calls.renderer.mockReturnValue({ data: f.renderer, ...(current ? { currentData: f.renderer } : {}), refetch: vi.fn().mockResolvedValue({ data: f.renderer }) })
  calls.bootstrap.mockReturnValue({ data: f.bootstrap, ...(current ? { currentData: f.bootstrap } : {}), refetch: vi.fn().mockResolvedValue({ data: f.bootstrap }) })
  calls.section.mockReturnValue({ data: f.detail, refetch: vi.fn().mockResolvedValue({ data: f.detail }) })
  return render(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=understanding')} setSearch={vi.fn()} {...overrides} /></MemoryRouter>)
}
beforeEach(() => {
  calls.policy.mockReset().mockReturnValue(uploadPolicyRead)
  calls.transfer.mockReset().mockImplementation(stagedDocumentReferences)

  vi.clearAllMocks(); calls.execute.mockImplementation(() => ({ unwrap: () => Promise.resolve({}) })); calls.accept.mockImplementation(() => ({ unwrap: () => Promise.resolve({}) }))
})

describe('selected revision continuity', () => {
  it('partitions all Structure reads by session and requests a fresh mount read', () => {
    mount(fixture())
    for (const read of [calls.renderer, calls.bootstrap, calls.section]) {
      expect(read.mock.calls.at(-1)[0]).toMatchObject({ runtimeInstanceId: scope.runtimeInstanceId,
        customerId: scope.customerId, tenantId: scope.tenantId, sessionRevision: getSessionRevision() })
      expect(read.mock.calls.at(-1)[1]).toMatchObject({ refetchOnMountOrArgChange: true })
    }
  })
  const revisionFixture = () => {
    const f = fixture()
    f.renderer.revision = { ...f.renderer.revision, contractVersion: 'runtime-revision.v1', parentRuntimeId: null,
      parentRuntimeInstanceKey: '', createRevision: { existingChildRuntimeId: 'child-id', existingChildRuntimeInstanceKey: 'child-r2' },
      lineage: [{ relationship: 'CURRENT', runtimeInstanceId: 'id-1', runtimeInstanceKey: scope.runtimeInstanceId, revisionNumber: 1 },
        { relationship: 'CHILD', runtimeInstanceId: 'child-id', runtimeInstanceKey: 'child-r2', revisionNumber: 2 }] }
    f.renderer.lock = { state: 'LOCKED', locked: true }; f.renderer.publish = { state: 'PUBLISHED', published: true }
    f.renderer.readiness = { state: 'LOCKED', ready: true }
    return f
  }
  it('shows a locked predecessor and a separate successor link without inferring child readiness', () => {
    mount(revisionFixture(), {}, true)
    const region = screen.getByRole('region', { name: 'Revision continuity' })
    expect(region).toHaveTextContent('R1 · Locked revision')
    expect(region).toHaveTextContent('Locked — inspection only')
    expect(within(region).getByRole('link', { name: 'Open successor R2' })).toHaveAttribute('href', '/app/workspace-structure?runtimeInstanceId=root-1&revisionId=child-r2')
    expect(region).toHaveTextContent('that state is not inferred from this predecessor')
    expect(region).not.toHaveTextContent('Ready according')
  })
  it('does not reuse old same-scope continuity while the new session reads are pending', () => {
    const f = revisionFixture(), view = mount(f, {}, true), prior = getSessionRevision()
    act(() => clearTokens())
    expect(getSessionRevision()).not.toBe(prior)
    calls.renderer.mockReturnValue({ data: f.renderer, currentData: undefined, isFetching: true })
    calls.bootstrap.mockReturnValue({ data: f.bootstrap, currentData: undefined, isFetching: true })
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams()} setSearch={vi.fn()} /></MemoryRouter>)
    expect(screen.queryByRole('link', { name: 'Open successor R2' })).not.toBeInTheDocument()
    expect(calls.renderer.mock.calls.at(-1)[0].sessionRevision).toBe(getSessionRevision())
    calls.renderer.mockReturnValue({ currentData: f.renderer })
    calls.bootstrap.mockReturnValue({ currentData: f.bootstrap })
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams()} setSearch={vi.fn()} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Open successor R2' })).toBeInTheDocument()
  })
  it('reads the successor own draft/not-ready/unpublished state and preserves predecessor navigation', () => {
    const f = revisionFixture()
    f.renderer.revision = { ...f.renderer.revision, revisionNumber: 2, parentRuntimeId: 'parent-id', parentRuntimeInstanceKey: 'parent-r1',
      createRevision: {}, lineage: [{ relationship: 'CURRENT', runtimeInstanceId: 'id-1', runtimeInstanceKey: scope.runtimeInstanceId, revisionNumber: 2 },
        { relationship: 'PARENT', runtimeInstanceId: 'parent-id', runtimeInstanceKey: 'parent-r1', revisionNumber: 1 }] }
    f.renderer.lock = { state: 'UNLOCKED', locked: false }; f.renderer.publish = { state: 'UNPUBLISHED', published: false }
    f.renderer.readiness = { state: 'NOT_READY', ready: false }
    mount(f, {}, true)
    const region = screen.getByRole('region', { name: 'Revision continuity' })
    expect(region).toHaveTextContent('R2 · DRAFT'); expect(region).toHaveTextContent('Not ready'); expect(region).toHaveTextContent('Not published')
    expect(within(region).getByRole('link', { name: 'Inspect predecessor R1' })).toHaveAttribute('href', '/app/workspace-structure?runtimeInstanceId=root-1&revisionId=parent-r1')
  })
  it.each(['cached', 'fetching', 'failed', 'mismatched'])('does not show relationships or readiness from %s data', mode => {
    const f = revisionFixture()
    if (mode === 'mismatched') f.renderer.revision.lineage[1].runtimeInstanceKey = 'other-child'
    mount(f, {}, mode !== 'cached')
    if (mode === 'fetching' || mode === 'failed') {
      calls.renderer.mockReturnValue({ data: f.renderer, currentData: f.renderer, ...(mode === 'fetching' ? { isFetching: true } : { error: { status: 503 } }), refetch: vi.fn() })
      render(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams()} setSearch={vi.fn()} /></MemoryRouter>)
      expect(screen.getAllByRole('region', { name: 'Revision continuity' }).at(-1)).not.toHaveTextContent('R1 · Locked revision')
    } else expect(screen.getByRole('region', { name: 'Revision continuity' })).not.toHaveTextContent('R1 · Locked revision')
  })
  it('refreshes only revision reads and does not invoke a lifecycle or evidence mutation', async () => {
    mount(revisionFixture(), {}, true)
    const renderer = calls.renderer.mock.results.at(-1).value, bootstrap = calls.bootstrap.mock.results.at(-1).value
    await userEvent.click(screen.getByRole('button', { name: 'Refresh revision status' }))
    expect(renderer.refetch).toHaveBeenCalledOnce(); expect(bootstrap.refetch).toHaveBeenCalledOnce()
    for (const mutation of [calls.execute, calls.accept, calls.mutate, calls.upload, calls.review]) expect(mutation).not.toHaveBeenCalled()
  })
  it('rejects an inconsistent current revision identity', () => {
    const f = revisionFixture(); f.renderer.revision.lineage[0].runtimeInstanceId = 'other-id'
    expect(readRevisionContinuity({ renderer: f.renderer })).toBeNull()
  })
})

describe('Modern individual section evidence review', () => {
  const evidenceFixture = () => {
    const f = fixture(), section = f.renderer.sections[0]
    f.detail.section.sectionDetail.additionalEvidence.documents = [{ sectionDocumentId: 'doc1', sourceId: 'doc1', fileName: 'fixture.txt' }]
    f.detail.section.sectionDetail.evidenceObjects = [{ evidenceObjectId: 'e1', sourceId: 'doc1', extractedFact: 'Synthetic test objective only.', reviewStatus: 'PENDING', sectionKey: section.sectionKey, runtimePath: section.runtimePath }]
    return f
  }
  const review = (f = evidenceFixture(), overrides = {}) => mount(f, { search: new URLSearchParams('sectionView=review'), ...overrides })
  it('shows exact fact and source, requires confirmation and blocks after failure without retry', async () => {
    review(); expect(screen.getByText('Synthetic test objective only.')).toBeInTheDocument(); expect(screen.getByText('Source: fixture.txt')).toBeInTheDocument()
    calls.review.mockReturnValue({ unwrap: () => Promise.reject({ status: 409, data: { message: 'Changed basis' } }) })
    await userEvent.click(screen.getByRole('button', { name: 'Accept evidence', exact: true })); expect(calls.review).not.toHaveBeenCalled()
    expect(screen.getByText(/Accept this extracted fact: Synthetic test objective only/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm evidence decision' }))
    await screen.findByText(/Refresh and inspect before another command/)
    expect(calls.review).toHaveBeenCalledTimes(1)
    expect(calls.review.mock.calls[0][0]).toEqual({ runtimeInstanceId: scope.runtimeInstanceId, evidenceObjectId: 'e1', body: { sectionKey: 'customer-context', runtimePath: 'framework_state.sections.customer_context', expectedUpdatedAt: stamp, reviewStatus: 'ACCEPTED' } })
    expect(screen.getByRole('button', { name: 'Reject evidence', exact: true })).toBeDisabled()
  })
  it.each(['locked', 'unauthorized', 'foreign', 'missing-source', 'duplicate'])('blocks %s evidence commands', key => {
    const f = evidenceFixture(), row = f.detail.section.sectionDetail.evidenceObjects[0]
    if (key === 'locked') f.renderer.lock.state = 'LOCKED'
    if (key === 'foreign') row.sectionKey = 'foreign'
    if (key === 'missing-source') row.sourceId = 'missing'
    if (key === 'duplicate') f.detail.section.sectionDetail.evidenceObjects.push({ ...row })
    review(f, key === 'unauthorized' ? { canUpdate: false } : {})
    for (const button of screen.getAllByRole('button', { name: 'Accept evidence', exact: true })) expect(button).toBeDisabled()
  })
  it('rejects transport-only success and guards confirmation after session expiry', async () => {
    review(); calls.review.mockReturnValue({ unwrap: () => Promise.resolve({}) })
    await userEvent.click(screen.getByRole('button', { name: 'Reject evidence', exact: true }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm evidence decision' }))
    await screen.findByText(/current result could not be verified/)
    expect(screen.getByRole('button', { name: 'Accept evidence', exact: true })).toBeDisabled()
  })
  it('does not submit an expired-session confirmation', async () => {
    review(); await userEvent.click(screen.getByRole('button', { name: 'Accept evidence', exact: true }))
    act(() => clearTokens())
    await userEvent.click(screen.getByRole('button', { name: 'Confirm evidence decision' }))
    expect(calls.review).not.toHaveBeenCalled()
  })
  it('verifies a fresh exact decision while preserving section content', async () => {
    const f = evidenceFixture(); review(f)
    const next = structuredClone(f), time = '2026-10-11T17:00:00Z'
    Object.assign(next.renderer.runtimeInstance, { stateVersion: 'v2', updatedAt: time })
    Object.assign(next.detail.control, { stateVersion: 'v2', updatedAt: time })
    Object.assign(next.detail.section, { stateVersion: 'v2', sourceStateVersion: 'v2' })
    Object.assign(next.detail.section.sectionDetail.evidenceObjects[0], { reviewStatus: 'REJECTED', lastReviewedBy: 'actor', lastReviewedAt: time, rejectedBy: 'actor', rejectionTimestamp: time, acceptedBy: '', acceptanceTimestamp: '' })
    const receipt = { ...next.detail.section.sectionDetail.evidenceObjects[0], snippet: 'Synthetic test objective only.', sourceType: 'SECTION_UPLOADED_DOCUMENT', category: 'Section Evidence', coverageArea: 'Section Evidence', sourceFileName: '', createdAt: '' }; delete receipt.extractedFact; delete receipt.lastReviewedAt; delete receipt.lastReviewedBy
    calls.review.mockReturnValue({ unwrap: () => Promise.resolve({ data: { runtimeInstance: next.renderer.runtimeInstance, section: { ...f.renderer.sections[0], sectionEvidence: { evidenceObjects: [receipt] } } } }) })
    calls.renderer().refetch.mockResolvedValue({ data: next.renderer }); calls.bootstrap().refetch.mockResolvedValue({ data: next.bootstrap }); calls.section().refetch.mockResolvedValue({ data: next.detail })
    await userEvent.click(screen.getByRole('button', { name: 'Reject evidence', exact: true })); await userEvent.click(screen.getByRole('button', { name: 'Confirm evidence decision' }))
    await screen.findByText(/Section evidence decision verified/)
  })
})

describe('Modern section supporting files', () => {
  const file = (name = 'fixture.txt', text = 'Synthetic section evidence only') => new File([text], name, { type: 'text/plain' })
  const context = (f = fixture(), overrides = {}) => mount(f, { search: new URLSearchParams('sectionView=context'), ...overrides })
  const choose = async files => {
    const picker = screen.getByLabelText(/^Supporting files/)
    fireEvent.change(picker, { target: { files } })
    await waitFor(() => expect(picker).toBeEnabled())
  }
  it('appends distinct selections, ignores duplicate bytes and removes only staged files', async () => {
    context(); await choose([file()]); await choose([file(), file('second.txt')])
    expect(screen.getByText(/^2 of 5/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate section' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /^Remove staged supporting file 1/ }))
    expect(screen.getByText(/^1 of 5/)).toBeInTheDocument(); expect(calls.upload).not.toHaveBeenCalled()
  })
  it('retains prior valid selection when a later batch is invalid or exceeds five', async () => {
    context(); await choose([file()]); await choose([new File(['no'], 'bad.exe', { type: 'application/octet-stream' })])
    expect(screen.getByRole('alert')).toHaveTextContent('not a supported')
    await choose(Array.from({ length: 5 }, (_, i) => file(`${i}.txt`)))
    expect(screen.getByRole('alert')).toHaveTextContent('up to 5')
    expect(screen.getByText(/^1 of 5/)).toBeInTheDocument()
  })
  it.each([ { canUpdate: false }, { locked: true } ])('disables locked or unauthorized intake %j', overrides => {
    const f = fixture(); if (overrides.locked) f.renderer.lock.state = 'LOCKED'
    context(f, overrides.canUpdate === false ? { canUpdate: false } : {})
    expect(screen.getByLabelText(/^Supporting files/)).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Extract supporting files' })).toBeDisabled()
  })
  it('requires explicit confirmation and retains files after failed extraction without retry', async () => {
    context(); await choose([file()]); calls.upload.mockReturnValue({ unwrap: () => Promise.reject({ status: 409, data: { message: 'Changed basis' } }) })
    await userEvent.click(screen.getByRole('button', { name: 'Extract supporting files' }))
    expect(calls.upload).not.toHaveBeenCalled()
    expect(calls.transfer).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm extraction' }))
    await screen.findByText(/Refresh and inspect before another command/)
    expect(calls.upload).toHaveBeenCalledTimes(1)
    expect(calls.transfer).toHaveBeenCalledWith(expect.any(Array), scope, 'section', 'customer-context', expect.any(Function), expect.any(AbortSignal), undefined)
    expect(calls.upload.mock.calls[0][0]).toMatchObject({ runtimeInstanceId: scope.runtimeInstanceId, body: { sectionKey: 'customer-context', runtimePath: 'framework_state.sections.customer_context', expectedUpdatedAt: stamp, documentSources: [{ assetType: 'CUSTOMER_DOCUMENT', uploadId: expect.any(String), fileName: 'fixture.txt' }] } })
    expect(screen.getByText(/^1 of 5/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Extract supporting files' })).toBeDisabled()
  })
  it('staged files participate in dirty navigation and discard confirmation', async () => {
    const f = fixture(); const other = { ...f.renderer.sections[0], sectionKey: 'other', runtimePath: 'framework_state.sections.other', label: 'Other' }
    f.renderer.sections.push(other); f.bootstrap.sections.push({ ...f.bootstrap.sections[0], sectionKey: 'other' })
    const navigate = vi.fn(); context(f, { setSearch: navigate }); await choose([file()])
    await userEvent.click(screen.getByRole('button', { name: 'Other · Optional' }))
    expect(screen.getByText(/unsaved context and staged files/)).toBeInTheDocument(); expect(navigate).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' })); expect(screen.getByText(/^1 of 5/)).toBeInTheDocument()
  })
  it('reports success only after exact fresh native receipts and pending evidence, then clears the batch', async () => {
    const f = fixture(), selected = new File(['parameterized'], 'fixture.txt', { type: 'text/plain;charset=utf-8' }); context(f); await choose([selected])
    const after = fixture('v2', '2026-10-11T17:00:00Z')
    const doc = { sectionDocumentId: testSectionDocumentId, sourceId: testSectionDocumentId, fileName: 'fixture.txt', sizeBytes: selected.size, mimeType: 'text/plain', status: 'PROCESSED', uploadedAt: '2026-10-11T17:00:00Z', uploadedBy: 'actor1' }
    after.detail.section.sectionDetail.additionalEvidence.documents = [doc]
    after.detail.section.sectionDetail.evidenceObjects = [{ evidenceObjectId: 'e1', sourceId: testSectionDocumentId, reviewStatus: 'PENDING', sectionKey: 'customer-context', runtimePath: f.renderer.sections[0].runtimePath }]
    calls.renderer.mockReturnValue({ data: f.renderer, refetch: vi.fn().mockResolvedValue({ data: after.renderer }) })
    calls.bootstrap.mockReturnValue({ data: f.bootstrap, refetch: vi.fn().mockResolvedValue({ data: after.bootstrap }) })
    calls.section.mockReturnValue({ data: f.detail, refetch: vi.fn().mockResolvedValue({ data: after.detail }) })
    calls.upload.mockReturnValue({ unwrap: () => Promise.resolve({ data: { runtimeInstance: after.renderer.runtimeInstance, section: { sectionKey: 'customer-context', runtimePath: f.renderer.sections[0].runtimePath, sectionEvidence: { documents: [doc] } } } }) })
    await userEvent.click(screen.getByRole('button', { name: 'Extract supporting files' })); await userEvent.click(screen.getByRole('button', { name: 'Confirm extraction' }))
    await screen.findByText(/Supporting files extracted. Current section receipts/)
    expect(screen.getByText(/^0 of 5/)).toBeInTheDocument(); expect(calls.accept).not.toHaveBeenCalled(); expect(calls.execute).not.toHaveBeenCalled()
  })
  it('keeps staged files and blocks commands when transport success lacks fresh receipts', async () => {
    context(); await choose([file()]); calls.upload.mockReturnValue({ unwrap: () => Promise.resolve({}) })
    await userEvent.click(screen.getByRole('button', { name: 'Extract supporting files' })); await userEvent.click(screen.getByRole('button', { name: 'Confirm extraction' }))
    await screen.findByText(/current result could not be verified/)
    expect(screen.getByText(/^1 of 5/)).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Generate section' })).toBeDisabled()
  })
  it('recovers a lost PATCH only from the previously issued section document ID', async () => {
    const f = fixture(), selected = new File(['parameterized'], 'fixture.txt', { type: 'text/plain;charset=utf-8' }); context(f); await choose([selected])
    calls.upload.mockReturnValue({ unwrap: () => Promise.reject({ status: 502 }) })
    await userEvent.click(screen.getByRole('button', { name: 'Extract supporting files' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm extraction' }))
    await screen.findByText(/Refresh and inspect before another command/)
    const after = fixture('v2', '2026-10-11T17:00:00Z')
    const setReceipt = id => {
      after.detail.section.sectionDetail.additionalEvidence.documents = [{ sectionDocumentId: id, sourceId: id,
        fileName: file().name, sizeBytes: selected.size, mimeType: 'text/plain', status: 'PROCESSED', uploadedAt: '2026-10-11T17:00:00Z', uploadedBy: 'actor1' }]
      after.detail.section.sectionDetail.evidenceObjects = [{ evidenceObjectId: 'new-id', sourceId: id, reviewStatus: 'PENDING',
        sectionKey: 'customer-context', runtimePath: f.renderer.sections[0].runtimePath }]
    }
    const refetch = (read, data) => read.mock.results.at(-1).value.refetch.mockResolvedValue({ data })
    refetch(calls.renderer, after.renderer); refetch(calls.bootstrap, after.bootstrap); refetch(calls.section, after.detail)
    setReceipt('section_document_bbbbbbbbbbbbbbbb')
    await userEvent.click(screen.getByRole('button', { name: 'Refresh section basis' }))
    expect(await screen.findByText(/original extraction could not be verified/i)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Extract supporting files' })).toBeDisabled()
    setReceipt(testSectionDocumentId)
    await userEvent.click(screen.getByRole('button', { name: 'Refresh section basis' }))
    expect(await screen.findByText(/original extraction is verified/i)).toBeVisible()
    expect(calls.upload).toHaveBeenCalledOnce(); expect(calls.transfer).toHaveBeenCalledOnce()
    expect(calls.release).not.toHaveBeenCalled()
  })
  it('releases references after a known no-evidence refusal and preserves the original reason', async () => {
    context(); await choose([file()])
    calls.upload.mockReturnValue({ unwrap: () => Promise.reject({ status: 422, data: { error: { code: 'VALIDATION_FAILED',
      message: 'Section supporting files did not produce reviewable evidence.', details: { reason: 'RUNTIME_ACTION_NOT_AVAILABLE' } } } }) })
    await userEvent.click(screen.getByRole('button', { name: 'Extract supporting files' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm extraction' }))
    expect(await screen.findByText(/did not produce reviewable evidence/)).toBeVisible()
    expect(calls.release).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Extract supporting files' })).toBeEnabled()
  })
  it('does not silently restamp a staged batch after refreshed authority changes', async () => {
    const f = fixture(); const view = context(f); await choose([file()])
    const after = fixture('v2', '2026-10-11T17:00:00Z')
    calls.renderer.mockReturnValue({ data: after.renderer }); calls.bootstrap.mockReturnValue({ data: after.bootstrap }); calls.section.mockReturnValue({ data: after.detail })
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=context')} setSearch={vi.fn()} /></MemoryRouter>)
    expect(screen.getByText(/section basis changed. Inspect it, then remove/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Supporting files/)).toBeDisabled(); expect(screen.getByText(/^1 of 5/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Remove staged supporting file 1/ }))
    expect(screen.getByLabelText(/^Supporting files/)).not.toBeDisabled()
    await choose([file()]); expect(screen.getByRole('button', { name: 'Extract supporting files' })).not.toBeDisabled()
  })
  it('keeps distinct bytes sharing a filename, type and size as two staged inputs', async () => {
    context(); await choose([file('same.txt', 'abc'), file('same.txt', 'def')])
    expect(screen.getByText(/^2 of 5/)).toBeInTheDocument()
  })
  it('blocks extraction while additional context is unsaved', async () => {
    context(); await choose([file()]); fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Unsaved synthetic context' } })
    expect(screen.getByRole('button', { name: 'Extract supporting files' })).toBeDisabled()
    expect(screen.getByText(/Save or discard unsaved section context before extracting files/)).toBeInTheDocument()
  })
  it('ignores file preparation completing after unmount and protects navigation while preparing', async () => {
    let reader
    const spy = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementation(function () { reader = this })
    try {
      const draftState = vi.fn(), view = context(fixture(), { onDraftState: draftState })
      fireEvent.change(screen.getByLabelText(/^Supporting files/), { target: { files: [file()] } })
      expect(screen.getByLabelText(/^Supporting files/)).toBeDisabled()
      expect(draftState.mock.calls.at(-1)[0].busy).toBe(true)
      view.unmount(); const count = draftState.mock.calls.length
      Object.defineProperty(reader, 'result', { value: new Uint8Array([1]).buffer })
      await act(async () => { reader.onload() })
      expect(draftState).toHaveBeenCalledTimes(count); expect(calls.upload).not.toHaveBeenCalled()
    } finally { spy.mockRestore() }
  })
})

describe('Modern saved Context', () => {
  const context = f => mount(f, { search: new URLSearchParams('sectionView=context') })
  it('uses the declared object summary envelope and preserves other stored fields', async () => {
    const f = fixture(); Object.assign(f.renderer.sections[0], { control: 'JSON', dataType: 'OBJECT' })
    f.detail.section.sectionDetail.input = { summary: 'Stored summary', evidence: { retained: ['reference-1'] } }
    context(f); expect(screen.getByRole('textbox')).toHaveValue('Stored summary')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Updated summary  ' } })
    const after = fixture('v2', '2026-10-11T16:00:00Z'); Object.assign(after.renderer.sections[0], { control: 'JSON', dataType: 'OBJECT' })
    after.detail.section.sectionDetail.input = { evidence: { retained: ['reference-1'] }, summary: 'Updated summary' }
    after.detail.section.sectionDetail.lineage.sectionKey = 'customer_context'
    calls.renderer.mockReturnValue({ data: f.renderer, refetch: vi.fn().mockResolvedValue({ data: after.renderer }) })
    calls.bootstrap.mockReturnValue({ data: f.bootstrap, refetch: vi.fn().mockResolvedValue({ data: after.bootstrap }) })
    calls.section.mockReturnValue({ data: f.detail, refetch: vi.fn().mockResolvedValue({ data: after.detail }) })
    calls.mutate.mockReturnValue({ unwrap: () => Promise.resolve({}) })
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm context save' }))
    expect(calls.mutate.mock.calls[0][0].body.value).toEqual({ summary: 'Updated summary', evidence: { retained: ['reference-1'] } })
    await screen.findByText(/Section context saved. Current saved input/)
  })
  it('blocks blank and semantic no-op object saves and unknown input contracts', async () => {
    const f = fixture(); Object.assign(f.renderer.sections[0], { control: 'JSON', dataType: 'OBJECT' })
    const view = context(f)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    f.detail.section.sectionDetail.input = { summary: 'Same input' }
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=context')} setSearch={vi.fn()} /></MemoryRouter>)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Same input ' } })
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    f.detail.section.sectionDetail.input = { other: 'Do not flatten this object' }
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=context')} setSearch={vi.fn()} /></MemoryRouter>)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(calls.mutate).not.toHaveBeenCalled()
  })
  it('does not save unchanged or structured inputs, or permit locked context edits', async () => {
    const f = fixture(); const view = context(f)
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    f.renderer.lock.state = 'LOCKED'
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=context')} setSearch={vi.fn()} /></MemoryRouter>)
    expect(screen.getByRole('textbox')).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    f.detail.section.sectionDetail.input = { preserved: 'structured' }
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=context')} setSearch={vi.fn()} /></MemoryRouter>)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(calls.mutate).not.toHaveBeenCalled()
  })
  it('retains drafts across views and prompts before section switching', async () => {
    const f = fixture(), setSearch = vi.fn()
    const other = { ...f.renderer.sections[0], sectionKey: 'strategic-objectives', runtimePath: 'framework_state.sections.strategic_objectives', label: 'Strategic Objectives' }
    f.renderer.sections.push(other); f.bootstrap.sections.push({ ...f.bootstrap.sections[0], sectionKey: 'strategic_objectives' })
    mount(f, { search: new URLSearchParams('section=customer-context&sectionView=context'), setSearch })
    await userEvent.type(screen.getByRole('textbox'), 'Synthetic draft')
    expect(screen.getByRole('button', { name: 'Generate section', exact: true })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Strategic Objectives · Optional' }))
    expect(setSearch).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByRole('textbox')).toHaveValue('Synthetic draft')
    await userEvent.click(screen.getByRole('button', { name: 'Strategic Objectives · Optional' }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard and continue' }))
    expect(setSearch.mock.calls[0][0].get('section')).toBe('strategic-objectives')
    expect(calls.mutate).not.toHaveBeenCalled()
  })
  it.each([
    ['lifecycle', 'stage', 'IN_REVIEW'],
    ['readiness', 'state', 'IN_REVIEW'],
    ['readiness', 'submittedForReview', true],
    ['lifecycle', 'executionStatus', 'WAITING_APPROVAL'],
    ['runtimeInstance', 'executionStatus', 'WAITING_APPROVAL'],
  ])('protects submitted context when %s.%s signals review', (group, key, value) => {
    const f = fixture()
    f.renderer[group] = { ...f.renderer[group], [key]: value }
    context(f)
    expect(screen.getByRole('textbox')).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
    expect(screen.getByText(/This version is in review/)).toBeInTheDocument()
    expect(calls.mutate).not.toHaveBeenCalled()
  })

  it('retires an open save confirmation on review without submitting or losing local text', async () => {
    const f = fixture()
    const view = context(f)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Local only' } })
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByRole('button', { name: 'Confirm context save' })).toBeEnabled()
    for (const stage of ['IN_REVIEW', 'DRAFT']) {
      f.renderer.lifecycle.stage = stage
      view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=context')} setSearch={vi.fn()} /></MemoryRouter>)
      expect(screen.queryByRole('button', { name: 'Confirm context save' })).toBeNull()
      expect(screen.getByRole('textbox')).toHaveValue('Local only')
      expect(screen.getByRole('textbox').readOnly).toBe(stage === 'IN_REVIEW')
    }
    expect(calls.mutate).not.toHaveBeenCalled()
  })

  it('does not revive confirmation when review begins during a section refresh', async () => {
    const f = fixture()
    const view = context(f)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Local only' } })
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByRole('button', { name: 'Confirm context save' })).toBeEnabled()
    for (const isFetching of [true, false]) {
      f.renderer.lifecycle.stage = isFetching ? 'IN_REVIEW' : 'DRAFT'
      calls.section.mockReturnValue({ data: f.detail, isFetching })
      view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=context')} setSearch={vi.fn()} /></MemoryRouter>)
      expect(screen.queryByRole('button', { name: 'Confirm context save' })).toBeNull()
    }
    expect(screen.getByRole('textbox')).toHaveValue('Local only')
    expect(screen.getByRole('textbox').readOnly).toBe(false)
    expect(calls.mutate).not.toHaveBeenCalled()
  })

  it('sends only exact WRITE fields and verifies persisted input with native lineage', async () => {
    const f = fixture(); context(f)
    await userEvent.type(screen.getByRole('textbox'), 'Synthetic saved context')
    const after = fixture('v2', '2026-10-11T15:00:00Z')
    after.detail.section.sectionDetail.input = 'Synthetic saved context'
    after.detail.section.sectionDetail.lineage.sectionKey = 'customer_context'
    calls.renderer.mockReturnValue({ data: f.renderer, refetch: vi.fn().mockResolvedValue({ data: after.renderer }) })
    calls.bootstrap.mockReturnValue({ data: f.bootstrap, refetch: vi.fn().mockResolvedValue({ data: after.bootstrap }) })
    calls.section.mockReturnValue({ data: f.detail, refetch: vi.fn().mockResolvedValue({ data: after.detail }) })
    calls.mutate.mockReturnValue({ unwrap: () => Promise.resolve({}) })
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(calls.mutate).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm context save' }))
    expect(calls.mutate).toHaveBeenCalledWith({ runtimeInstanceId: scope.runtimeInstanceId, body: {
      runtimePath: 'framework_state.sections.customer_context', operation: 'WRITE', value: 'Synthetic saved context', expectedUpdatedAt: stamp,
    } })
    await screen.findByText(/Section context saved. Current saved input/)
    expect(calls.mutate).toHaveBeenCalledTimes(1)
    expect(calls.execute).not.toHaveBeenCalled(); expect(calls.accept).not.toHaveBeenCalled()
  })
  it('preserves unsaved text after a rejected save and prevents automatic retry', async () => {
    context(fixture()); await userEvent.type(screen.getByRole('textbox'), 'Retain this draft')
    calls.mutate.mockReturnValue({ unwrap: () => Promise.reject({ status: 409, data: { message: 'Stale context.' } }) })
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm context save' }))
    await screen.findByText(/Refresh and inspect before another command/)
    expect(screen.getByRole('textbox')).toHaveValue('Retain this draft')
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(calls.mutate).toHaveBeenCalledTimes(1)
  })
  it('blocks a drifted saved-input basis without erasing the draft', async () => {
    const f = fixture(); const view = context(f)
    await userEvent.type(screen.getByRole('textbox'), 'Retain original draft')
    f.detail.section.sectionDetail.input = 'Another saved input'
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=context')} setSearch={vi.fn()} /></MemoryRouter>)
    expect(screen.getByRole('textbox')).toHaveValue('Retain original draft')
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(calls.mutate).not.toHaveBeenCalled()
  })
  it('does not label an old pristine draft saved after external input changes', async () => {
    const f = fixture(); f.detail.section.sectionDetail.input = 'Original input'
    const view = context(f)
    await userEvent.type(screen.getByRole('textbox'), ' appended')
    f.detail.section.sectionDetail.input = 'External input'
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('sectionView=context')} setSearch={vi.fn()} /></MemoryRouter>)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Original input' } })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Generate section', exact: true })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(screen.getByRole('textbox')).toHaveValue('External input')
  })
  it('keeps conflict navigation protection during fetching and read errors', async () => {
    const f = fixture(); f.detail.section.sectionDetail.input = 'Original input'
    const onDraftState = vi.fn(), props = { scope, session: getSessionRevision(), canUpdate: true, search: new URLSearchParams('sectionView=context'), setSearch: vi.fn(), onDraftState }
    const view = mount(f, props)
    await userEvent.type(screen.getByRole('textbox'), ' appended')
    f.detail.section.sectionDetail.input = 'External input'
    view.rerender(<MemoryRouter><ScopedStructure {...props} /></MemoryRouter>)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Original input' } })
    for (const unavailable of [{ isFetching: true }, { error: { status: 500 } }]) {
      calls.section.mockReturnValue({ data: f.detail, ...unavailable })
      view.rerender(<MemoryRouter><ScopedStructure {...props} /></MemoryRouter>)
      expect(onDraftState.mock.calls.at(-1)[0].dirty).toBe(true)
      expect(screen.getByRole('button', { name: 'Generate section', exact: true })).toBeDisabled()
    }
  })
})
describe('Exact modern Understanding bindings', () => {
  it('renders stored interpretation sections and the actual generation validation and provider receipt', () => {
    const f = fixture(); f.detail.section.sectionDetail.generated = { ...generated(),
      sections: [{ heading: 'Commercial Interpretation', body: 'Stored commercial meaning.', bullets: ['Restricted: synthetic pilot only.'] }],
      sectionIntelligence: { contradictionSignals: [{ signal: 'Stored service-scope conflict.' }] },
      generator: { providerMetadata: { responseId: 'response-exact' } },
      validationResults: [{ status: 'PASS', resultHash: 'validation-exact' }],
      supportingEvidenceRefs: ['evidence-exact'], evidenceProjection: { gaps: ['NO_STRATEGIC_TENSION_EVIDENCE'] } }
    mount(f)
    expect(screen.getByRole('heading', { name: 'Commercial Interpretation' })).toBeInTheDocument()
    const proposal = within(screen.getByRole('tabpanel', { name: 'Understanding' }))
    expect(proposal.getByText('Stored commercial meaning.')).toBeInTheDocument()
    expect(proposal.getByText('Restricted: synthetic pilot only.')).toBeInTheDocument()
    const inspection = screen.getByText('Inspect generation evidence and validation basis').closest('details')
    expect(inspection).toHaveTextContent('Stored service-scope conflict.')
    expect(inspection).toHaveTextContent('response-exact')
    expect(inspection).toHaveTextContent('validation-exact')
    expect(inspection).toHaveTextContent('evidence-exact')
    expect(inspection).toHaveTextContent('NO_STRATEGIC_TENSION_EVIDENCE')
    expect(screen.getByText('No accepted Understanding is recorded for this section.')).toBeInTheDocument()
  })
  it('reads the native declared-path key and preserves package identity for generation', async () => {
    const f = fixture(); mount(f)
    expect(calls.section).toHaveBeenCalledWith({ runtimeInstanceId: scope.runtimeInstanceId, customerId: scope.customerId, tenantId: scope.tenantId,
      sessionRevision: getSessionRevision(), sectionKey: 'customer_context' }, { skip: false, refetchOnMountOrArgChange: true })
    await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true }))
    expect(calls.execute).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm generation' }))
    expect(calls.execute).toHaveBeenCalledTimes(1)
    expect(calls.execute).toHaveBeenCalledWith({ runtimeInstanceId: scope.runtimeInstanceId, customerId: scope.customerId, tenantId: scope.tenantId,
      actionKey: 'GENERATE_SECTION', body: { expectedUpdatedAt: stamp, runtimePath: 'framework_state.sections.customer_context', sectionKey: 'customer-context' } })
    await screen.findByText(/command was submitted, but its current result could not be verified/)
    expect(screen.getByRole('button', { name: 'Generate section', exact: true })).toBeDisabled()
  })
  it('cancels confirmation without a command', async () => {
    mount(fixture()); await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(calls.execute).not.toHaveBeenCalled()
  })
  it('does not claim generated success from HTTP success without fresh content', async () => {
    mount(fixture()); await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm generation' }))
    await screen.findByText(/current result could not be verified/)
    expect(screen.queryByText(/^Understanding generated\./)).not.toBeInTheDocument()
  })
  it('confirms a separate exact generated version and verifies acceptance on new current reads', async () => {
    const f = fixture(); f.detail.section.sectionDetail.generated = generated(); mount(f)
    const after = fixture('v2', '2026-10-10T18:01:00Z'), detail = after.detail.section.sectionDetail
    detail.generated = generated(); detail.accepted = { ...generated(), sourceGeneratedAt: stamp, acceptedAt: after.renderer.runtimeInstance.updatedAt, acceptedBy: 'actor-1', truthHash: 'truth-1' }; detail.state.status = 'ACCEPTED'
    calls.renderer.mockReturnValue({ data: f.renderer, refetch: vi.fn().mockResolvedValue({ data: after.renderer }) })
    calls.bootstrap.mockReturnValue({ data: f.bootstrap, refetch: vi.fn().mockResolvedValue({ data: after.bootstrap }) })
    calls.section.mockReturnValue({ data: f.detail, refetch: vi.fn().mockResolvedValue({ data: after.detail }) })
    await userEvent.click(screen.getByRole('button', { name: 'Accept Understanding', exact: true }))
    expect(calls.accept).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm acceptance' }))
    expect(calls.accept).toHaveBeenCalledWith({ runtimeInstanceId: scope.runtimeInstanceId, body: { expectedUpdatedAt: stamp, runtimePath: 'framework_state.sections.customer_context', sectionKey: 'customer-context' } })
    await screen.findByText(/Understanding accepted. Current content and decision record verified/)
    expect(calls.execute).not.toHaveBeenCalled()
  })
  it('blocks duplicate submission and section changes during a pending command', async () => {
    let resolve; calls.execute.mockReturnValue({ unwrap: () => new Promise(done => { resolve = done }) })
    const setSearch = vi.fn(); mount(fixture(), { setSearch })
    await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true }))
    const confirmButton = screen.getByRole('button', { name: 'Confirm generation' })
    fireEvent.click(confirmButton); fireEvent.click(confirmButton)
    expect(calls.execute).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Customer Context · Optional' })).toBeDisabled()
    expect(setSearch).not.toHaveBeenCalled(); await act(async () => resolve({}))
  })
  it('invalidates confirmation when current basis or authority changes', async () => {
    const f = fixture(); const view = mount(f)
    await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true }))
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate={false} search={new URLSearchParams('sectionView=understanding')} setSearch={vi.fn()} /></MemoryRouter>)
    expect(screen.queryByRole('button', { name: 'Confirm generation' })).not.toBeInTheDocument(); expect(calls.execute).not.toHaveBeenCalled()
  })
  it('fails closed on provider rejection and requires explicit refresh instead of automatic retry', async () => {
    calls.execute.mockReturnValue({ unwrap: () => Promise.reject({ status: 409, data: { error: { code: 'PROVIDER_BLOCKED', message: 'Provider safety blocked generation.' } } }) })
    mount(fixture()); await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true })); await userEvent.click(screen.getByRole('button', { name: 'Confirm generation' }))
    await screen.findByText(/Provider safety blocked generation/)
    expect(calls.execute).toHaveBeenCalledTimes(1); expect(screen.getByRole('button', { name: 'Generate section', exact: true })).toBeDisabled()
  })
  it('displays the exact missing support asset correction without retrying or claiming generation', async () => {
    const message = 'Package "package-vmf" v3.1.5, skill "skill-context" has no active, runtime-accessible match for support asset ID "asset-missing" (0 matches; 0 eligible assets for this skill). Verify or install the matching active, runtime-accessible asset for this exact package and skill, then validate the package before retrying.'
    calls.execute.mockReturnValue({ unwrap: () => Promise.reject({ status: 409, data: { error: { code: 'CONFLICT', message,
      details: { reason: 'DEPENDENCY_LOCK_EVIDENCE_MISMATCH', contractIssue: 'RUNTIME_SUPPORT_ASSETS_MISSING', packageKey: 'package-vmf', packageVersion: '3.1.5', skillKey: 'skill-context', assetId: 'asset-missing', matchCount: 0, assetResolution: 'MISSING', eligibleStoredAssetCount: 0, eligibleDeclaredIdentityCount: 1 } } } }) })
    mount(fixture())
    await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true }))
    expect(calls.execute).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm generation' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(`${message} Refresh and inspect before another command.`)
    const generate = screen.getByRole('button', { name: 'Generate section', exact: true })
    expect(generate).toBeDisabled()
    await userEvent.click(generate)
    expect(calls.execute).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/^Understanding generated\./)).not.toBeInTheDocument()
    expect(screen.getByText('No generated Understanding is recorded for this section.')).toBeInTheDocument()
  })
  it('suppresses late callbacks and reads after unmount', async () => {
    let resolve; calls.execute.mockReturnValue({ unwrap: () => new Promise(done => { resolve = done }) })
    const view = mount(fixture()); await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true })); await userEvent.click(screen.getByRole('button', { name: 'Confirm generation' }))
    const read = calls.renderer.mock.results[0].value.refetch; view.unmount(); await act(async () => resolve({})); expect(read).not.toHaveBeenCalled()
  })
  it('suppresses late callbacks after session change', async () => {
    let resolve; calls.execute.mockReturnValue({ unwrap: () => new Promise(done => { resolve = done }) })
    mount(fixture()); await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true })); await userEvent.click(screen.getByRole('button', { name: 'Confirm generation' }))
    const read = calls.renderer.mock.results[0].value.refetch; act(() => clearTokens()); await act(async () => resolve({})); expect(read).not.toHaveBeenCalled()
  })
  it.each(['locked', 'denied', 'stale-read', 'foreign', 'ambiguous', 'path', 'native-key', 'wrong-lineage', 'receipt-conflict', 'disabled-action', 'duplicate-action', 'unaccepted-pack'])('blocks %s safely', async kind => {
    const f = fixture()
    if (kind === 'locked') f.renderer.lock.state = 'LOCKED'
    if (kind === 'stale-read') f.detail.section.sourceStateVersion = 'old'
    if (kind === 'foreign') f.detail.control = { ...f.detail.control, tenantId: 'other' }
    if (kind === 'ambiguous') f.bootstrap.sections.push(f.bootstrap.sections[0])
    if (kind === 'path') f.renderer.sections[0].runtimePath = 'framework_state.other.customer_context'
    if (kind === 'native-key') f.detail.section.sectionKey = 'customer-context'
    if (kind === 'wrong-lineage') f.detail.section.sectionDetail.lineage.runtimePath = 'framework_state.sections.other'
    if (kind === 'receipt-conflict') f.detail.section.projectionReceipt.sourceStateVersion = 'old'
    if (kind === 'disabled-action') f.renderer.actions[0].enabled = false
    if (kind === 'duplicate-action') f.renderer.actions.push(f.renderer.actions[0])
    if (kind === 'unaccepted-pack') f.renderer.discovery.accepted = false
    mount(f, { canUpdate: kind !== 'denied' })
    const action = screen.queryByRole('button', { name: 'Generate section', exact: true })
    if (action) expect(action).toBeDisabled()
    expect(calls.execute).not.toHaveBeenCalled(); expect(calls.accept).not.toHaveBeenCalled()
  })
  it.each(['unknown', 'ineligible', 'stale', 'dependency-invalidated', 'already-accepted', 'wrong-version'])('does not accept %s content', kind => {
    const f = fixture(), detail = f.detail.section.sectionDetail; detail.generated = generated()
    if (kind === 'unknown') delete detail.generated.truthEligibility
    if (kind === 'ineligible') detail.generated.truthEligibility.eligible = false
    if (kind === 'stale') detail.state.needsRegeneration = true
    if (kind === 'dependency-invalidated') detail.dependencies = { state: 'DEPENDENCY_CONTEXT_INVALIDATED' }
    if (kind === 'wrong-version') delete detail.generated.inputHash
    if (kind === 'already-accepted') { detail.accepted = { ...generated(), sourceGeneratedAt: stamp, acceptedAt: stamp, acceptedBy: 'actor-1', truthHash: 'truth-1' }; detail.state.status = 'ACCEPTED' }
    mount(f); expect(screen.getByRole('button', { name: kind === 'already-accepted' ? 'Understanding accepted' : 'Accept Understanding', exact: true })).toBeDisabled()
    expect(calls.accept).not.toHaveBeenCalled()
  })
  it('disables absent previous comparison and preserves exact modern lineage scope', () => {
    mount(fixture()); expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled()
    expect(screen.queryByRole('link', { name: 'Inspect Understanding lineage →' })).not.toBeInTheDocument()
    expect(screen.getByText('Current accepted Understanding lineage is unavailable for this section.')).toBeInTheDocument()
  })
  it.each(['editable', 'locked', 'read-only'])('opens the exact current accepted truth for an %s revision', kind => {
    const f = fixture(), detail = f.detail.section.sectionDetail
    detail.generated = generated()
    detail.accepted = { ...generated(), sourceGeneratedAt: stamp, acceptedAt: stamp, acceptedBy: 'actor-1', truthHash: `sha256:${'a'.repeat(64)}` }
    detail.state.status = 'ACCEPTED'
    if (kind === 'locked') { f.renderer.lock = { state: 'LOCKED' }; f.renderer.lifecycle.stage = 'COMPLETE'; f.renderer.sections[0].editable = false }
    mount(f, { canUpdate: kind === 'editable' })
    const href = screen.getByRole('link', { name: 'Inspect Understanding lineage →' }).getAttribute('href')
    const url = new URL(href, 'http://local'), contextKey = 'root-1:revision-1:customer-1:tenant-1'
    expect(url.pathname).toBe('/app/intelligence')
    expect(url.searchParams.get('runtimeInstanceId')).toBe(scope.workspaceId)
    expect(url.searchParams.get('revisionId')).toBe(scope.runtimeInstanceId)
    expect(readGraphInspection(url.searchParams, contextKey)).toEqual({
      mode: 'Lineage', objectView: 'object', selectedKey: `section-truth:revision-1:customer-context:sha256-${'a'.repeat(64)}`,
      search: '', afterEdgeKey: '', invalid: false,
    })
    expect(url.searchParams.has('graphEvidenceObjectId')).toBe(false)
    expect(url.searchParams.has('graphAfterEdgeKey')).toBe(false)
    expect(calls.execute).not.toHaveBeenCalled(); expect(calls.accept).not.toHaveBeenCalled(); expect(calls.mutate).not.toHaveBeenCalled()
  })
  it.each(['stale', 'invalid-hash', 'array-hash', 'noncanonical-section', 'noncanonical-runtime', 'long-key', 'foreign-root', 'foreign-revision', 'foreign-customer', 'foreign-tenant'])('withholds exact lineage for %s', kind => {
    const f = fixture(), detail = f.detail.section.sectionDetail
    detail.generated = generated()
    detail.accepted = { ...generated(), sourceGeneratedAt: stamp, acceptedAt: stamp, acceptedBy: 'actor-1', truthHash: `sha256:${'a'.repeat(64)}` }
    detail.state.status = 'ACCEPTED'
    if (kind === 'stale') detail.state.needsRegeneration = true
    if (kind === 'invalid-hash') detail.accepted.truthHash = 'historical-truth'
    const current = basis(f), selectedScope = { ...scope }
    if (kind === 'array-hash') current.accepted.truthHash = [`sha256:${'a'.repeat(64)}`]
    if (kind === 'noncanonical-section') current.section.sectionKey = 'Customer_Context'
    if (kind === 'noncanonical-runtime') current.renderer.runtimeInstance.runtimeInstanceKey = 'Revision_1'
    if (kind === 'long-key') current.section.sectionKey = 'a'.repeat(240)
    if (kind === 'foreign-root') selectedScope.workspaceId = 'other'
    if (kind === 'foreign-revision') selectedScope.runtimeInstanceId = 'other'
    if (kind === 'foreign-customer') selectedScope.customerId = 'other'
    if (kind === 'foreign-tenant') selectedScope.tenantId = 'other'
    expect(understandingLineageHref(current, selectedScope)).toBe('')
    expect(understandingLineageHref(null, scope)).toBe('')
  })
  it('rejects unknown or contradictory lock metadata and package identity mismatch', () => {
    for (const lock of [{ state: 'UNKNOWN' }, { state: 'UNLOCKED', locked: true }, { state: 'UNLOCKED', locked: null }]) {
      const f = fixture(); f.renderer.lock = lock; expect(basis(f).editable).toBe(false)
    }
    const f = fixture(); f.bootstrap.control = { ...f.bootstrap.control, packageVersion: 'other' }; expect(catalogue(f)).toBeNull()
  })
})

describe('Section command currentness', () => {
  it.each(['permission', 'basis', 'fetching', 'cancel'])('rejects retained confirmation after %s departure', async departure => {
    const view = mount(fixture())
    await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true }))
    const confirm = confirmations.current
    if (departure === 'cancel') await userEvent.click(screen.getByRole('button', { name: 'Cancel', exact: true }))
    else {
      if (departure === 'basis') {
        const changed = fixture('v2', '2026-10-10T17:41:00.000Z')
        calls.renderer.mockReturnValue({ data: changed.renderer })
        calls.bootstrap.mockReturnValue({ data: changed.bootstrap })
        calls.section.mockReturnValue({ data: changed.detail })
      }
      if (departure === 'fetching') calls.section.mockReturnValue({ data: fixture().detail, isFetching: true })
      view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate={departure !== 'permission'} search={new URLSearchParams('sectionView=understanding')} setSearch={vi.fn()} /></MemoryRouter>)
    }
    expect(screen.queryByRole('button', { name: 'Confirm generation' })).not.toBeInTheDocument()
    await act(async () => confirm())
    expect(calls.execute).not.toHaveBeenCalled()
    expect(calls.accept).not.toHaveBeenCalled()
    expect(calls.mutate).not.toHaveBeenCalled()
    expect(calls.upload).not.toHaveBeenCalled()
    expect(calls.review).not.toHaveBeenCalled()
  })
})
it('does not let the catalogue data fallback authorize post-lock availability', () => {
  const f = fixture()
  f.renderer.lock.state = 'LOCKED'
  mount(f)
  const props = calls.availability.mock.calls.at(-1)[0]
  expect(props.canRead).toBe(false)
  expect(props.renderer).toBeUndefined()
  expect(calls.execute).not.toHaveBeenCalled()
})

it('uses only the matching current renderer and bootstrap for locked availability', () => {
  const f = fixture()
  f.renderer.lock.state = 'LOCKED'
  mount(f, {}, true)
  const props = calls.availability.mock.calls.at(-1)[0]
  expect(props.canRead).toBe(true)
  expect(props.renderer).toBe(f.renderer)
  expect(props.scope).toEqual(scope)
  expect(props.route).toBe('sectionView=understanding')
  expect(calls.execute).not.toHaveBeenCalled()
  expect(calls.mutate).not.toHaveBeenCalled()
  expect(calls.upload).not.toHaveBeenCalled()
})

describe('Default section intent during command refresh', () => {
  it.each(['saved', 'rejected'])('settles a %s default-section command across temporarily mismatched catalogue reads', async outcome => {
    let resolve, reject
    calls.execute.mockReturnValue({ unwrap: () => new Promise((done, fail) => { resolve = done; reject = fail }) })
    const initial = fixture(), after = fixture('v2', '2026-10-10T18:01:00.000Z')
    if (outcome === 'saved') {
      after.detail.section.sectionDetail.generated = { ...generated(), generatedAt: after.renderer.runtimeInstance.updatedAt }
      after.detail.section.sectionDetail.state.status = 'GENERATED'
    }
    const onDraftState = vi.fn(), setSearch = vi.fn()
    const props = { scope, session: getSessionRevision(), canUpdate: true, search: new URLSearchParams(), setSearch, onDraftState }
    const view = mount(initial, props, true)
    const rendererRefresh = calls.renderer.mock.results.at(-1).value.refetch
    const bootstrapRefresh = calls.bootstrap.mock.results.at(-1).value.refetch
    const sectionRefresh = calls.section.mock.results.at(-1).value.refetch
    rendererRefresh.mockResolvedValue({ data: after.renderer })
    bootstrapRefresh.mockResolvedValue({ data: after.bootstrap })
    sectionRefresh.mockResolvedValue({ data: after.detail })
    await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm generation' }))
    calls.renderer.mockReturnValue({ data: after.renderer, currentData: after.renderer, refetch: rendererRefresh })
    view.rerender(<MemoryRouter><ScopedStructure {...props} /></MemoryRouter>)
    expect(screen.getByText(/selected workspace, package or section could not be verified/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate section', exact: true })).not.toBeInTheDocument()
    await act(async () => {
      if (outcome === 'saved') resolve({})
      else reject({ status: 409, data: { error: { code: 'CONFLICT', message: 'Unit current-basis rejection.' } } })
    })
    expect(onDraftState.mock.calls.at(-1)[0].busy).toBe(false)
    calls.bootstrap.mockReturnValue({ data: after.bootstrap, currentData: after.bootstrap, refetch: bootstrapRefresh })
    calls.section.mockReturnValue({ data: after.detail, currentData: after.detail, refetch: sectionRefresh })
    view.rerender(<MemoryRouter><ScopedStructure {...props} /></MemoryRouter>)
    if (outcome === 'saved') {
      expect(screen.getByText(/^Understanding generated\. Current reads verified/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Regenerate section', exact: true })).toBeEnabled()
      expect(rendererRefresh).toHaveBeenCalledOnce(); expect(bootstrapRefresh).toHaveBeenCalledOnce(); expect(sectionRefresh).toHaveBeenCalledOnce()
    } else {
      expect(screen.getByRole('alert')).toHaveTextContent('Unit current-basis rejection. Refresh and inspect before another command.')
      expect(screen.getByRole('button', { name: 'Generate section', exact: true })).toBeDisabled()
      expect(rendererRefresh).not.toHaveBeenCalled(); expect(bootstrapRefresh).not.toHaveBeenCalled(); expect(sectionRefresh).not.toHaveBeenCalled()
    }
    await userEvent.click(screen.getByRole('tab', { name: 'Understanding', exact: true }))
    expect(setSearch).toHaveBeenCalledOnce()
    expect(setSearch.mock.calls[0][0].get('section')).toBe('customer-context')
    expect(setSearch.mock.calls[0][0].get('sectionView')).toBe('understanding')
    expect(calls.execute).toHaveBeenCalledTimes(1)
    expect(calls.accept).not.toHaveBeenCalled()
  })
  it('lets an explicit section query override the remembered default', () => {
    const f = fixture(), second = { ...f.renderer.sections[0], sectionKey: 'second-section', runtimePath: 'framework_state.sections.second_section', label: 'Second section' }
    const native = structuredClone(f.bootstrap.sections[0])
    native.sectionKey = 'second_section'
    native.sectionDetail.lineage = { sectionKey: second.sectionKey, runtimePath: second.runtimePath }
    f.renderer.sections.push(second); f.bootstrap.sections.push(native)
    const view = mount(f, {}, true)
    calls.section.mockReturnValue({ data: { control: f.detail.control, section: native }, refetch: vi.fn() })
    view.rerender(<MemoryRouter><ScopedStructure scope={scope} session={getSessionRevision()} canUpdate search={new URLSearchParams('section=second-section&sectionView=understanding')} setSearch={vi.fn()} /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Second section' })).toBeInTheDocument()
    expect(calls.section.mock.calls.at(-1)[0].sectionKey).toBe('second_section')
    expect(calls.execute).not.toHaveBeenCalled()
  })
  it('does not finish an old default-section command in a replacement customer scope', async () => {
    let resolve
    calls.execute.mockReturnValue({ unwrap: () => new Promise(done => { resolve = done }) })
    const view = mount(fixture(), {}, true)
    await userEvent.click(screen.getByRole('button', { name: 'Generate section', exact: true }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm generation' }))
    const nextScope = { ...scope, customerId: 'customer-2', tenantId: 'tenant-2', workspaceId: 'root-2', runtimeInstanceId: 'revision-2' }
    const next = fixture()
    Object.assign(next.renderer.runtimeInstance, { id: 'id-2', customerId: nextScope.customerId, tenantId: nextScope.tenantId, runtimeInstanceKey: nextScope.runtimeInstanceId })
    next.renderer.revision.rootRuntimeInstanceKey = nextScope.workspaceId
    next.renderer.revision.lineage[0].runtimeInstanceKey = nextScope.runtimeInstanceId
    const rendererRefresh = vi.fn(), bootstrapRefresh = vi.fn(), sectionRefresh = vi.fn()
    calls.renderer.mockReturnValue({ data: next.renderer, currentData: next.renderer, refetch: rendererRefresh })
    calls.bootstrap.mockReturnValue({ data: next.bootstrap, currentData: next.bootstrap, refetch: bootstrapRefresh })
    calls.section.mockReturnValue({ data: next.detail, currentData: next.detail, refetch: sectionRefresh })
    const session = getSessionRevision()
    view.rerender(<MemoryRouter><ScopedStructure key={JSON.stringify([nextScope, session])} scope={nextScope} session={session} canUpdate search={new URLSearchParams()} setSearch={vi.fn()} /></MemoryRouter>)
    await act(async () => resolve({}))
    expect(calls.renderer.mock.calls.at(-1)[0].customerId).toBe(nextScope.customerId)
    expect(screen.getByRole('button', { name: 'Generate section', exact: true })).toBeEnabled()
    expect(screen.queryByText('Submitting the selected section command…')).not.toBeInTheDocument()
    expect(rendererRefresh).not.toHaveBeenCalled(); expect(bootstrapRefresh).not.toHaveBeenCalled(); expect(sectionRefresh).not.toHaveBeenCalled()
    expect(calls.execute).toHaveBeenCalledTimes(1)
  })
})
