import { buildAcquisitionRunsQuery } from './runtimeInstanceApi.js'
import { buildCancelAcquisitionRunQuery } from './runtimeInstanceApi.js'
import { buildDownloadEvidenceOriginalQuery, handleEvidenceOriginalContent, useDownloadEvidenceOriginalMutation } from './runtimeInstanceApi.js'
import { buildResearchConfigurationQuery } from './runtimeInstanceApi.js'
import { buildWebResearchRunsQuery, buildWebResearchRunQuery, buildStartWebResearchRunQuery,
  useStartWebResearchRunMutation, useGetWebResearchRunsQuery, useGetWebResearchRunQuery } from './runtimeInstanceApi.js'
import { describe, expect, it } from 'vitest'
import { buildSubmitRuntimePostLockEvidenceQuery, buildRuntimePostLockEvidenceQuery,
  useSubmitRuntimePostLockEvidenceMutation, useLazyGetRuntimePostLockEvidenceQuery } from './runtimeInstanceApi.js'
import { configureStore } from '@reduxjs/toolkit'
import { useLazyGetEvidencePackageQuery, useGetArchivedEvidencePreviewQuery, useSaveArchivedEvidencePreviewMutation } from './runtimeInstanceApi.js'

it('exports the archived preview query and save through the existing Runtime API', () => {
  expect(typeof useGetArchivedEvidencePreviewQuery).toBe('function')
  expect(typeof useSaveArchivedEvidencePreviewMutation).toBe('function')
  expect(typeof runtimeInstanceApi.endpoints.getArchivedEvidencePreview.initiate).toBe('function')
  expect(typeof runtimeInstanceApi.endpoints.saveArchivedEvidencePreview.initiate).toBe('function')
})

it('exports a lazy read of the existing scoped package endpoint for post-commit refresh', () => {
  expect(typeof useLazyGetEvidencePackageQuery).toBe('function')
  expect(typeof runtimeInstanceApi.endpoints.getEvidencePackage.initiate).toBe('function')
})

describe('direct web research transport', () => {
  it('uses the dedicated scoped POST without any legacy action or local ownership fields', () => {
    const body = { requestKey: 'unit-key', input: { companyName: 'Unit-only input' } }
    expect(buildStartWebResearchRunQuery({ runtimeInstanceId: 'revision/1', customerId: 'customer & one', tenantId: 'tenant/one', body, sessionRevision: 8 }))
      .toEqual({ url: '/runtime-instances/revision%2F1/web-research-runs?customerId=customer+%26+one&tenantId=tenant%2Fone', method: 'POST', body })
  })
  it('keeps request-key recovery read-only and encodes the exact detail route', () => {
    expect(buildWebResearchRunsQuery({ runtimeInstanceId: 'r/1', customerId: 'c', tenantId: 't', requestKey: 'key/?', sessionRevision: 8 }))
      .toBe('/runtime-instances/r%2F1/web-research-runs?customerId=c&tenantId=t&requestKey=key%2F%3F')
    expect(buildWebResearchRunQuery({ runtimeInstanceId: 'r/1', customerId: 'c', tenantId: 't', runId: 'run/?', sessionRevision: 8 }))
      .toBe('/runtime-instances/r%2F1/web-research-runs/run%2F%3F?customerId=c&tenantId=t')
    for (const hook of [useStartWebResearchRunMutation, useGetWebResearchRunsQuery, useGetWebResearchRunQuery]) expect(typeof hook).toBe('function')
    for (const endpoint of ['startWebResearchRun', 'getWebResearchRuns', 'getWebResearchRun']) expect(typeof runtimeInstanceApi.endpoints[endpoint].initiate).toBe('function')
  })
})

describe('audited retained original attachment transport', () => {
  it('uses the existing encoded scoped byte route without local cache ownership on the wire', () => {
    expect(buildDownloadEvidenceOriginalQuery({ runtimeInstanceId:'r/1',sourceId:'s?1',originalId:'o/1',customerId:'c & 1',tenantId:'t/1',
      purpose:'Inspect report',sessionRevision:9,stateVersion:'local-only' })).toEqual({
      url:'/runtime-instances/r%2F1/discovery-sources/s%3F1/originals/o%2F1/content?customerId=c+%26+1&tenantId=t%2F1&purpose=Inspect+report',
      method:'GET',responseHandler:handleEvidenceOriginalContent,cache:'no-store' })
    expect(typeof useDownloadEvidenceOriginalMutation).toBe('function')
  })
  it('requires the byte content type and exposed audit, and preserves error JSON', async () => {
    const blob={unitOnly:true}
    const response={ok:true,headers:new Headers({'content-type':'application/octet-stream','x-evidence-original-audit':'a'.repeat(24)}),blob:()=>Promise.resolve(blob)}
    await expect(handleEvidenceOriginalContent(response)).resolves.toEqual({blob,auditId:'a'.repeat(24)})
    response.headers.delete('x-evidence-original-audit')
    await expect(handleEvidenceOriginalContent(response)).rejects.toThrow('audit')
    response.headers.set('x-evidence-original-audit','a'.repeat(24));response.headers.set('content-type','application/json')
    await expect(handleEvidenceOriginalContent(response)).rejects.toThrow('response')
    await expect(handleEvidenceOriginalContent({ok:false,json:()=>({error:{code:'EVIDENCE_ORIGINAL_EXPIRED'}})}))
      .resolves.toEqual({error:{code:'EVIDENCE_ORIGINAL_EXPIRED'}})
  })
})

describe('Structure session cache ownership', () => {
  it.each(['getRuntimeRenderer', 'getRuntimeStateBootstrap', 'getRuntimeStateSectionSummary', 'getResearchConfiguration', 'getWebResearchRuns', 'getWebResearchRun', 'getArchivedEvidencePreview'])('%s isolates a same-scope new session and late old fulfillment', async endpoint => {
    const store = configureStore({ reducer: { [runtimeInstanceApi.reducerPath]: runtimeInstanceApi.reducer },
      middleware: getDefaultMiddleware => getDefaultMiddleware().concat(runtimeInstanceApi.middleware) })
    const scope = { runtimeInstanceId: 'same-runtime', customerId: 'shared-customer', tenantId: 'same-tenant', sectionKey: 'customer_context' }
    const oldSession = { ...scope, sessionRevision: 1 }, newSession = { ...scope, sessionRevision: 2 }
    const read = args => runtimeInstanceApi.endpoints[endpoint].select(args)(store.getState()).data
    try {
      await store.dispatch(runtimeInstanceApi.util.upsertQueryData(endpoint, oldSession, { marker: 'old-account' }))
      expect(read(newSession)).toBeUndefined()
      await store.dispatch(runtimeInstanceApi.util.upsertQueryData(endpoint, newSession, { marker: 'new-account' }))
      await store.dispatch(runtimeInstanceApi.util.upsertQueryData(endpoint, oldSession, { marker: 'late-old-account' }))
      expect(read(newSession)).toEqual({ marker: 'new-account' })
      expect(read(oldSession)).toEqual({ marker: 'late-old-account' })
    } finally { store.dispatch(runtimeInstanceApi.util.resetApiState()) }
  })
  it('keeps the session cache identity out of all three request URLs', () => {
    const scope = { runtimeInstanceId: 'same-runtime', customerId: 'shared-customer', tenantId: 'same-tenant', sectionKey: 'customer_context' }
    for (const build of [buildRuntimeRendererQuery, buildRuntimeStateBootstrapQuery, buildRuntimeStateSectionSummaryQuery]) {
      expect(build({ ...scope, sessionRevision: 2 })).toEqual(build(scope))
      expect(String(build({ ...scope, sessionRevision: 2 }))).not.toContain('sessionRevision')
    }
  })
})

describe('post-lock pending submission transport', () => {
  it('sends only the frozen body with explicit customer/tenant scope and encoded runtime', () => {
    const body = { contractVersion: 'post-lock-evidence-submission.v1', requestKey: 'one-frozen-intent' }
    expect(buildSubmitRuntimePostLockEvidenceQuery({ runtimeInstanceId: 'revision/3', customerId: 'customer & one',
      tenantId: 'tenant/one', body, sessionRevision: 8, frameKey: 'private-cache-only' })).toEqual({
      url: '/runtime-instances/revision%2F3/post-lock-evidence?customerId=customer+%26+one&tenantId=tenant%2Fone', method: 'POST', body })
  })
  it('reads one encoded original submission without transmitting local ownership or adding list parameters', () => {
    expect(buildRuntimePostLockEvidenceQuery({ runtimeInstanceId: 'revision/3', customerId: 'customer', tenantId: 'tenant',
      submissionId: 'submission/?', sessionRevision: 4, frameKey: 'read-1' }))
      .toBe('/runtime-instances/revision%2F3/post-lock-evidence/submission%2F%3F?customerId=customer&tenantId=tenant')
  })
  it('exports the actual mutation and exact lazy read, with no workflow or frozen-inventory invalidation', () => {
    expect(typeof useSubmitRuntimePostLockEvidenceMutation).toBe('function')
    expect(typeof useLazyGetRuntimePostLockEvidenceQuery).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.submitRuntimePostLockEvidence.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimePostLockEvidence.initiate).toBe('function')
  })
})

it('reads the scoped synthetic run without transmitting the session cache identity', () => {
  expect(buildRuntimeSyntheticOutcomeRunQuery({ runtimeInstanceId: 'runtime/3', customerId: 'customer', tenantId: 'tenant', sessionRevision: 4 }))
    .toBe('/runtime-instances/runtime%2F3/synthetic-outcome/run?customerId=customer&tenantId=tenant')
})

it('encodes the exact source review endpoint and transmits only its guarded body', () => {
  const body = { expectedUpdatedAt: '2026-10-09T10:00:00Z', expectedSourceFingerprint: `sha256:${'a'.repeat(64)}`, facts: { authenticity: 'UNVERIFIED' } }
  expect(buildRecordRuntimeSourceVerificationQuery({ runtimeInstanceId: 'revision/2', sourceId: 'source?one', body, sessionRevision: 9 }))
    .toEqual({ url: '/runtime-instances/revision%2F2/discovery-sources/source%3Fone/verification', method: 'PATCH', body })
})

it('builds literal scoped stored-finding search and independent paging without cache identity on the wire', () => {
  const query = new URL(buildRuntimeStateFindingsQuery({ runtimeInstanceId: 'revision/2', customerId: 'customer', tenantId: 'tenant', search: 'A&B?', type: 'CONTRADICTION', population: 'RECORDED', sort: 'ID_DESC', page: 2, pageSize: 4, sessionRevision: 3, stateVersion: 'opaque' }), 'http://localhost')
  expect(query.pathname).toBe('/runtime-instances/revision%2F2/state/findings')
  expect(Object.fromEntries(query.searchParams)).toEqual({ customerId: 'customer', tenantId: 'tenant', search: 'A&B?', type: 'CONTRADICTION', population: 'RECORDED', sort: 'ID_DESC', page: '2', pageSize: '4' })
})

it('builds exact scoped finding history with independent page and cache-only session/version identity', () => {
  expect(buildRuntimeStateContradictionHistoryQuery({ runtimeInstanceId: 'revision/2', customerId: 'customer', tenantId: 'tenant', findingId: 'finding/a', page: 2, pageSize: 10, sessionRevision: 2, stateVersion: 'opaque' }))
    .toBe('/runtime-instances/revision%2F2/state/contradiction-history?customerId=customer&tenantId=tenant&findingId=finding%2Fa&page=2&pageSize=10')
})

it('builds the exact scoped lock-basis read without session cache identity in the request', () => {
  expect(buildRuntimeStateLockBasisQuery({ runtimeInstanceId: 'revision/2', customerId: 'customer-1', tenantId: 'tenant-1', sessionRevision: 99 }))
    .toBe('/runtime-instances/revision%2F2/state/lock-basis?customerId=customer-1&tenantId=tenant-1')
})

it('builds the scoped Discovery Health read without transmitting cache-only session identity', () => {
  expect(buildRuntimeStateDiscoveryHealthQuery({ runtimeInstanceId: 'revision/2', customerId: 'customer-1', tenantId: 'tenant-1', sessionRevision: 99 }))
    .toBe('/runtime-instances/revision%2F2/state/discovery-health?customerId=customer-1&tenantId=tenant-1')
})
import {
  buildRuntimePostLockOperationalCapabilityQuery,
  useGetRuntimePostLockOperationalCapabilityQuery,
  buildRuntimeSyntheticOutcomeRunQuery,
  buildRecordRuntimeSourceVerificationQuery,
  buildOutcomePlanningQuery,
  buildOutcomePlanConfirmationQuery,
  buildOutcomePlanRetrievalQuery,
  usePlanRuntimeOutcomeRequestMutation,
  useConfirmRuntimeOutcomeRequestPlanMutation,
  useLazyRetrieveRuntimeOutcomeRequestPlanQuery,
  buildRuntimeDiscoveryContradictionsQuery,
  buildReviewRuntimeDiscoveryContradictionQuery,
  useGetRuntimeDiscoveryContradictionsQuery,
  useReviewRuntimeDiscoveryContradictionMutation,
  buildAcceptRuntimeDiscoveryQuery,
  buildAcceptRuntimeSectionQuery,
  buildApproveRuntimeOutcomeDraftQuery,
  buildReviseRuntimeOutcomeAssetQuery,
  buildClearRuntimeSectionEvidenceQuery,
  buildCreateRuntimeInstanceQuery,
  buildCreateRuntimeOutcomeSessionQuery,
  buildCreateRuntimeOutputRequestQuery,
  buildCreateRuntimeRevisionQuery,
  buildDiscardRuntimeOutcomeDraftQuery,
  buildExecuteRuntimeActionQuery,
  buildExportRuntimeOutcomeAssetQuery,
  buildRenderRuntimeOutcomeAssetQuery,
  buildRuntimeOutcomeAssetRenderOutputsQuery,
  buildExportRuntimeOutputAssetQuery,
  buildGenerateRuntimeOutputRequestQuery,
  buildGenerateRuntimeOutcomeResponseQuery,
  buildMutateRuntimeStateQuery,
  buildPublishRuntimeOutcomeAssetQuery,
  buildPublishRuntimeOutputAssetQuery,
  buildRuntimeInstanceDetailQuery,
  buildRuntimeInstanceListQuery,
  buildAvailableFrameworkPackagesQuery,
  AVAILABLE_FRAMEWORK_PACKAGE_LIST_TAGS,
  buildRuntimeStateBootstrapQuery,
  buildRuntimeStateSectionSummaryQuery,
  buildRuntimeStateEvidenceQuery,
  buildRuntimeStateSourcesQuery,
  buildRuntimeStateGraphManifestQuery,
  buildRuntimeStateDiscoveryHealthQuery,
  buildRuntimeStateLockBasisQuery,
  buildRuntimeStateContradictionHistoryQuery,
  buildRuntimeStateFindingsQuery,
  buildRuntimeStateGraphProjectionQuery,
  buildRuntimeStateGraphNeighbourhoodQuery,
  buildRuntimeStateOutcomeHandoffReadinessQuery,
  buildRuntimeEvidenceQuery,
  buildRuntimeOutputAssetQuery,
  buildRuntimeOutputAssetsQuery,
  buildRuntimeOutputLabDefinitionsQuery,
  buildRuntimeOutputLabQuery,
  buildRuntimeOutputLabReadinessQuery,
  buildRuntimeOutcomeStudioQuery,
  buildRuntimeOutcomeStudioReadinessQuery,
  buildRuntimeOutcomeAssetQuery,
  buildRuntimeOutcomeAssetVersionQuery,
  buildRuntimeOutcomeDraftPreviewQuery,
  buildRuntimeOutcomeSessionAssetsQuery,
  buildRuntimeOutcomeSessionQuery,
  buildRuntimeRendererQuery,
  buildRuntimeTruthQualityQuery,
  buildResetRuntimeDiscoveryQuery,
  buildRebuildRuntimeIntelligenceGraphQuery,
  buildReviewRuntimeDiscoveryEvidenceQuery,
  buildReviewAllRuntimeSectionEvidenceQuery,
  buildReviewRuntimeSectionEvidenceQuery,
  buildRuntimeIntelligenceGraphCoverageQuery,
  buildRuntimeIntelligenceGraphHealthQuery,
  buildRuntimeIntelligenceGraphNodeLineageQuery,
  buildRuntimeIntelligenceGraphQuery,
  buildRuntimeIntelligenceGraphSectionDependenciesQuery,
  buildSubmitRuntimeOutcomeMessageQuery,
  buildUpdateRuntimeOutcomeSessionFromLatestTruthQuery,
  buildUpdateRuntimeDiscoveryInputsQuery,
  buildUpdateRuntimeSectionEvidenceQuery,
  DEFAULT_RUNTIME_INSTANCE_TYPE,
  RUNTIME_HEAVY_READ_OPTIONS,
  getAcceptRuntimeDiscoveryInvalidationTags,
  getAcceptRuntimeSectionInvalidationTags,
  getApproveRuntimeOutcomeDraftInvalidationTags,
  getClearRuntimeSectionEvidenceInvalidationTags,
  getCreateRuntimeInstanceInvalidationTags,
  getCreateRuntimeOutcomeSessionInvalidationTags,
  getCreateRuntimeOutputRequestInvalidationTags,
  getCreateRuntimeRevisionInvalidationTags,
  getDiscardRuntimeOutcomeDraftInvalidationTags,
  getExecuteRuntimeActionInvalidationTags,
  getGenerateRuntimeOutputRequestInvalidationTags,
  getGenerateRuntimeOutcomeResponseInvalidationTags,
  getMutateRuntimeStateInvalidationTags,
  getPublishRuntimeOutcomeAssetInvalidationTags,
  getPublishRuntimeOutputAssetInvalidationTags,
  getRuntimeInstanceDetailTags,
  getRuntimeInstanceCacheIds,
  getRuntimeInstanceId,
  getRuntimeInstanceListTags,
  getRuntimeRendererTags,
  getResetRuntimeDiscoveryInvalidationTags,
  getRebuildRuntimeIntelligenceGraphInvalidationTags,
  getReviewRuntimeDiscoveryEvidenceInvalidationTags,
  getReviewAllRuntimeSectionEvidenceInvalidationTags,
  getReviewRuntimeSectionEvidenceInvalidationTags,
  getSubmitRuntimeOutcomeMessageInvalidationTags,
  getUpdateRuntimeOutcomeSessionFromLatestTruthInvalidationTags,
  getUpdateRuntimeDiscoveryInputsInvalidationTags,
  getUpdateRuntimeSectionEvidenceInvalidationTags,
  runtimeInstanceApi,
  runtimeInstanceListTag,
  useAcceptRuntimeDiscoveryMutation,
  useAcceptRuntimeSectionMutation,
  useApproveRuntimeOutcomeDraftMutation,
  useReviseRuntimeOutcomeAssetMutation,
  useClearRuntimeSectionEvidenceMutation,
  useCreateRuntimeInstanceMutation,
  useCreateRuntimeOutcomeSessionMutation,
  useCreateRuntimeOutputRequestMutation,
  useCreateRuntimeRevisionMutation,
  useDiscardRuntimeOutcomeDraftMutation,
  useExecuteRuntimeActionMutation,
  useGenerateRuntimeOutputRequestMutation,
  useGenerateRuntimeOutcomeResponseMutation,
  useGetRuntimeEvidenceQuery,
  useGetRuntimeInstanceQuery,
  useGetRuntimeStateBootstrapQuery,
  useGetRuntimeStateSectionSummaryQuery,
  useGetRuntimeStateEvidenceQuery,
  useGetRuntimeStateGraphManifestQuery,
  useGetRuntimeStateGraphProjectionQuery,
  useGetRuntimeStateOutcomeHandoffReadinessQuery,
  useGetRuntimeIntelligenceGraphCoverageQuery,
  useGetRuntimeIntelligenceGraphHealthQuery,
  useGetRuntimeIntelligenceGraphNodeLineageQuery,
  useGetRuntimeIntelligenceGraphQuery,
  useGetRuntimeIntelligenceGraphSectionDependenciesQuery,
  useGetRuntimeOutputAssetQuery,
  useGetRuntimeOutputAssetsQuery,
  useGetRuntimeOutputLabDefinitionsQuery,
  useGetRuntimeOutputLabQuery,
  useGetRuntimeOutputLabReadinessQuery,
  useGetRuntimeOutcomeStudioQuery,
  useGetRuntimeOutcomeStudioReadinessQuery,
  useGetRuntimeOutcomeAssetQuery,
  useGetRuntimeOutcomeAssetVersionQuery,
  useGetRuntimeOutcomeSessionAssetsQuery,
  useGetRuntimeOutcomeSessionQuery,
  useLazyGetRuntimeOutcomeSessionQuery,
  useLazyGetRuntimeOutcomeAssetQuery,
  useLazyGetRuntimeOutcomeDraftPreviewQuery,
  useGetRuntimeRendererQuery,
  useGetRuntimeTruthQualityQuery,
  useLazyExportRuntimeOutcomeAssetQuery,
  useLazyExportRuntimeOutputAssetQuery,
  useListRuntimeInstancesQuery,
  useListAvailableFrameworkPackagesQuery,
  useMutateRuntimeStateMutation,
  usePublishRuntimeOutcomeAssetMutation,
  useRenderRuntimeOutcomeAssetMutation,
  useGetRuntimeOutcomeAssetRenderOutputsQuery,
  usePublishRuntimeOutputAssetMutation,
  useResetRuntimeDiscoveryMutation,
  useRebuildRuntimeIntelligenceGraphMutation,
  useReviewRuntimeDiscoveryEvidenceMutation,
  useReviewAllRuntimeSectionEvidenceMutation,
  useReviewRuntimeSectionEvidenceMutation,
  useSubmitRuntimeOutcomeMessageMutation,
  useUpdateRuntimeOutcomeSessionFromLatestTruthMutation,
  useUpdateRuntimeSectionEvidenceMutation,
  useUpdateRuntimeDiscoveryInputsMutation,
} from './runtimeInstanceApi.js'

describe('runtimeInstanceApi', () => {
  it('registers the read-only scoped recording availability endpoint and keeps ownership identity off the wire', () => {
    expect(buildRuntimePostLockOperationalCapabilityQuery({ runtimeInstanceId: 'revision/2', customerId: 'customer & one', tenantId: 'tenant/one',
      sessionRevision: 7, stateVersion: 'state', basisKey: 'basis', frameKey: 'local-frame', body: { confirm: true } }))
      .toBe('/runtime-instances/revision%2F2/post-lock-evidence-capability?customerId=customer+%26+one&tenantId=tenant%2Fone')
    expect(typeof useGetRuntimePostLockOperationalCapabilityQuery).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimePostLockOperationalCapability.initiate).toBe('function')
    expect(RUNTIME_HEAVY_READ_OPTIONS).toEqual({ maxRetries: 0 })
    expect(getRuntimeInstanceDetailTags(undefined, undefined, { runtimeInstanceId: 'revision/2' })).toEqual([{ type: 'RuntimeInstance', id: 'revision/2' }])
  })
  it('keeps actual RTK current cache entries separate across session, state, basis and returning local frames without making a request', async () => {
    const store = configureStore({ reducer: { [runtimeInstanceApi.reducerPath]: runtimeInstanceApi.reducer },
      middleware: getDefault => getDefault().concat(runtimeInstanceApi.middleware) })
    const base = { runtimeInstanceId: 'revision-2', customerId: 'customer-1', tenantId: 'tenant-1', sessionRevision: 1, stateVersion: 'v1', basisKey: 'basis-1', frameKey: 'frame-1' }
    const args = [base, { ...base, sessionRevision: 2 }, { ...base, stateVersion: 'v2' }, { ...base, basisKey: 'basis-2' }, { ...base, frameKey: 'frame-3' }]
    try {
      for (const [index, arg] of args.entries()) await store.dispatch(runtimeInstanceApi.util.upsertQueryData('getRuntimePostLockOperationalCapability', arg, { marker: index }))
      for (const [index, arg] of args.entries()) {
        const entry = runtimeInstanceApi.endpoints.getRuntimePostLockOperationalCapability.select(arg)(store.getState())
        expect(entry.data).toEqual({ marker: index }); expect(entry.originalArgs).toEqual(arg)
      }
      expect(Object.keys(store.getState()[runtimeInstanceApi.reducerPath].mutations)).toEqual([])
    } finally { store.dispatch(runtimeInstanceApi.util.resetApiState()) }
  })
  it('sends canonical evidence selection without an undefined node ID or session on the wire', () => {
    const url = buildRuntimeStateGraphNeighbourhoodQuery({ runtimeInstanceId: 'revision-2', customerId: 'customer-1', tenantId: 'tenant-1',
      evidenceObjectId: 'canonical:one & exact', mode: 'Lineage', graphHash: `sha256:${'a'.repeat(64)}`, sessionRevision: 9 })
    const parsed = new URL(url, 'http://local')
    expect(parsed.searchParams.get('evidenceObjectId')).toBe('canonical:one & exact')
    expect(parsed.searchParams.has('nodeId')).toBe(false); expect(parsed.searchParams.has('sessionRevision')).toBe(false)
  })
  it('encodes literal selected neighbourhood identities/cursor and omits session cache identity from the wire', () => {
    const url = buildRuntimeStateGraphNeighbourhoodQuery({ runtimeInstanceId: 'revision/2', customerId: 'customer 1', tenantId: 'tenant/1',
      nodeId: 'source:outside & exact', mode: 'Lineage', graphHash: `sha256:${'a'.repeat(64)}`, afterEdgeKey: 'edge:cursor&2', sessionRevision: 7 })
    const parsed = new URL(url, 'http://local')
    expect(parsed.pathname).toBe('/runtime-instances/revision%2F2/state/graph-neighbourhood')
    expect(Object.fromEntries(parsed.searchParams)).toEqual({ customerId: 'customer 1', tenantId: 'tenant/1', nodeId: 'source:outside & exact', mode: 'Lineage', graphHash: `sha256:${'a'.repeat(64)}`, afterEdgeKey: 'edge:cursor&2' })
    expect(runtimeInstanceApi.endpoints.getRuntimeStateGraphNeighbourhood).toBeDefined()
  })
  it('exports scoped planning endpoints and hooks without using session execution routes', () => {
    expect(typeof usePlanRuntimeOutcomeRequestMutation).toBe('function')
    expect(typeof useConfirmRuntimeOutcomeRequestPlanMutation).toBe('function')
    expect(typeof useLazyRetrieveRuntimeOutcomeRequestPlanQuery).toBe('function')
    for (const name of ['planRuntimeOutcomeRequest', 'confirmRuntimeOutcomeRequestPlan', 'retrieveRuntimeOutcomeRequestPlan']) {
      expect(runtimeInstanceApi.endpoints[name]).toBeDefined()
    }
    const scope = { runtimeInstanceId: 'runtime/1', customerId: 'customer-1', tenantId: 'tenant-1' }
    const planning = buildOutcomePlanningQuery({ ...scope, body: { prompt: 'Board decision', action: 'ANSWER' } })
    expect(planning.method).toBe('POST')
    expect(planning.url).toBe('/runtime-instances/runtime%2F1/outcome-studio/planning?customerId=customer-1&tenantId=tenant-1')
    expect(planning.body).toEqual({ prompt: 'Board decision', action: 'ANSWER' })
    expect(buildOutcomePlanConfirmationQuery({ ...scope, requestId: 'request/1', body: { continuation: 'opaque-receipt', confirm: true } })).toEqual({
      url: '/runtime-instances/runtime%2F1/outcome-studio/requests/request%2F1/plans?customerId=customer-1&tenantId=tenant-1',
      method: 'POST', body: { continuation: 'opaque-receipt', confirm: true },
    })
    expect(buildOutcomePlanRetrievalQuery({ ...scope, requestId: 'request/1', planId: 'plan/1' })).toBe(
      '/runtime-instances/runtime%2F1/outcome-studio/requests/request%2F1/plans/plan%2F1?customerId=customer-1&tenantId=tenant-1',
    )
  })

  it('shares runtime invalidation with contradiction reads and readiness consumers', async () => {
    const store = configureStore({
      reducer: { [runtimeInstanceApi.reducerPath]: runtimeInstanceApi.reducer },
      middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(runtimeInstanceApi.middleware),
    })
    try {
      for (const endpoint of ['getRuntimeDiscoveryContradictions', 'getRuntimeRenderer', 'getRuntimeStateFindings', 'getRuntimeStateContradictionHistory']) {
        await store.dispatch(runtimeInstanceApi.util.upsertQueryData(endpoint,
          { runtimeInstanceId: 'runtime-1' }, { data: { candidates: [], runtimeInstance: { id: 'runtime-1' } } }))
      }
      await store.dispatch(runtimeInstanceApi.util.upsertQueryData('getRuntimeDiscoveryContradictions',
        { runtimeInstanceId: 'unrelated-runtime' }, { data: { candidates: [] } }))
      const tags = getMutateRuntimeStateInvalidationTags({ data: {} }, null, { runtimeInstanceId: 'runtime-1' })
      const invalidated = runtimeInstanceApi.util.selectInvalidatedBy(store.getState(), tags)
      expect(invalidated.map((entry) => entry.endpointName).sort())
        .toEqual(['getRuntimeDiscoveryContradictions', 'getRuntimeRenderer', 'getRuntimeStateContradictionHistory', 'getRuntimeStateFindings'])
      expect(invalidated.every((entry) => entry.originalArgs.runtimeInstanceId === 'runtime-1')).toBe(true)
    } finally {
      store.dispatch(runtimeInstanceApi.util.resetApiState())
    }
  })

  it('exports contradiction review query and mutation hooks and initiators', () => {
    expect(typeof useGetRuntimeDiscoveryContradictionsQuery).toBe('function')
    expect(typeof useReviewRuntimeDiscoveryContradictionMutation).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeDiscoveryContradictions.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.reviewRuntimeDiscoveryContradiction.initiate).toBe('function')
  })

  it('encodes contradiction identifiers and preserves the explicit review body', () => {
    const body = { expectedUpdatedAt: '2026-09-03T00:00:00.000Z', expectedEvidencePairHash: 'sha256:pair',
      disposition: 'NOT_CONTRADICTORY', rationale: 'Different reporting periods.', confirm: true }
    expect(buildRuntimeDiscoveryContradictionsQuery({ runtimeInstanceId: ' runtime/1 ' }))
      .toBe('/runtime-instances/runtime%2F1/discovery-contradictions')
    expect(buildReviewRuntimeDiscoveryContradictionQuery({ runtimeInstanceId: 'runtime/1', contradictionId: 'pair/2', body }))
      .toEqual({ url: '/runtime-instances/runtime%2F1/discovery-contradictions/pair%2F2/review', method: 'PATCH', body })
  })
  it('marks heavyweight runtime reads as explicit, no-auto-retry surfaces', () => {
    expect(RUNTIME_HEAVY_READ_OPTIONS).toEqual({ maxRetries: 0 })
  })

  it('registers expected endpoint definitions', () => {
    expect(runtimeInstanceApi.endpoints).toHaveProperty('listAvailableFrameworkPackages')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('listRuntimeInstances')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('createRuntimeInstance')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('createRuntimeRevision')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeInstance')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeStateBootstrap')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeStateSectionSummary')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeStateEvidence')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeStateGraphManifest')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeStateGraphProjection')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeStateOutcomeHandoffReadiness')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeEvidence')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeIntelligenceGraph')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeIntelligenceGraphHealth')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeIntelligenceGraphCoverage')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeIntelligenceGraphNodeLineage')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeIntelligenceGraphSectionDependencies')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeRenderer')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeTruthQuality')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutputLab')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutputLabReadiness')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutputLabDefinitions')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutcomeStudio')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutcomeStudioReadiness')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('createRuntimeOutcomeSession')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutcomeSession')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutcomeSessionAssets')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutcomeAsset')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutcomeAssetVersion')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutcomeDraftPreview')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('approveRuntimeOutcomeDraft')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('reviseRuntimeOutcomeAsset')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('discardRuntimeOutcomeDraft')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('publishRuntimeOutcomeAsset')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('exportRuntimeOutcomeAsset')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('submitRuntimeOutcomeMessage')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('generateRuntimeOutcomeResponse')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('updateRuntimeOutcomeSessionFromLatestTruth')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('createRuntimeOutputRequest')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('generateRuntimeOutputRequest')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutputAssets')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeOutputAsset')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('publishRuntimeOutputAsset')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('exportRuntimeOutputAsset')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('mutateRuntimeState')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('rebuildRuntimeIntelligenceGraph')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('updateRuntimeDiscoveryInputs')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('acceptRuntimeDiscovery')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('resetRuntimeDiscovery')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('reviewRuntimeDiscoveryEvidence')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('updateRuntimeSectionEvidence')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('clearRuntimeSectionEvidence')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('reviewRuntimeSectionEvidence')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('reviewAllRuntimeSectionEvidence')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('acceptRuntimeSection')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('executeRuntimeAction')
  })

  it('exports runtime instance hooks', () => {
    expect(typeof useListAvailableFrameworkPackagesQuery).toBe('function')
    expect(typeof useListRuntimeInstancesQuery).toBe('function')
    expect(typeof useCreateRuntimeInstanceMutation).toBe('function')
    expect(typeof useCreateRuntimeRevisionMutation).toBe('function')
    expect(typeof useGetRuntimeInstanceQuery).toBe('function')
    expect(typeof useGetRuntimeStateBootstrapQuery).toBe('function')
    expect(typeof useGetRuntimeStateSectionSummaryQuery).toBe('function')
    expect(typeof useGetRuntimeStateEvidenceQuery).toBe('function')
    expect(typeof useGetRuntimeStateGraphManifestQuery).toBe('function')
    expect(typeof useGetRuntimeStateGraphProjectionQuery).toBe('function')
    expect(typeof useGetRuntimeStateOutcomeHandoffReadinessQuery).toBe('function')
    expect(typeof useGetRuntimeEvidenceQuery).toBe('function')
    expect(typeof useGetRuntimeIntelligenceGraphQuery).toBe('function')
    expect(typeof useGetRuntimeIntelligenceGraphHealthQuery).toBe('function')
    expect(typeof useGetRuntimeIntelligenceGraphCoverageQuery).toBe('function')
    expect(typeof useGetRuntimeIntelligenceGraphNodeLineageQuery).toBe('function')
    expect(typeof useGetRuntimeIntelligenceGraphSectionDependenciesQuery).toBe('function')
    expect(typeof useGetRuntimeRendererQuery).toBe('function')
    expect(typeof useGetRuntimeTruthQualityQuery).toBe('function')
    expect(typeof useGetRuntimeOutputLabQuery).toBe('function')
    expect(typeof useGetRuntimeOutputLabReadinessQuery).toBe('function')
    expect(typeof useGetRuntimeOutputLabDefinitionsQuery).toBe('function')
    expect(typeof useGetRuntimeOutcomeStudioQuery).toBe('function')
    expect(typeof useGetRuntimeOutcomeStudioReadinessQuery).toBe('function')
    expect(typeof useCreateRuntimeOutcomeSessionMutation).toBe('function')
    expect(typeof useGetRuntimeOutcomeSessionQuery).toBe('function')
    expect(typeof useLazyGetRuntimeOutcomeSessionQuery).toBe('function')
    expect(typeof useGetRuntimeOutcomeSessionAssetsQuery).toBe('function')
    expect(typeof useGetRuntimeOutcomeAssetQuery).toBe('function')
    expect(typeof useLazyGetRuntimeOutcomeAssetQuery).toBe('function')
    expect(typeof useLazyGetRuntimeOutcomeDraftPreviewQuery).toBe('function')
    expect(typeof useGetRuntimeOutcomeAssetVersionQuery).toBe('function')
    expect(typeof useApproveRuntimeOutcomeDraftMutation).toBe('function')
    expect(typeof useReviseRuntimeOutcomeAssetMutation).toBe('function')
    expect(typeof useDiscardRuntimeOutcomeDraftMutation).toBe('function')
    expect(typeof usePublishRuntimeOutcomeAssetMutation).toBe('function')
    expect(typeof useLazyExportRuntimeOutcomeAssetQuery).toBe('function')
    expect(typeof useRenderRuntimeOutcomeAssetMutation).toBe('function')
    expect(typeof useGetRuntimeOutcomeAssetRenderOutputsQuery).toBe('function')
    expect(typeof useSubmitRuntimeOutcomeMessageMutation).toBe('function')
    expect(typeof useGenerateRuntimeOutcomeResponseMutation).toBe('function')
    expect(typeof useUpdateRuntimeOutcomeSessionFromLatestTruthMutation).toBe('function')
    expect(typeof useCreateRuntimeOutputRequestMutation).toBe('function')
    expect(typeof useGenerateRuntimeOutputRequestMutation).toBe('function')
    expect(typeof useGetRuntimeOutputAssetsQuery).toBe('function')
    expect(typeof useGetRuntimeOutputAssetQuery).toBe('function')
    expect(typeof usePublishRuntimeOutputAssetMutation).toBe('function')
    expect(typeof useLazyExportRuntimeOutputAssetQuery).toBe('function')
    expect(typeof useMutateRuntimeStateMutation).toBe('function')
    expect(typeof useRebuildRuntimeIntelligenceGraphMutation).toBe('function')
    expect(typeof useUpdateRuntimeDiscoveryInputsMutation).toBe('function')
    expect(typeof useAcceptRuntimeDiscoveryMutation).toBe('function')
    expect(typeof useResetRuntimeDiscoveryMutation).toBe('function')
    expect(typeof useReviewRuntimeDiscoveryEvidenceMutation).toBe('function')
    expect(typeof useUpdateRuntimeSectionEvidenceMutation).toBe('function')
    expect(typeof useClearRuntimeSectionEvidenceMutation).toBe('function')
    expect(typeof useReviewRuntimeSectionEvidenceMutation).toBe('function')
    expect(typeof useReviewAllRuntimeSectionEvidenceMutation).toBe('function')
    expect(typeof useAcceptRuntimeSectionMutation).toBe('function')
    expect(typeof useExecuteRuntimeActionMutation).toBe('function')
  })

  it('exposes endpoint initiate functions', () => {
    expect(typeof runtimeInstanceApi.endpoints.listRuntimeInstances.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.createRuntimeInstance.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.createRuntimeRevision.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeInstance.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeStateBootstrap.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeStateSectionSummary.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeStateEvidence.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeStateGraphManifest.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeStateGraphProjection.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeStateOutcomeHandoffReadiness.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeEvidence.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeIntelligenceGraph.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeIntelligenceGraphHealth.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeIntelligenceGraphCoverage.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeIntelligenceGraphNodeLineage.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeIntelligenceGraphSectionDependencies.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeRenderer.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeTruthQuality.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutputLab.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutputLabReadiness.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutputLabDefinitions.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutcomeStudio.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutcomeStudioReadiness.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.createRuntimeOutcomeSession.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutcomeSession.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutcomeSessionAssets.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutcomeAsset.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutcomeAssetVersion.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutcomeDraftPreview.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.approveRuntimeOutcomeDraft.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.discardRuntimeOutcomeDraft.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.publishRuntimeOutcomeAsset.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.exportRuntimeOutcomeAsset.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.renderRuntimeOutcomeAsset.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutcomeAssetRenderOutputs.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.submitRuntimeOutcomeMessage.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.generateRuntimeOutcomeResponse.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.updateRuntimeOutcomeSessionFromLatestTruth.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.createRuntimeOutputRequest.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.generateRuntimeOutputRequest.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutputAssets.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.getRuntimeOutputAsset.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.publishRuntimeOutputAsset.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.exportRuntimeOutputAsset.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.mutateRuntimeState.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.rebuildRuntimeIntelligenceGraph.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.updateRuntimeDiscoveryInputs.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.acceptRuntimeDiscovery.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.resetRuntimeDiscovery.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.reviewRuntimeDiscoveryEvidence.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.updateRuntimeSectionEvidence.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.clearRuntimeSectionEvidence.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.reviewRuntimeSectionEvidence.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.reviewAllRuntimeSectionEvidence.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.acceptRuntimeSection.initiate).toBe('function')
    expect(typeof runtimeInstanceApi.endpoints.executeRuntimeAction.initiate).toBe('function')
  })

  it('builds the list query with the required runtime instance filters', () => {
    expect(buildRuntimeInstanceListQuery({
      customerId: 'cust-1',
      tenantId: 'tenant-1',
      runtimeType: 'VALUE_NARRATIVE',
      q: 'Northwind',
      status: 'ACTIVE',
      page: 2,
      pageSize: 25,
    })).toBe(
      '/runtime-instances?customerId=cust-1&tenantId=tenant-1&runtimeType=VALUE_NARRATIVE&q=Northwind&status=ACTIVE&page=2&pageSize=25',
    )
  })

  it('builds the generic customer Framework Package catalogue query', () => {
    expect(buildAvailableFrameworkPackagesQuery({
      customerId: 'customer-1',
      tenantId: 'tenant-1',
      frameworkKey: 'WEBSITE_ANALYSIS',
      runtimeType: 'VALUE_NARRATIVE',
    })).toBe(
      '/runtime-instances/framework-packages?customerId=customer-1&tenantId=tenant-1&frameworkKey=WEBSITE_ANALYSIS&runtimeType=VALUE_NARRATIVE&page=1&pageSize=100',
    )
  })

  it('shares available package cache tags with framework package mutations', () => {
    expect(AVAILABLE_FRAMEWORK_PACKAGE_LIST_TAGS).toEqual([
      { type: 'RuntimeFrameworkPackage', id: 'AVAILABLE_LIST' },
      { type: 'RuntimeFrameworkPackage', id: 'LIST' },
    ])
  })

  it('builds a sparse list query with stable default pagination', () => {
    expect(buildRuntimeInstanceListQuery({
      customerId: ' cust-1 ',
      runtimeType: 'VALUE_NARRATIVE',
    })).toBe(
      '/runtime-instances?customerId=cust-1&runtimeType=VALUE_NARRATIVE&page=1&pageSize=20',
    )
  })

  it('builds create and detail runtime instance requests', () => {
    const body = {
      customerId: 'cust-1',
      tenantId: 'tenant-1',
      runtimeType: 'VALUE_NARRATIVE',
      frameworkPackageId: 'pkg-1',
      name: 'Northwind Value Narrative',
    }

    expect(buildCreateRuntimeInstanceQuery({ body })).toEqual({
      url: '/runtime-instances',
      method: 'POST',
      body,
    })
    expect(buildCreateRuntimeRevisionQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
        reason: 'Refresh GTM claims',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/revisions',
      method: 'POST',
      body: {
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
        reason: 'Refresh GTM claims',
      },
    })
    expect(buildRuntimeInstanceDetailQuery({ runtimeInstanceId: 'value-narrative-001' }))
      .toBe('/runtime-instances/value-narrative-001')
    expect(buildRuntimeInstanceDetailQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001')
    expect(buildRuntimeStateBootstrapQuery({
      runtimeInstanceId: 'value narrative/001',
      customerId: 'customer 1',
      tenantId: 'tenant/1',
    })).toBe('/runtime-instances/value%20narrative%2F001/state/bootstrap?customerId=customer+1&tenantId=tenant%2F1')
    expect(buildRuntimeStateSectionSummaryQuery({
      runtimeInstanceId: 'value narrative/001',
      sectionKey: 'section/one',
      customerId: 'customer 1',
      tenantId: 'tenant/1',
    })).toBe('/runtime-instances/value%20narrative%2F001/state/sections/section%2Fone?customerId=customer+1&tenantId=tenant%2F1')
    expect(buildRuntimeStateSectionSummaryQuery({
      runtimeInstanceId: 'runtime-1', sectionKey: 'customer_problem', customerId: 'customer-1', tenantId: 'tenant-1', historyRevision: 0,
    })).toBe('/runtime-instances/runtime-1/state/sections/customer_problem?customerId=customer-1&tenantId=tenant-1&historyRevision=0')
    expect(buildRuntimeStateEvidenceQuery({
      runtimeInstanceId: 'value narrative/001',
      page: 2,
      pageSize: 50,
      reviewStatus: 'accepted review',
      acceptanceState: 'eligible/state',
      customerId: 'customer 1',
      tenantId: 'tenant/1',
    })).toBe('/runtime-instances/value%20narrative%2F001/state/evidence?customerId=customer+1&tenantId=tenant%2F1&page=2&pageSize=50&reviewStatus=accepted+review&acceptanceState=eligible%2Fstate')
    expect(buildRuntimeStateEvidenceQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/state/evidence?page=1&pageSize=25')
    expect(buildRuntimeStateGraphManifestQuery({
      runtimeInstanceId: 'value narrative/001',
      customerId: 'customer 1',
      tenantId: 'tenant/1',
    })).toBe('/runtime-instances/value%20narrative%2F001/state/graph-manifest?customerId=customer+1&tenantId=tenant%2F1')
    expect(buildRuntimeStateGraphProjectionQuery({
      runtimeInstanceId: 'value narrative/001',
      customerId: 'customer 1',
      tenantId: 'tenant/1',
    })).toBe('/runtime-instances/value%20narrative%2F001/state/graph-projection?customerId=customer+1&tenantId=tenant%2F1')
    expect(buildRuntimeStateOutcomeHandoffReadinessQuery({
      runtimeInstanceId: 'value narrative/001',
      customerId: 'customer 1',
      tenantId: 'tenant/1',
    })).toBe('/runtime-instances/value%20narrative%2F001/state/outcome-handoff/readiness?customerId=customer+1&tenantId=tenant%2F1')
    expect(buildRuntimeRendererQuery({ runtimeInstanceId: 'value-narrative-001' }))
      .toBe('/runtime-instances/value-narrative-001/renderer')
    expect(buildRuntimeRendererQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/renderer')
    expect(buildRuntimeRendererQuery({
      runtimeInstanceId: 'value narrative/001',
      customerId: 'customer 1',
      tenantId: 'tenant/1',
    })).toBe('/runtime-instances/value%20narrative%2F001/renderer?customerId=customer+1&tenantId=tenant%2F1')
    expect(buildRuntimeTruthQualityQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/truth-quality')
    expect(buildRuntimeOutputLabQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/output-lab')
    expect(buildRuntimeOutputLabReadinessQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/output-lab/readiness')
    expect(buildRuntimeOutputLabDefinitionsQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/output-lab/definitions')
    expect(buildRuntimeOutcomeStudioQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/outcome-studio')
    expect(buildRuntimeOutcomeStudioReadinessQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/outcome-studio/readiness')
    expect(buildCreateRuntimeOutcomeSessionQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        sourceOutputAssetId: 'out/asset-001',
        prompt: 'Draft the governed outcome.',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/outcome-studio/sessions',
      method: 'POST',
      body: {
        sourceOutputAssetId: 'out/asset-001',
        prompt: 'Draft the governed outcome.',
      },
    })
    expect(buildRuntimeOutcomeSessionQuery({
      runtimeInstanceId: 'value narrative/001',
      sessionId: 'out/sess-001',
    })).toBe('/runtime-instances/value%20narrative%2F001/outcome-studio/sessions/out%2Fsess-001')
    expect(buildRuntimeOutcomeSessionAssetsQuery({
      runtimeInstanceId: 'value narrative/001',
      sessionId: 'out/sess-001',
    })).toBe('/runtime-instances/value%20narrative%2F001/outcome-studio/sessions/out%2Fsess-001/assets')
    expect(buildRuntimeOutcomeAssetQuery({
      runtimeInstanceId: 'value narrative/001',
      outcomeAssetId: 'outcome/asset-001',
    })).toBe('/runtime-instances/value%20narrative%2F001/outcome-studio/assets/outcome%2Fasset-001')
    expect(buildRuntimeOutcomeAssetVersionQuery({
      runtimeInstanceId: 'value narrative/001',
      outcomeAssetId: 'outcome/asset-001',
      outcomeAssetVersionId: 'version/current-001',
    })).toBe('/runtime-instances/value%20narrative%2F001/outcome-studio/assets/outcome%2Fasset-001/versions/version%2Fcurrent-001')
    expect(buildRuntimeOutcomeDraftPreviewQuery({
      runtimeInstanceId: 'value narrative/001',
      sessionId: 'out/sess-001',
      draftId: 'outcome/draft-001',
    })).toBe('/runtime-instances/value%20narrative%2F001/outcome-studio/sessions/out%2Fsess-001/drafts/outcome%2Fdraft-001/preview')
    expect(buildApproveRuntimeOutcomeDraftQuery({
      runtimeInstanceId: 'value narrative/001',
      sessionId: 'out/sess-001',
      draftId: 'outcome/draft-001',
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/outcome-studio/sessions/out%2Fsess-001/drafts/outcome%2Fdraft-001/approve',
      method: 'POST',
      body: {},
    })
    expect(buildReviseRuntimeOutcomeAssetQuery({
      runtimeInstanceId: 'value narrative/001',
      sessionId: 'out/sess-001',
      outcomeAssetId: 'outcome/asset-001',
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/outcome-studio/sessions/out%2Fsess-001/assets/outcome%2Fasset-001/revise',
      method: 'POST',
      body: {},
    })
    expect(buildDiscardRuntimeOutcomeDraftQuery({
      runtimeInstanceId: 'value narrative/001',
      sessionId: 'out/sess-001',
      draftId: 'outcome/draft-001',
      expectedUpdatedAt: '2026-07-17T08:15:00.000Z',
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/outcome-studio/sessions/out%2Fsess-001/drafts/outcome%2Fdraft-001/discard',
      method: 'POST',
      body: { expectedUpdatedAt: '2026-07-17T08:15:00.000Z' },
    })
    expect(buildPublishRuntimeOutcomeAssetQuery({
      runtimeInstanceId: 'value narrative/001',
      outcomeAssetId: 'outcome/asset-001',
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/outcome-studio/assets/outcome%2Fasset-001/publish',
      method: 'POST',
      body: {},
    })
    expect(buildExportRuntimeOutcomeAssetQuery({
      runtimeInstanceId: 'value narrative/001',
      outcomeAssetId: 'outcome/asset-001',
      format: 'markdown',
    })).toBe('/runtime-instances/value%20narrative%2F001/outcome-studio/assets/outcome%2Fasset-001/export/MARKDOWN')
    expect(buildRenderRuntimeOutcomeAssetQuery({
      runtimeInstanceId: 'value narrative/001',
      outcomeAssetId: 'outcome/asset-001',
      format: 'html',
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/outcome-studio/assets/outcome%2Fasset-001/render/HTML',
      method: 'POST',
      body: {},
    })
    expect(buildRuntimeOutcomeAssetRenderOutputsQuery({
      runtimeInstanceId: 'value narrative/001',
      outcomeAssetId: 'outcome/asset-001',
    })).toBe('/runtime-instances/value%20narrative%2F001/outcome-studio/assets/outcome%2Fasset-001/render-outputs')
    expect(buildSubmitRuntimeOutcomeMessageQuery({
      runtimeInstanceId: 'value narrative/001',
      sessionId: 'out/sess-001',
      body: {
        prompt: 'Continue the governed outcome.',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/outcome-studio/sessions/out%2Fsess-001/messages',
      method: 'POST',
      body: {
        prompt: 'Continue the governed outcome.',
      },
    })
    expect(buildGenerateRuntimeOutcomeResponseQuery({
      runtimeInstanceId: 'value narrative/001',
      sessionId: 'out/sess-001',
      messageId: 'out/msg-001',
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/outcome-studio/sessions/out%2Fsess-001/messages/out%2Fmsg-001/generate-response',
      method: 'POST',
      body: {},
    })
    expect(buildUpdateRuntimeOutcomeSessionFromLatestTruthQuery({
      runtimeInstanceId: 'value narrative/001',
      sessionId: 'out/sess-001',
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/outcome-studio/sessions/out%2Fsess-001/update-from-latest-truth',
      method: 'POST',
      body: {},
    })
    expect(buildCreateRuntimeOutputRequestQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        outputTypeKey: 'EXECUTIVE_BRIEF',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/output-lab/requests',
      method: 'POST',
      body: {
        outputTypeKey: 'EXECUTIVE_BRIEF',
      },
    })
    expect(buildGenerateRuntimeOutputRequestQuery({
      runtimeInstanceId: 'value narrative/001',
      outputRequestId: 'out/request-001',
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/output-lab/requests/out%2Frequest-001/generate',
      method: 'POST',
      body: {},
    })
    expect(buildRuntimeOutputAssetsQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/output-lab/assets')
    expect(buildRuntimeOutputAssetQuery({
      runtimeInstanceId: 'value narrative/001',
      outputAssetId: 'out/asset-001',
    })).toBe('/runtime-instances/value%20narrative%2F001/output-lab/assets/out%2Fasset-001')
    expect(buildPublishRuntimeOutputAssetQuery({
      runtimeInstanceId: 'value narrative/001',
      outputAssetId: 'out/asset-001',
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/output-lab/assets/out%2Fasset-001/publish',
      method: 'POST',
      body: {},
    })
    expect(buildExportRuntimeOutputAssetQuery({
      runtimeInstanceId: 'value narrative/001',
      outputAssetId: 'out/asset-001',
      format: 'markdown',
    })).toBe('/runtime-instances/value%20narrative%2F001/output-lab/assets/out%2Fasset-001/export/MARKDOWN')
    expect(buildRuntimeEvidenceQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/evidence')
    expect(buildRuntimeIntelligenceGraphQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/intelligence-graph')
    expect(buildRuntimeIntelligenceGraphHealthQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/intelligence-graph/health')
    expect(buildRuntimeIntelligenceGraphCoverageQuery({ runtimeInstanceId: 'value narrative/001' }))
      .toBe('/runtime-instances/value%20narrative%2F001/intelligence-graph/coverage')
    expect(buildRuntimeIntelligenceGraphNodeLineageQuery({
      runtimeInstanceId: 'value narrative/001',
      nodeId: 'evidence:company/source',
    })).toBe('/runtime-instances/value%20narrative%2F001/intelligence-graph/nodes/evidence%3Acompany%2Fsource/lineage')
    expect(buildRuntimeIntelligenceGraphSectionDependenciesQuery({
      runtimeInstanceId: 'value narrative/001',
      sectionKey: 'value_drivers',
    })).toBe('/runtime-instances/value%20narrative%2F001/intelligence-graph/sections/value_drivers/dependencies')
    expect(buildRebuildRuntimeIntelligenceGraphQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
        trigger: 'EXPLICIT_REBUILD',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/intelligence-graph/rebuild',
      method: 'POST',
      body: {
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
        trigger: 'EXPLICIT_REBUILD',
      },
    })
    expect(buildMutateRuntimeStateQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        runtimePath: 'framework_state.sections.customer_problem',
        operation: 'WRITE',
        value: 'Updated problem',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/data',
      method: 'PATCH',
      body: {
        runtimePath: 'framework_state.sections.customer_problem',
        operation: 'WRITE',
        value: 'Updated problem',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })
    expect(buildExecuteRuntimeActionQuery({
      runtimeInstanceId: 'value narrative/001',
      actionKey: 'SUBMIT_FOR_REVIEW',
      customerId: 'customer/001',
      tenantId: 'tenant/001',
      body: {
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/actions/SUBMIT_FOR_REVIEW?customerId=customer%2F001&tenantId=tenant%2F001',
      method: 'POST',
      body: {
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })
    expect(buildUpdateRuntimeDiscoveryInputsQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        inputs: {
          companyName: 'Acme',
        },
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/discovery-inputs',
      method: 'PATCH',
      body: {
        inputs: {
          companyName: 'Acme',
        },
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })
    expect(buildUpdateRuntimeDiscoveryInputsQuery({
      runtimeInstanceId: 'value narrative/001', customerId: 'customer/001', tenantId: 'tenant/001',
      body: { customerSuppliedResearch: { contractVersion: 'customer-supplied-research-input.v1', rightsConfirmed: true,
        rightsReference: 'Unit-only declaration' }, documentSources: [{ fileName: 'unit.txt', contentBase64: 'dW5pdA==' }] },
    })).toEqual({ url: '/runtime-instances/value%20narrative%2F001/discovery-inputs?customerId=customer%2F001&tenantId=tenant%2F001',
      method: 'PATCH', body: { customerSuppliedResearch: { contractVersion: 'customer-supplied-research-input.v1', rightsConfirmed: true,
        rightsReference: 'Unit-only declaration' }, documentSources: [{ fileName: 'unit.txt', contentBase64: 'dW5pdA==' }] } })
    expect(buildAcceptRuntimeDiscoveryQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/discovery-acceptance',
      method: 'PATCH',
      body: {
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })
    expect(buildResetRuntimeDiscoveryQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        confirmReset: true,
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
        reason: 'USER_REQUESTED_DISCOVERY_RESET',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/discovery-reset',
      method: 'PATCH',
      body: {
        confirmReset: true,
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
        reason: 'USER_REQUESTED_DISCOVERY_RESET',
      },
    })
    expect(buildReviewRuntimeDiscoveryEvidenceQuery({
      runtimeInstanceId: 'value narrative/001',
      evidenceObjectId: 'evidence/company',
      body: {
        reviewStatus: 'REJECTED',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/discovery-evidence/evidence%2Fcompany/review',
      method: 'PATCH',
      body: {
        reviewStatus: 'REJECTED',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })
    expect(buildUpdateRuntimeSectionEvidenceQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        runtimePath: 'framework_state.sections.value_drivers',
        sectionKey: 'value_drivers',
        documentSources: [
          { fileName: 'value-notes.md', textContent: 'Value evidence.' },
        ],
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/section-evidence',
      method: 'PATCH',
      body: {
        runtimePath: 'framework_state.sections.value_drivers',
        sectionKey: 'value_drivers',
        documentSources: [
          { fileName: 'value-notes.md', textContent: 'Value evidence.' },
        ],
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })
    expect(buildReviewRuntimeSectionEvidenceQuery({
      runtimeInstanceId: 'value narrative/001',
      evidenceObjectId: 'section/evidence',
      body: {
        runtimePath: 'framework_state.sections.value_drivers',
        sectionKey: 'value_drivers',
        reviewStatus: 'ACCEPTED',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/section-evidence/section%2Fevidence/review',
      method: 'PATCH',
      body: {
        runtimePath: 'framework_state.sections.value_drivers',
        sectionKey: 'value_drivers',
        reviewStatus: 'ACCEPTED',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })
    expect(buildReviewAllRuntimeSectionEvidenceQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        runtimePath: 'framework_state.sections.value_drivers',
        sectionKey: 'value_drivers',
        reviewStatus: 'ACCEPTED',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/section-evidence/review-all',
      method: 'PATCH',
      body: {
        runtimePath: 'framework_state.sections.value_drivers',
        sectionKey: 'value_drivers',
        reviewStatus: 'ACCEPTED',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })
    expect(buildClearRuntimeSectionEvidenceQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        runtimePath: 'framework_state.sections.value_drivers',
        sectionKey: 'value_drivers',
        confirmClear: true,
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
        reason: 'USER_REQUESTED_SECTION_EVIDENCE_CLEAR',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/section-evidence/clear',
      method: 'PATCH',
      body: {
        runtimePath: 'framework_state.sections.value_drivers',
        sectionKey: 'value_drivers',
        confirmClear: true,
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
        reason: 'USER_REQUESTED_SECTION_EVIDENCE_CLEAR',
      },
    })
    expect(buildAcceptRuntimeSectionQuery({
      runtimeInstanceId: 'value narrative/001',
      body: {
        runtimePath: 'framework_state.sections.customer_problem',
        sectionKey: 'customer_problem',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })).toEqual({
      url: '/runtime-instances/value%20narrative%2F001/section-acceptance',
      method: 'PATCH',
      body: {
        runtimePath: 'framework_state.sections.customer_problem',
        sectionKey: 'customer_problem',
        expectedUpdatedAt: '2026-05-19T08:00:00.000Z',
      },
    })
  })

  it('provides and invalidates runtime instance cache tags by runtime type and id', () => {
    const listTags = getRuntimeInstanceListTags({
      data: [
        { id: 'runtime-1', runtimeInstanceKey: 'value-narrative-001' },
        { _id: 'runtime-2', runtimeInstanceKey: 'value-narrative-002' },
        { runtimeInstanceKey: 'value-narrative-003' },
      ],
    }, null, { runtimeType: 'VALUE_NARRATIVE' })

    expect(listTags).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      { type: 'RuntimeInstance', id: 'runtime-2' },
      { type: 'RuntimeInstance', id: 'value-narrative-002' },
      { type: 'RuntimeInstance', id: 'value-narrative-003' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getRuntimeInstanceListTags(undefined, null, { runtimeType: 'DEAL_ANALYSIS' }))
      .toEqual([runtimeInstanceListTag('DEAL_ANALYSIS')])
    expect(getCreateRuntimeInstanceInvalidationTags(null, null, {
      body: { runtimeType: 'VALUE_NARRATIVE' },
    })).toEqual([runtimeInstanceListTag('VALUE_NARRATIVE')])
    expect(getCreateRuntimeInstanceInvalidationTags(null, null, {
      body: { name: 'Defaulted Value Narrative' },
    })).toEqual([runtimeInstanceListTag(DEFAULT_RUNTIME_INSTANCE_TYPE)])
    expect(getCreateRuntimeRevisionInvalidationTags({
      data: {
        id: 'runtime-revision-2',
        runtimeInstanceKey: 'value-narrative-001-rev-2',
        runtimeType: 'VALUE_NARRATIVE',
      },
    }, null, { runtimeInstanceId: 'value-narrative-001' })).toEqual([
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      { type: 'RuntimeInstance', id: 'runtime-revision-2' },
      { type: 'RuntimeInstance', id: 'value-narrative-001-rev-2' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getRuntimeInstanceDetailTags({
      data: { id: 'runtime-1', runtimeInstanceKey: 'value-narrative-001' },
    }, null, { runtimeInstanceId: 'value-narrative-001' })).toEqual([
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      { type: 'RuntimeInstance', id: 'runtime-1' },
    ])
    expect(getCreateRuntimeOutcomeSessionInvalidationTags({
      data: { runtimeInstanceKey: 'value-narrative-001' },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
    ])
    expect(getSubmitRuntimeOutcomeMessageInvalidationTags({
      data: { runtimeInstanceKey: 'value-narrative-001' },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
    ])
    expect(getGenerateRuntimeOutcomeResponseInvalidationTags({
      data: { runtimeInstanceKey: 'value-narrative-001' },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
    ])
    expect(getUpdateRuntimeOutcomeSessionFromLatestTruthInvalidationTags({
      data: { runtimeInstanceKey: 'value-narrative-001' },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
    ])
    expect(getApproveRuntimeOutcomeDraftInvalidationTags({
      data: { runtimeInstanceKey: 'value-narrative-001' },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
    ])
    expect(getDiscardRuntimeOutcomeDraftInvalidationTags({
      data: { runtimeInstanceKey: 'value-narrative-001' },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
    ])
    expect(getPublishRuntimeOutcomeAssetInvalidationTags({
      data: { runtimeInstanceKey: 'value-narrative-001' },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
    ])
    expect(getRuntimeRendererTags({
      data: {
        runtimeInstance: { id: 'runtime-1', runtimeInstanceKey: 'value-narrative-001' },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
    ])
    expect(getMutateRuntimeStateInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getExecuteRuntimeActionInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getCreateRuntimeOutputRequestInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getGenerateRuntimeOutputRequestInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getPublishRuntimeOutputAssetInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getUpdateRuntimeDiscoveryInputsInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getAcceptRuntimeDiscoveryInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getResetRuntimeDiscoveryInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getReviewRuntimeDiscoveryEvidenceInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getUpdateRuntimeSectionEvidenceInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getReviewRuntimeSectionEvidenceInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getReviewAllRuntimeSectionEvidenceInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getClearRuntimeSectionEvidenceInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getAcceptRuntimeSectionInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
    expect(getRebuildRuntimeIntelligenceGraphInvalidationTags({
      data: {
        runtimeInstance: {
          id: 'runtime-1',
          runtimeInstanceKey: 'value-narrative-001',
          runtimeType: 'VALUE_NARRATIVE',
        },
      },
    }, null, { runtimeInstanceId: 'runtime-1' })).toEqual([
      { type: 'RuntimeInstance', id: 'runtime-1' },
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
  })

  it('resolves canonical runtime identity and de-duplicates cache aliases', () => {
    expect(getRuntimeInstanceId({
      id: 'runtime-1',
      _id: 'runtime-legacy-1',
      runtimeInstanceKey: 'value-narrative-001',
    })).toBe('runtime-1')
    expect(getRuntimeInstanceId({
      _id: 'runtime-legacy-1',
      runtimeInstanceKey: 'value-narrative-001',
    })).toBe('runtime-legacy-1')
    expect(getRuntimeInstanceId({
      runtimeInstanceKey: 'value-narrative-001',
    })).toBe('value-narrative-001')
    expect(getRuntimeInstanceCacheIds({
      id: 'value-narrative-001',
      _id: ' value-narrative-001 ',
      runtimeInstanceKey: 'value-narrative-001',
    })).toEqual(['value-narrative-001'])
  })

  it('does not emit duplicate list tags when canonical and alias identities match', () => {
    expect(getRuntimeInstanceListTags({
      data: [{
        id: 'value-narrative-001',
        runtimeInstanceKey: 'value-narrative-001',
      }],
    }, null, { runtimeType: 'VALUE_NARRATIVE' })).toEqual([
      { type: 'RuntimeInstance', id: 'value-narrative-001' },
      runtimeInstanceListTag('VALUE_NARRATIVE'),
    ])
  })
})

describe('SS-042 canonical provenance query contracts', () => {
  it('encodes exact scope and literal source/evidence search without dropping focus', () => {
    const scope = { runtimeInstanceId: 'revision/a', customerId: 'customer-1', tenantId: 'tenant-1' }
    const source = new URL(buildRuntimeStateSourcesQuery({ ...scope, page: 3, search: 'a.*[$]', sourceId: 's/a', sourceType: 'WEBSITE' }), 'http://localhost')
    expect(source.pathname).toBe('/runtime-instances/revision%2Fa/state/sources')
    expect(Object.fromEntries(source.searchParams)).toEqual({ customerId: 'customer-1', tenantId: 'tenant-1', page: '3', pageSize: '25', search: 'a.*[$]', sourceId: 's/a', sourceType: 'WEBSITE' })
    const evidence = new URL(buildRuntimeStateEvidenceQuery({ ...scope, sourceId: 's/a', evidenceObjectId: 'e?one', search: 'literal & needle' }), 'http://localhost')
    expect(evidence.searchParams.get('sourceId')).toBe('s/a')
    expect(evidence.searchParams.get('evidenceObjectId')).toBe('e?one')
    expect(evidence.searchParams.get('search')).toBe('literal & needle')
    expect(evidence.searchParams.get('tenantId')).toBe('tenant-1')
    expect(runtimeInstanceApi.endpoints).toHaveProperty('getRuntimeStateSources')
  })
})

it('scopes recorded configuration reads without transmitting cache session identity', () => {
 const scope = { runtimeInstanceId: 'revision/3', customerId: 'customer & one', tenantId: 'tenant/one', sessionRevision: 8 }
 const url = '/runtime-instances/revision%2F3/research-configuration?customerId=customer+%26+one&tenantId=tenant%2Fone'
 expect(buildResearchConfigurationQuery(scope)).toBe(url)
})

it('scopes explicit cancellation without sending session identity or adding retry instructions', () => {
 const body = { executionAttemptId: '12345678-1234-4123-8123-123456789abc' }
 expect(buildCancelAcquisitionRunQuery({ runtimeInstanceId: 'revision/3', customerId: 'customer & one', tenantId: 'tenant/one', runId: 'run/?', sessionRevision: 8, body }))
  .toEqual({ url: '/runtime-instances/revision%2F3/acquisition-runs/run%2F%3F/cancel?customerId=customer+%26+one&tenantId=tenant%2Fone', method: 'POST', body })
})

it('looks up one original request with scope and keeps session identity cache-only', () => {
 expect(buildAcquisitionRunsQuery({ runtimeInstanceId: 'revision/3', customerId: 'customer', tenantId: 'tenant', requestKey: 'request/key', sessionRevision: 8 }))
  .toBe('/runtime-instances/revision%2F3/acquisition-runs?customerId=customer&tenantId=tenant&requestKey=request%2Fkey')
})
