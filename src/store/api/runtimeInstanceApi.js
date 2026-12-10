/**
 * Runtime Instance API Slice
 *
 * RTK Query endpoints for customer runtime work objects.
 */

import { baseApi } from './baseApi.js'

export const DEFAULT_RUNTIME_INSTANCE_TYPE = 'VALUE_NARRATIVE'
export const RUNTIME_HEAVY_READ_OPTIONS = Object.freeze({ maxRetries: 0 })

export const handleEvidenceOriginalContent = async response => {
  if (!response.ok) return response.json()
  if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/octet-stream') {
    throw new Error('Original attachment response is unavailable.')
  }
  const auditId = response.headers.get('x-evidence-original-audit')
  if (!/^[a-f0-9]{24}$/.test(auditId || '')) throw new Error('Original download audit is unavailable.')
  return { blob: await response.blob(), auditId }
}

export const buildDownloadEvidenceOriginalQuery = ({ runtimeInstanceId, customerId, tenantId, sourceId, originalId, purpose }) => {
  const params = new URLSearchParams()
  appendParam(params, 'customerId', customerId); appendParam(params, 'tenantId', tenantId); appendParam(params, 'purpose', purpose)
  return { url: `/runtime-instances/${encodeURIComponent(runtimeInstanceId)}/discovery-sources/${encodeURIComponent(sourceId)}/originals/${encodeURIComponent(originalId)}/content?${params}`,
    method: 'GET', responseHandler: handleEvidenceOriginalContent, cache: 'no-store' }
}
export const AVAILABLE_FRAMEWORK_PACKAGE_LIST_TAGS = Object.freeze([
  { type: 'RuntimeFrameworkPackage', id: 'AVAILABLE_LIST' },
  { type: 'RuntimeFrameworkPackage', id: 'LIST' },
])

export const runtimeInstanceListTag = (runtimeType = 'ALL') => ({
  type: 'RuntimeInstance',
  id: `LIST-${String(runtimeType || 'ALL').trim().toUpperCase() || 'ALL'}`,
})

export const getRuntimeInstanceId = (runtimeInstance) =>
  runtimeInstance?.id ?? runtimeInstance?._id ?? runtimeInstance?.runtimeInstanceKey

export const getRuntimeInstanceCacheIds = (runtimeInstance) => [
  runtimeInstance?.id,
  runtimeInstance?._id,
  runtimeInstance?.runtimeInstanceKey,
]
  .map((value) => String(value ?? '').trim())
  .filter(Boolean)
  .filter((value, index, values) => values.indexOf(value) === index)

const buildRuntimeInstanceTags = (ids) =>
  ids.map((id) => ({ type: 'RuntimeInstance', id }))

const appendParam = (params, key, value) => {
  const trimmed = String(value ?? '').trim()
  if (trimmed) params.set(key, trimmed)
}

export const buildRuntimeInstanceListQuery = ({
  customerId,
  tenantId,
  runtimeType,
  q = '',
  status = '',
  lifecycleStage = '',
  page = 1,
  pageSize = 20,
}) => {
  const params = new URLSearchParams()
  appendParam(params, 'customerId', customerId)
  appendParam(params, 'tenantId', tenantId)
  appendParam(params, 'runtimeType', runtimeType)
  appendParam(params, 'q', q)
  appendParam(params, 'status', status)
  appendParam(params, 'lifecycleStage', lifecycleStage)
  params.set('page', String(page))
  params.set('pageSize', String(pageSize))

  return `/runtime-instances?${params.toString()}`
}

export const buildRuntimeInstanceActivityQuery = ({
  customerId,
  tenantId,
  runtimeType = DEFAULT_RUNTIME_INSTANCE_TYPE,
  limit = 5,
}) => {
  const params = new URLSearchParams()
  appendParam(params, 'customerId', customerId)
  appendParam(params, 'tenantId', tenantId)
  appendParam(params, 'runtimeType', runtimeType)
  params.set('limit', String(limit))
  return `/runtime-instances/activity?${params.toString()}`
}

export const buildAvailableFrameworkPackagesQuery = ({
  customerId,
  tenantId,
  frameworkKey = 'VMF',
  runtimeType = DEFAULT_RUNTIME_INSTANCE_TYPE,
  page = 1,
  pageSize = 100,
}) => {
  const params = new URLSearchParams()
  appendParam(params, 'customerId', customerId)
  appendParam(params, 'tenantId', tenantId)
  appendParam(params, 'frameworkKey', frameworkKey)
  appendParam(params, 'runtimeType', runtimeType)
  params.set('page', String(page))
  params.set('pageSize', String(pageSize))
  return `/runtime-instances/framework-packages?${params.toString()}`
}

export const getRuntimeInstanceListTags = (result, _error, { runtimeType }) =>
  result?.data
    ? [
        ...result.data
          .flatMap(getRuntimeInstanceCacheIds)
          .filter((id, index, ids) => ids.indexOf(id) === index)
          .map((id) => ({ type: 'RuntimeInstance', id })),
        runtimeInstanceListTag(runtimeType),
      ]
    : [runtimeInstanceListTag(runtimeType)]

export const buildCreateRuntimeInstanceQuery = ({ body }) => ({
  url: '/runtime-instances',
  method: 'POST',
  body,
})

export const buildCreateRuntimeRevisionQuery = ({ runtimeInstanceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/revisions`,
  method: 'POST',
  body,
})

export const getCreateRuntimeInstanceInvalidationTags = (_result, _error, { body } = {}) => [
  runtimeInstanceListTag(body?.runtimeType || DEFAULT_RUNTIME_INSTANCE_TYPE),
]

export const buildRuntimeInstanceDetailQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}`

export const buildRuntimeInstanceSummaryQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/summary?${params.toString()}`
}

const buildRuntimeStateScopeParams = ({ customerId, tenantId } = {}) => {
  const params = new URLSearchParams()
  appendParam(params, 'customerId', customerId)
  appendParam(params, 'tenantId', tenantId)
  return params
}

const appendRuntimeStateScope = (url, scope) => {
  const query = buildRuntimeStateScopeParams(scope).toString()
  return `${url}${query ? `?${query}` : ''}`
}
export const buildResearchConfigurationQuery = scope => appendRuntimeStateScope(
  `/runtime-instances/${encodeURIComponent(scope.runtimeInstanceId)}/research-configuration`, scope)
export const buildWebResearchRunsQuery = ({ runtimeInstanceId, requestKey, ...scope }) => {
  const url = appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(runtimeInstanceId)}/web-research-runs`, scope)
  return requestKey ? `${url}${url.includes('?') ? '&' : '?'}requestKey=${encodeURIComponent(requestKey)}` : url
}
export const buildWebResearchRunQuery = ({ runtimeInstanceId, runId, ...scope }) => appendRuntimeStateScope(
  `/runtime-instances/${encodeURIComponent(runtimeInstanceId)}/web-research-runs/${encodeURIComponent(runId)}`, scope)
export const buildStartWebResearchRunQuery = ({ body, ...scope }) => ({
  url: buildWebResearchRunsQuery(scope), method: 'POST', body,
})
export const buildAcquisitionRunsQuery = ({ runtimeInstanceId, customerId, tenantId, cursor, requestKey }) => {
  const params = new URLSearchParams()
  appendParam(params, 'customerId', customerId); appendParam(params, 'tenantId', tenantId)
  appendParam(params, 'cursor', cursor); appendParam(params, 'requestKey', requestKey)
  return '/runtime-instances/' + encodeURIComponent(runtimeInstanceId) + '/acquisition-runs?' + params
}
export const buildCancelAcquisitionRunQuery = ({ runtimeInstanceId, customerId, tenantId, runId, body }) => ({
  url: '/runtime-instances/' + encodeURIComponent(runtimeInstanceId) + '/acquisition-runs/' + encodeURIComponent(runId)
    + '/cancel?' + new URLSearchParams({ customerId, tenantId }), method: 'POST', body,
})

export const buildRuntimeStateBootstrapQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  const query = params.toString()
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/bootstrap${query ? `?${query}` : ''}`
}

export const buildRuntimeStateSectionSummaryQuery = ({
  runtimeInstanceId,
  sectionKey,
  customerId,
  tenantId,
  historyRevision,
}) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  if (historyRevision !== undefined) params.set('historyRevision', String(historyRevision))
  const query = params.toString()
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/sections/${encodeURIComponent(String(sectionKey ?? '').trim())}${query ? `?${query}` : ''}`
}

export const buildRuntimeStateEvidenceQuery = ({
  runtimeInstanceId,
  page = 1,
  pageSize = 25,
  reviewStatus = '',
  acceptanceState = '',
  sourceId = '',
  evidenceObjectId = '',
  search = '',
  customerId,
  tenantId,
}) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  params.set('page', String(page))
  params.set('pageSize', String(pageSize))
  appendParam(params, 'reviewStatus', reviewStatus)
  appendParam(params, 'acceptanceState', acceptanceState)
  appendParam(params, 'sourceId', sourceId)
  appendParam(params, 'evidenceObjectId', evidenceObjectId)
  appendParam(params, 'search', search)

  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/evidence?${params.toString()}`
}

export const buildRuntimeStateGraphManifestQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  const query = params.toString()
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/graph-manifest${query ? `?${query}` : ''}`
}

export const buildRuntimeStateSourcesQuery = ({ runtimeInstanceId, customerId, tenantId,
  page = 1, pageSize = 25, search = '', sourceId = '', sourceType = '' }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  params.set('page', String(page))
  params.set('pageSize', String(pageSize))
  appendParam(params, 'search', search)
  appendParam(params, 'sourceId', sourceId)
  appendParam(params, 'sourceType', sourceType)
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/sources?${params.toString()}`
}

export const buildRuntimeStateSourceSummaryQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/source-summary?${params}`
}

export const buildRuntimeStateEvidenceInventoryQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/evidence-inventory?${params}`
}

export const buildRuntimeStateDiscoveryHealthQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/discovery-health?${params}`
}

export const buildRuntimeStateLockBasisQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/lock-basis?${params}`
}

export const buildRuntimePostLockOperationalCapabilityQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/post-lock-evidence-capability?${params}`
}

export const buildSubmitRuntimePostLockEvidenceQuery = ({ runtimeInstanceId, customerId, tenantId, body }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  return { url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/post-lock-evidence?${params}`,
    method: 'POST', body }
}

export const buildRuntimePostLockEvidenceQuery = ({ runtimeInstanceId, customerId, tenantId, submissionId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/post-lock-evidence/${encodeURIComponent(String(submissionId ?? '').trim())}?${params}`
}

export const buildRuntimePostLockEvidenceListQuery = ({ runtimeInstanceId, customerId, tenantId, cursor }) => {
  const params = new URLSearchParams({ customerId, tenantId, pageSize: '5' })
  if (cursor) params.set('cursor', cursor)
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/post-lock-evidence?${params}`
}

export const buildRuntimePostLockImpactHistoryQuery = ({ runtimeInstanceId, customerId, tenantId, submissionId, afterSequence = 0 }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  params.set('afterSequence', String(afterSequence)); params.set('limit', '20')
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/post-lock-evidence/${encodeURIComponent(String(submissionId ?? '').trim())}/impact-decisions?${params}`
}

export const buildRuntimeStateContradictionHistoryQuery = ({ runtimeInstanceId, customerId, tenantId, findingId, page = 1, pageSize = 10 }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  params.set('findingId', findingId); params.set('page', page); params.set('pageSize', pageSize)
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/contradiction-history?${params}`
}

export const buildRuntimeStateFindingsQuery = ({ runtimeInstanceId, customerId, tenantId, search = '', type = 'CONTRADICTION', population = 'OPEN', sort = 'ID_ASC', page = 1, pageSize = 4 }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  Object.entries({ search, type, population, sort, page, pageSize }).forEach(([key, value]) => params.set(key, value))
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/findings?${params}`
}

export const buildRuntimeStateGraphProjectionQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  const query = params.toString()
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/graph-projection${query ? `?${query}` : ''}`
}

export const buildRuntimeStateGraphNeighbourhoodQuery = ({ runtimeInstanceId, customerId, tenantId, nodeId, evidenceObjectId, mode, graphHash, afterEdgeKey }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  if (nodeId) params.set('nodeId', nodeId)
  if (evidenceObjectId) params.set('evidenceObjectId', evidenceObjectId)
  params.set('mode', mode)
  params.set('graphHash', graphHash)
  if (afterEdgeKey) params.set('afterEdgeKey', afterEdgeKey)
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/graph-neighbourhood?${params}`
}

export const buildRuntimeStateOutcomeHandoffReadinessQuery = ({ runtimeInstanceId, customerId, tenantId }) => {
  const params = buildRuntimeStateScopeParams({ customerId, tenantId })
  const query = params.toString()
  return `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/state/outcome-handoff/readiness${query ? `?${query}` : ''}`
}

export const buildRuntimeRendererQuery = ({ runtimeInstanceId, customerId, tenantId }) =>
  appendRuntimeStateScope(
    `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/renderer`,
    { customerId, tenantId },
  )

export const buildRuntimeTruthQualityQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/truth-quality`

export const buildRuntimeOutputLabQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/output-lab`

export const buildRuntimeOutputLabReadinessQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/output-lab/readiness`

export const buildRuntimeOutputLabDefinitionsQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/output-lab/definitions`

export const buildRuntimeOutcomeStudioQuery = ({ runtimeInstanceId, customerId, tenantId }) =>
  appendRuntimeStateScope(
    `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio`,
    { customerId, tenantId },
  )

export const buildRuntimeSyntheticOutcomeRunQuery = ({ runtimeInstanceId, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/synthetic-outcome/run`, { customerId, tenantId })

export const buildRuntimeOutcomeStudioReadinessQuery = ({ runtimeInstanceId, customerId, tenantId }) =>
  appendRuntimeStateScope(
    `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/readiness`,
    { customerId, tenantId },
  )

export const buildCreateRuntimeOutcomeSessionQuery = ({ runtimeInstanceId, customerId, tenantId, body = {} }) => ({
  url: appendRuntimeStateScope(
    `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions`,
    { customerId, tenantId },
  ),
  method: 'POST',
  body,
})

export const buildRuntimeOutcomeSessionQuery = ({ runtimeInstanceId, sessionId, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }`, { customerId, tenantId })

export const buildUpdateRuntimeOutcomeSessionFromLatestTruthQuery = ({
  runtimeInstanceId,
  sessionId,
  customerId,
  tenantId,
  body = {},
}) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }/update-from-latest-truth`, { customerId, tenantId }),
  method: 'POST',
  body,
})

export const buildRuntimeOutcomeSessionAssetsQuery = ({ runtimeInstanceId, sessionId, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }/assets`, { customerId, tenantId })

export const buildRuntimeOutcomeAssetQuery = ({ runtimeInstanceId, outcomeAssetId, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/assets/${
    encodeURIComponent(String(outcomeAssetId ?? '').trim())
  }`, { customerId, tenantId })

export const buildRuntimeOutcomeAssetPreviewQuery = ({ runtimeInstanceId, outcomeAssetId, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/assets/${
    encodeURIComponent(String(outcomeAssetId ?? '').trim())
  }/preview`, { customerId, tenantId })

export const buildRuntimeOutcomeDraftPreviewQuery = ({ runtimeInstanceId, sessionId, draftId, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }/drafts/${encodeURIComponent(String(draftId ?? '').trim())}/preview`, { customerId, tenantId })

export const buildRuntimeOutcomeDraftCompareQuery = ({ runtimeInstanceId, sessionId, draftId, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }/drafts/${encodeURIComponent(String(draftId ?? '').trim())}/compare`, { customerId, tenantId })

export const buildRuntimeOutcomeAssetVersionQuery = ({
  runtimeInstanceId,
  outcomeAssetId,
  outcomeAssetVersionId,
  customerId,
  tenantId,
}) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/assets/${
    encodeURIComponent(String(outcomeAssetId ?? '').trim())
  }/versions/${encodeURIComponent(String(outcomeAssetVersionId ?? '').trim())}`, { customerId, tenantId })

export const buildApproveRuntimeOutcomeDraftQuery = ({
  runtimeInstanceId,
  sessionId,
  draftId,
  customerId,
  tenantId,
  body = {},
}) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }/drafts/${encodeURIComponent(String(draftId ?? '').trim())}/approve`, { customerId, tenantId }),
  method: 'POST',
  body,
})

export const buildReviseRuntimeOutcomeAssetQuery = ({
  runtimeInstanceId,
  sessionId,
  outcomeAssetId,
  customerId,
  tenantId,
  body = {},
}) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }/assets/${encodeURIComponent(String(outcomeAssetId ?? '').trim())}/revise`, { customerId, tenantId }),
  method: 'POST',
  body,
})

export const buildDiscardRuntimeOutcomeDraftQuery = ({
  runtimeInstanceId,
  sessionId,
  draftId,
  customerId,
  tenantId,
  expectedUpdatedAt,
}) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }/drafts/${encodeURIComponent(String(draftId ?? '').trim())}/discard`, { customerId, tenantId }),
  method: 'POST',
  body: { expectedUpdatedAt },
})

export const buildPublishRuntimeOutcomeAssetQuery = ({ runtimeInstanceId, outcomeAssetId, customerId, tenantId, body = {} }) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/assets/${
    encodeURIComponent(String(outcomeAssetId ?? '').trim())
  }/publish`, { customerId, tenantId }),
  method: 'POST',
  body,
})

export const buildExportRuntimeOutcomeAssetQuery = ({ runtimeInstanceId, outcomeAssetId, format, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/assets/${
    encodeURIComponent(String(outcomeAssetId ?? '').trim())
  }/export/${encodeURIComponent(String(format ?? '').trim().toUpperCase())}`, { customerId, tenantId })

export const buildRenderRuntimeOutcomeAssetQuery = ({ runtimeInstanceId, outcomeAssetId, format, customerId, tenantId }) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/assets/${
    encodeURIComponent(String(outcomeAssetId ?? '').trim())
  }/render/${encodeURIComponent(String(format ?? '').trim().toUpperCase())}`, { customerId, tenantId }),
  method: 'POST',
  body: {},
})

export const buildOutcomePlanningQuery = ({ runtimeInstanceId, customerId, tenantId, body }) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/planning`, { customerId, tenantId }), method: 'POST', body,
})
export const buildOutcomePlanConfirmationQuery = ({ runtimeInstanceId, customerId, tenantId, requestId, body }) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/requests/${encodeURIComponent(String(requestId ?? '').trim())}/plans`, { customerId, tenantId }), method: 'POST', body,
})
export const buildOutcomePlanRetrievalQuery = ({ runtimeInstanceId, customerId, tenantId, requestId, planId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/requests/${encodeURIComponent(String(requestId ?? '').trim())}/plans/${encodeURIComponent(String(planId ?? '').trim())}`, { customerId, tenantId })

export const buildRuntimeOutcomeAssetRenderOutputsQuery = ({ runtimeInstanceId, outcomeAssetId, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/assets/${
    encodeURIComponent(String(outcomeAssetId ?? '').trim())
  }/render-outputs`, { customerId, tenantId })

export const buildSubmitRuntimeOutcomeMessageQuery = ({ runtimeInstanceId, sessionId, customerId, tenantId, body = {} }) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }/messages`, { customerId, tenantId }),
  method: 'POST',
  body,
})

export const buildGenerateRuntimeOutcomeResponseQuery = ({
  runtimeInstanceId,
  sessionId,
  messageId,
  customerId,
  tenantId,
  body = {},
}) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/outcome-studio/sessions/${
    encodeURIComponent(String(sessionId ?? '').trim())
  }/messages/${encodeURIComponent(String(messageId ?? '').trim())}/generate-response`, { customerId, tenantId }),
  method: 'POST',
  body,
})

export const buildCreateRuntimeOutputRequestQuery = ({ runtimeInstanceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/output-lab/requests`,
  method: 'POST',
  body,
})

export const buildGenerateRuntimeOutputRequestQuery = ({ runtimeInstanceId, outputRequestId, body = {} }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/output-lab/requests/${
    encodeURIComponent(String(outputRequestId ?? '').trim())
  }/generate`,
  method: 'POST',
  body,
})

export const buildRuntimeOutputAssetsQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/output-lab/assets`

export const buildRuntimeOutputAssetQuery = ({ runtimeInstanceId, outputAssetId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/output-lab/assets/${
    encodeURIComponent(String(outputAssetId ?? '').trim())
  }`

export const buildPublishRuntimeOutputAssetQuery = ({ runtimeInstanceId, outputAssetId, body = {} }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/output-lab/assets/${
    encodeURIComponent(String(outputAssetId ?? '').trim())
  }/publish`,
  method: 'POST',
  body,
})

export const buildExportRuntimeOutputAssetQuery = ({ runtimeInstanceId, outputAssetId, format }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/output-lab/assets/${
    encodeURIComponent(String(outputAssetId ?? '').trim())
  }/export/${encodeURIComponent(String(format ?? '').trim().toUpperCase())}`

export const buildRuntimeEvidenceQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/evidence`

export const buildRuntimeIntelligenceGraphQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/intelligence-graph`

export const buildRuntimeIntelligenceGraphHealthQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/intelligence-graph/health`

export const buildRuntimeIntelligenceGraphCoverageQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/intelligence-graph/coverage`

export const buildRuntimeIntelligenceGraphNodeLineageQuery = ({ runtimeInstanceId, nodeId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/intelligence-graph/nodes/${
    encodeURIComponent(String(nodeId ?? '').trim())
  }/lineage`

export const buildRuntimeIntelligenceGraphSectionDependenciesQuery = ({ runtimeInstanceId, sectionKey }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/intelligence-graph/sections/${
    encodeURIComponent(String(sectionKey ?? '').trim())
  }/dependencies`

export const buildRebuildRuntimeIntelligenceGraphQuery = ({ runtimeInstanceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/intelligence-graph/rebuild`,
  method: 'POST',
  body,
})

export const buildMutateRuntimeStateQuery = ({ runtimeInstanceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/data`,
  method: 'PATCH',
  body,
})

export const buildUpdateRuntimeDiscoveryInputsQuery = ({ runtimeInstanceId, customerId, tenantId, body, disableAuthReplay }) => ({
  ...(disableAuthReplay ? { disableAuthReplay: true } : {}),
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/discovery-inputs`, { customerId, tenantId }),
  method: 'PATCH',
  body,
})

export const buildAcceptRuntimeDiscoveryQuery = ({ runtimeInstanceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/discovery-acceptance`,
  method: 'PATCH',
  body,
})

export const buildResetRuntimeDiscoveryQuery = ({ runtimeInstanceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/discovery-reset`,
  method: 'PATCH',
  body,
})

export const buildReviewRuntimeDiscoveryEvidenceQuery = ({ runtimeInstanceId, evidenceObjectId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/discovery-evidence/${
    encodeURIComponent(String(evidenceObjectId ?? '').trim())
  }/review`,
  method: 'PATCH',
  body,
})

export const buildRecordRuntimeSourceVerificationQuery = ({ runtimeInstanceId, sourceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/discovery-sources/${encodeURIComponent(String(sourceId ?? '').trim())}/verification`,
  method: 'PATCH', body,
})

export const buildRuntimeDiscoveryContradictionsQuery = ({ runtimeInstanceId }) =>
  `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/discovery-contradictions`

export const buildReviewCompletionQuery = ({ runtimeInstanceId, customerId, tenantId }) =>
  appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/review-completion`, { customerId, tenantId })
export const buildCompleteReviewQuery = ({ body, ...scope }) => ({ url: buildReviewCompletionQuery(scope), method: 'POST', body })

const evidencePackagePath = runtimeInstanceId => `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/evidence-package`
const neutralQualificationPath = ({ runtimeInstanceId, evidenceObjectId }) => `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/discovery-evidence/${encodeURIComponent(String(evidenceObjectId ?? '').trim())}/neutral-qualification`
export const buildEvidenceNeutralQualificationQuery = scope => appendRuntimeStateScope(neutralQualificationPath(scope), scope)
export const buildSaveEvidenceNeutralQualificationQuery = ({ body, ...scope }) => ({ url: buildEvidenceNeutralQualificationQuery(scope), method: 'PATCH', body })
export const buildEvidenceNeutralQualificationReceiptQuery = ({ receiptId, ...scope }) => appendRuntimeStateScope(`${neutralQualificationPath(scope)}/receipts/${encodeURIComponent(String(receiptId ?? '').trim())}`, scope)
export const buildEvidenceNeutralQualificationRequestQuery = ({ requestKey, ...scope }) => appendRuntimeStateScope(`${neutralQualificationPath(scope)}/requests/${encodeURIComponent(String(requestKey ?? '').trim())}`, scope)
export const buildEvidenceNeutralQualificationHistoryQuery = ({ limit = 5, cursor, ...scope }) => {
  const base = appendRuntimeStateScope(`${neutralQualificationPath(scope)}/history`, scope)
  return `${base}${base.includes('?') ? '&' : '?'}limit=${encodeURIComponent(limit)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
}
export const buildEvidencePackageQuery = ({ runtimeInstanceId, customerId, tenantId }) =>
  appendRuntimeStateScope(evidencePackagePath(runtimeInstanceId), { customerId, tenantId })
export const buildBatchReviewEvidenceQuery = ({ body, runtimeInstanceId, customerId, tenantId }) => ({
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/discovery-evidence/batch-review`, { customerId, tenantId }),
  method: 'POST', body,
})
export const buildFreezeEvidencePackageQuery = ({ body, runtimeInstanceId, customerId, tenantId }) => ({
  url: appendRuntimeStateScope(`${evidencePackagePath(runtimeInstanceId)}/freeze`, { customerId, tenantId }), method: 'POST', body,
})
export const buildSaveEvidencePackageQuery = ({ body, ...scope }) => ({ url: buildEvidencePackageQuery(scope), method: 'POST', body })
export const buildEvidencePackageReceiptQuery = ({ receiptId, runtimeInstanceId, customerId, tenantId }) =>
  appendRuntimeStateScope(`${evidencePackagePath(runtimeInstanceId)}/${encodeURIComponent(String(receiptId ?? '').trim())}`, { customerId, tenantId })

export const buildReviewRuntimeDiscoveryContradictionQuery = ({ runtimeInstanceId, contradictionId, body }) => ({
  url: `${buildRuntimeDiscoveryContradictionsQuery({ runtimeInstanceId })}/${encodeURIComponent(String(contradictionId ?? '').trim())}/review`,
  method: 'PATCH',
  body,
})

export const buildUpdateRuntimeSectionEvidenceQuery = ({ runtimeInstanceId, customerId, tenantId, body, disableAuthReplay }) => ({
  ...(disableAuthReplay ? { disableAuthReplay: true } : {}),
  url: appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/section-evidence`, { customerId, tenantId }),
  method: 'PATCH',
  body,
})

export const buildClearRuntimeSectionEvidenceQuery = ({ runtimeInstanceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/section-evidence/clear`,
  method: 'PATCH',
  body,
})

export const buildReviewRuntimeSectionEvidenceQuery = ({ runtimeInstanceId, evidenceObjectId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/section-evidence/${
    encodeURIComponent(String(evidenceObjectId ?? '').trim())
  }/review`,
  method: 'PATCH',
  body,
})

export const buildReviewAllRuntimeSectionEvidenceQuery = ({ runtimeInstanceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/section-evidence/review-all`,
  method: 'PATCH',
  body,
})

export const buildAcceptRuntimeSectionQuery = ({ runtimeInstanceId, body }) => ({
  url: `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/section-acceptance`,
  method: 'PATCH',
  body,
})

export const buildExecuteRuntimeActionQuery = ({ runtimeInstanceId, actionKey, customerId, tenantId, body, disableAuthReplay }) => ({
  ...(disableAuthReplay ? { disableAuthReplay: true } : {}),
  url: appendRuntimeStateScope(
    `/runtime-instances/${encodeURIComponent(String(runtimeInstanceId ?? '').trim())}/actions/${
      encodeURIComponent(String(actionKey ?? '').trim())
    }`,
    { customerId, tenantId },
  ),
  method: 'POST',
  body,
})

export const getRuntimeInstanceDetailTags = (result, _error, { runtimeInstanceId }) =>
  buildRuntimeInstanceTags([
    String(runtimeInstanceId ?? '').trim(),
    ...getRuntimeInstanceCacheIds(result?.data ?? result),
  ].filter(Boolean).filter((id, index, ids) => ids.indexOf(id) === index))

export const getRuntimeRendererTags = (result, _error, { runtimeInstanceId }) => {
  const runtimeInstance = result?.data?.runtimeInstance
    ?? result?.runtimeInstance
    ?? null

  return buildRuntimeInstanceTags([
    String(runtimeInstanceId ?? '').trim(),
    ...getRuntimeInstanceCacheIds(runtimeInstance),
  ].filter(Boolean).filter((id, index, ids) => ids.indexOf(id) === index))
}

export const getMutateRuntimeStateInvalidationTags = (result, _error, { runtimeInstanceId, body } = {}) => {
  const runtimeInstance = result?.data?.runtimeInstance
    ?? result?.runtimeInstance
    ?? null
  const runtimeType = runtimeInstance?.runtimeType
    ?? body?.runtimeType
    ?? DEFAULT_RUNTIME_INSTANCE_TYPE

  return [
    ...buildRuntimeInstanceTags([
      String(runtimeInstanceId ?? '').trim(),
      ...getRuntimeInstanceCacheIds(runtimeInstance),
    ].filter(Boolean).filter((id, index, ids) => ids.indexOf(id) === index)),
    runtimeInstanceListTag(runtimeType),
  ]
}

export const getCreateRuntimeRevisionInvalidationTags = (result, _error, { runtimeInstanceId } = {}) => {
  const runtimeInstance = result?.data
    ?? result?.runtimeInstance
    ?? null
  const runtimeType = runtimeInstance?.runtimeType ?? DEFAULT_RUNTIME_INSTANCE_TYPE

  return [
    ...buildRuntimeInstanceTags([
      String(runtimeInstanceId ?? '').trim(),
      ...getRuntimeInstanceCacheIds(runtimeInstance),
    ].filter(Boolean).filter((id, index, ids) => ids.indexOf(id) === index)),
    runtimeInstanceListTag(runtimeType),
  ]
}

export const getExecuteRuntimeActionInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getUpdateRuntimeDiscoveryInputsInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getAcceptRuntimeDiscoveryInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getResetRuntimeDiscoveryInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getReviewRuntimeDiscoveryEvidenceInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getAcceptRuntimeSectionInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getUpdateRuntimeSectionEvidenceInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getClearRuntimeSectionEvidenceInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getReviewRuntimeSectionEvidenceInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getReviewAllRuntimeSectionEvidenceInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getRebuildRuntimeIntelligenceGraphInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getCreateRuntimeOutcomeSessionInvalidationTags = getRuntimeInstanceDetailTags
export const getSubmitRuntimeOutcomeMessageInvalidationTags = getRuntimeInstanceDetailTags
export const getGenerateRuntimeOutcomeResponseInvalidationTags = getRuntimeInstanceDetailTags
export const getUpdateRuntimeOutcomeSessionFromLatestTruthInvalidationTags = getRuntimeInstanceDetailTags
export const getApproveRuntimeOutcomeDraftInvalidationTags = getRuntimeInstanceDetailTags
export const getReviseRuntimeOutcomeAssetInvalidationTags = getRuntimeInstanceDetailTags
export const getDiscardRuntimeOutcomeDraftInvalidationTags = getRuntimeInstanceDetailTags
export const getPublishRuntimeOutcomeAssetInvalidationTags = getRuntimeInstanceDetailTags
export const getRenderRuntimeOutcomeAssetInvalidationTags = getRuntimeInstanceDetailTags
export const getCreateRuntimeOutputRequestInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getGenerateRuntimeOutputRequestInvalidationTags = getMutateRuntimeStateInvalidationTags
export const getPublishRuntimeOutputAssetInvalidationTags = getMutateRuntimeStateInvalidationTags

export const runtimeInstanceApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listAvailableFrameworkPackages: build.query({
      query: buildAvailableFrameworkPackagesQuery,
      providesTags: AVAILABLE_FRAMEWORK_PACKAGE_LIST_TAGS,
    }),

    listRuntimeInstances: build.query({
      query: buildRuntimeInstanceListQuery,
      providesTags: getRuntimeInstanceListTags,
    }),

    listRuntimeInstanceActivity: build.query({
      query: buildRuntimeInstanceActivityQuery,
      providesTags: [runtimeInstanceListTag(DEFAULT_RUNTIME_INSTANCE_TYPE)],
    }),

    createRuntimeInstance: build.mutation({
      query: buildCreateRuntimeInstanceQuery,
      invalidatesTags: getCreateRuntimeInstanceInvalidationTags,
    }),

    createRuntimeRevision: build.mutation({
      query: buildCreateRuntimeRevisionQuery,
      invalidatesTags: getCreateRuntimeRevisionInvalidationTags,
    }),

    admitRuntimePostLockEvidence: build.mutation({
      query: buildCreateRuntimeRevisionQuery,
      // Verify the exact admission and child explicitly; do not replace the locked parent read mid-command.
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeInstance: build.query({
      query: buildRuntimeInstanceDetailQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeInstanceSummary: build.query({
      query: buildRuntimeInstanceSummaryQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeStateBootstrap: build.query({
      query: buildRuntimeStateBootstrapQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateSectionSummary: build.query({
      query: buildRuntimeStateSectionSummaryQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateEvidence: build.query({
      query: buildRuntimeStateEvidenceQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateSources: build.query({
      query: buildRuntimeStateSourcesQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateSourceSummary: build.query({
      query: buildRuntimeStateSourceSummaryQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateEvidenceInventory: build.query({
      query: buildRuntimeStateEvidenceInventoryQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateDiscoveryHealth: build.query({
      query: buildRuntimeStateDiscoveryHealthQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateLockBasis: build.query({
      query: buildRuntimeStateLockBasisQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimePostLockOperationalCapability: build.query({
      query: buildRuntimePostLockOperationalCapabilityQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    submitRuntimePostLockEvidence: build.mutation({
      query: buildSubmitRuntimePostLockEvidenceQuery,
      // Pending material does not invalidate or replace the frozen evidence basis.
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimePostLockEvidence: build.query({
      query: buildRuntimePostLockEvidenceQuery,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimePostLockEvidenceList: build.query({
      query: buildRuntimePostLockEvidenceListQuery,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimePostLockImpactHistory: build.query({
      query: buildRuntimePostLockImpactHistoryQuery,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),
    recordRuntimePostLockImpact: build.mutation({
      query: ({ body, ...args }) => ({ url: buildRuntimePostLockImpactHistoryQuery(args).replace(/&afterSequence=[^&]*&limit=20$/, ''), method: 'POST', body }),
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateContradictionHistory: build.query({
      query: buildRuntimeStateContradictionHistoryQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateFindings: build.query({
      query: buildRuntimeStateFindingsQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateGraphManifest: build.query({
      query: buildRuntimeStateGraphManifestQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateGraphProjection: build.query({
      query: buildRuntimeStateGraphProjectionQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeStateOutcomeHandoffReadiness: build.query({
      query: buildRuntimeStateOutcomeHandoffReadinessQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeRenderer: build.query({
      query: buildRuntimeRendererQuery,
      providesTags: getRuntimeRendererTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeTruthQuality: build.query({
      query: buildRuntimeTruthQualityQuery,
      providesTags: getRuntimeRendererTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeOutputLab: build.query({
      query: buildRuntimeOutputLabQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeOutputLabReadiness: build.query({
      query: buildRuntimeOutputLabReadinessQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeOutputLabDefinitions: build.query({
      query: buildRuntimeOutputLabDefinitionsQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeOutcomeStudio: build.query({
      query: buildRuntimeOutcomeStudioQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),
    getArchivedEvidencePreview: build.query({
      query: ({ runtimeInstanceId, customerId, tenantId, synthesis, handoff }) => appendRuntimeStateScope(
        `/runtime-instances/${encodeURIComponent(runtimeInstanceId)}/outcome-studio/am02-preview${handoff ? '/handoff' : synthesis ? '/synthesis' : ''}`,
        { customerId, tenantId },
      ),
    }),
    saveArchivedEvidencePreview: build.mutation({
      query: ({ runtimeInstanceId, customerId, tenantId, synthesis, handoff }) => ({
        url: appendRuntimeStateScope(
          `/runtime-instances/${encodeURIComponent(runtimeInstanceId)}/outcome-studio/am02-preview${handoff ? '/handoff' : synthesis ? '/synthesis' : ''}`,
          { customerId, tenantId },
        ),
        method: 'POST',
      }),
    }),
    getRuntimeSyntheticOutcomeRun: build.query({
      query: buildRuntimeSyntheticOutcomeRunQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getRuntimeOutcomeStudioReadiness: build.query({
      query: buildRuntimeOutcomeStudioReadinessQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    createRuntimeOutcomeSession: build.mutation({
      query: buildCreateRuntimeOutcomeSessionQuery,
      invalidatesTags: getCreateRuntimeOutcomeSessionInvalidationTags,
    }),

    getRuntimeOutcomeSession: build.query({
      query: buildRuntimeOutcomeSessionQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeOutcomeSessionAssets: build.query({
      query: buildRuntimeOutcomeSessionAssetsQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeOutcomeAsset: build.query({
      query: buildRuntimeOutcomeAssetQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeOutcomeAssetPreview: build.query({
      query: buildRuntimeOutcomeAssetPreviewQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeOutcomeDraftPreview: build.query({
      query: buildRuntimeOutcomeDraftPreviewQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeOutcomeDraftCompare: build.query({
      query: buildRuntimeOutcomeDraftCompareQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeOutcomeAssetVersion: build.query({
      query: buildRuntimeOutcomeAssetVersionQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    approveRuntimeOutcomeDraft: build.mutation({
      query: buildApproveRuntimeOutcomeDraftQuery,
      invalidatesTags: getApproveRuntimeOutcomeDraftInvalidationTags,
    }),

    reviseRuntimeOutcomeAsset: build.mutation({
      query: buildReviseRuntimeOutcomeAssetQuery,
      invalidatesTags: getReviseRuntimeOutcomeAssetInvalidationTags,
    }),

    discardRuntimeOutcomeDraft: build.mutation({
      query: buildDiscardRuntimeOutcomeDraftQuery,
      invalidatesTags: getDiscardRuntimeOutcomeDraftInvalidationTags,
    }),

    publishRuntimeOutcomeAsset: build.mutation({
      query: buildPublishRuntimeOutcomeAssetQuery,
      invalidatesTags: getPublishRuntimeOutcomeAssetInvalidationTags,
    }),

    exportRuntimeOutcomeAsset: build.query({
      query: buildExportRuntimeOutcomeAssetQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),
    planRuntimeOutcomeRequest: build.mutation({ query: buildOutcomePlanningQuery, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    confirmRuntimeOutcomeRequestPlan: build.mutation({ query: buildOutcomePlanConfirmationQuery, invalidatesTags: getRuntimeInstanceDetailTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    retrieveRuntimeOutcomeRequestPlan: build.query({ query: buildOutcomePlanRetrievalQuery, providesTags: getRuntimeInstanceDetailTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),

    renderRuntimeOutcomeAsset: build.mutation({
      query: buildRenderRuntimeOutcomeAssetQuery,
      invalidatesTags: getRenderRuntimeOutcomeAssetInvalidationTags,
    }),

    getRuntimeOutcomeAssetRenderOutputs: build.query({
      query: buildRuntimeOutcomeAssetRenderOutputsQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    submitRuntimeOutcomeMessage: build.mutation({
      query: buildSubmitRuntimeOutcomeMessageQuery,
      invalidatesTags: getSubmitRuntimeOutcomeMessageInvalidationTags,
    }),

    generateRuntimeOutcomeResponse: build.mutation({
      query: buildGenerateRuntimeOutcomeResponseQuery,
      invalidatesTags: getGenerateRuntimeOutcomeResponseInvalidationTags,
    }),

    updateRuntimeOutcomeSessionFromLatestTruth: build.mutation({
      query: buildUpdateRuntimeOutcomeSessionFromLatestTruthQuery,
      invalidatesTags: getUpdateRuntimeOutcomeSessionFromLatestTruthInvalidationTags,
    }),

    createRuntimeOutputRequest: build.mutation({
      query: buildCreateRuntimeOutputRequestQuery,
      invalidatesTags: getCreateRuntimeOutputRequestInvalidationTags,
    }),

    generateRuntimeOutputRequest: build.mutation({
      query: buildGenerateRuntimeOutputRequestQuery,
      invalidatesTags: getGenerateRuntimeOutputRequestInvalidationTags,
    }),

    getRuntimeOutputAssets: build.query({
      query: buildRuntimeOutputAssetsQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeOutputAsset: build.query({
      query: buildRuntimeOutputAssetQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    publishRuntimeOutputAsset: build.mutation({
      query: buildPublishRuntimeOutputAssetQuery,
      invalidatesTags: getPublishRuntimeOutputAssetInvalidationTags,
    }),

    exportRuntimeOutputAsset: build.query({
      query: buildExportRuntimeOutputAssetQuery,
      providesTags: getRuntimeInstanceDetailTags,
    }),

    getRuntimeEvidence: build.query({
      query: buildRuntimeEvidenceQuery,
      providesTags: getRuntimeRendererTags,
    }),

    getRuntimeIntelligenceGraph: build.query({
      query: buildRuntimeIntelligenceGraphQuery,
      providesTags: getRuntimeRendererTags,
    }),

    getRuntimeIntelligenceGraphHealth: build.query({
      query: buildRuntimeIntelligenceGraphHealthQuery,
      providesTags: getRuntimeRendererTags,
    }),

    getRuntimeIntelligenceGraphCoverage: build.query({
      query: buildRuntimeIntelligenceGraphCoverageQuery,
      providesTags: getRuntimeRendererTags,
    }),

    getRuntimeIntelligenceGraphNodeLineage: build.query({
      query: buildRuntimeIntelligenceGraphNodeLineageQuery,
      providesTags: getRuntimeRendererTags,
    }),

    getRuntimeIntelligenceGraphSectionDependencies: build.query({
      query: buildRuntimeIntelligenceGraphSectionDependenciesQuery,
      providesTags: getRuntimeRendererTags,
    }),

    mutateRuntimeState: build.mutation({
      query: buildMutateRuntimeStateQuery,
      invalidatesTags: getMutateRuntimeStateInvalidationTags,
    }),

    rebuildRuntimeIntelligenceGraph: build.mutation({
      query: buildRebuildRuntimeIntelligenceGraphQuery,
      invalidatesTags: getRebuildRuntimeIntelligenceGraphInvalidationTags,
    }),

    updateRuntimeDiscoveryInputs: build.mutation({
      query: buildUpdateRuntimeDiscoveryInputsQuery,
      invalidatesTags: getUpdateRuntimeDiscoveryInputsInvalidationTags,
    }),

    acceptRuntimeDiscovery: build.mutation({
      query: buildAcceptRuntimeDiscoveryQuery,
      invalidatesTags: getAcceptRuntimeDiscoveryInvalidationTags,
    }),

    resetRuntimeDiscovery: build.mutation({
      query: buildResetRuntimeDiscoveryQuery,
      invalidatesTags: getResetRuntimeDiscoveryInvalidationTags,
    }),

    reviewRuntimeDiscoveryEvidence: build.mutation({
      query: buildReviewRuntimeDiscoveryEvidenceQuery,
      invalidatesTags: getReviewRuntimeDiscoveryEvidenceInvalidationTags,
    }),
    recordRuntimeSourceVerification: build.mutation({
      query: buildRecordRuntimeSourceVerificationQuery,
      invalidatesTags: getReviewRuntimeDiscoveryEvidenceInvalidationTags,
    }),

    getRuntimeDiscoveryContradictions: build.query({
      query: buildRuntimeDiscoveryContradictionsQuery,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
      providesTags: getRuntimeRendererTags,
    }),

    getRuntimeStateGraphNeighbourhood: build.query({
      query: buildRuntimeStateGraphNeighbourhoodQuery,
      providesTags: getRuntimeInstanceDetailTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    startWebResearchRun: build.mutation({
      query: buildStartWebResearchRunQuery,
      invalidatesTags: getMutateRuntimeStateInvalidationTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),
    getWebResearchRuns: build.query({
      query: buildWebResearchRunsQuery,
      providesTags: getRuntimeRendererTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),
    getWebResearchRun: build.query({
      query: buildWebResearchRunQuery,
      providesTags: getRuntimeRendererTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),
    getDocumentUploadPolicy: build.query({
      query: scope => appendRuntimeStateScope(`/runtime-instances/${encodeURIComponent(scope.runtimeInstanceId)}/document-upload-policy`, scope),
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),
    getAcquisitionRuns: build.query({
      query: buildAcquisitionRunsQuery,
      providesTags: getRuntimeRendererTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),
    getResearchConfiguration: build.query({
      query: buildResearchConfigurationQuery,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),
    cancelAcquisitionRun: build.mutation({ query: buildCancelAcquisitionRunQuery, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    getEvidenceOriginal: build.query({
      query: ({ runtimeInstanceId, customerId, tenantId, sourceId, originalId, purpose }) => {
        const params = new URLSearchParams()
        appendParam(params, 'customerId', customerId); appendParam(params, 'tenantId', tenantId)
        appendParam(params, 'purpose', purpose)
        return `/runtime-instances/${encodeURIComponent(runtimeInstanceId)}/discovery-sources/${encodeURIComponent(sourceId)}/originals/${encodeURIComponent(originalId)}?${params}`
      },
      providesTags: getRuntimeRendererTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),
    downloadEvidenceOriginal: build.mutation({
      query: buildDownloadEvidenceOriginalQuery,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),
    getAcquisitionRun: build.query({
      query: ({ runtimeInstanceId, customerId, tenantId, runId, requestKey }) => {
        const params = new URLSearchParams()
        appendParam(params, 'customerId', customerId); appendParam(params, 'tenantId', tenantId)
        appendParam(params, 'requestKey', requestKey)
        return `/runtime-instances/${encodeURIComponent(runtimeInstanceId)}/acquisition-runs/${encodeURIComponent(runId)}?${params}`
      },
      providesTags: getRuntimeRendererTags,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
    }),

    getReviewCompletion: build.query({
      query: buildReviewCompletionQuery,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
      providesTags: getRuntimeRendererTags,
    }),
    getEvidencePackage: build.query({ query: buildEvidencePackageQuery, providesTags: getRuntimeRendererTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    getEvidenceNeutralQualification: build.query({ query: buildEvidenceNeutralQualificationQuery, providesTags: getRuntimeRendererTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    getEvidenceNeutralQualificationReceipt: build.query({ query: buildEvidenceNeutralQualificationReceiptQuery, providesTags: getRuntimeRendererTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    getEvidenceNeutralQualificationRequest: build.query({ query: buildEvidenceNeutralQualificationRequestQuery, providesTags: getRuntimeRendererTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    getEvidenceNeutralQualificationHistory: build.query({ query: buildEvidenceNeutralQualificationHistoryQuery, providesTags: getRuntimeRendererTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    // The inspection verifies its exact receipt/current/history readback before
    // explicitly refreshing related workspace reads. Early invalidation would
    // unmount that inspection during its own save.
    saveEvidenceNeutralQualification: build.mutation({ query: buildSaveEvidenceNeutralQualificationQuery, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    getEvidencePackageReceipt: build.query({ query: buildEvidencePackageReceiptQuery, providesTags: getRuntimeRendererTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    batchReviewEvidence: build.mutation({ query: buildBatchReviewEvidenceQuery, invalidatesTags: getMutateRuntimeStateInvalidationTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    freezeEvidencePackage: build.mutation({ query: buildFreezeEvidencePackageQuery, invalidatesTags: getMutateRuntimeStateInvalidationTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    saveEvidencePackage: build.mutation({ query: buildSaveEvidencePackageQuery, invalidatesTags: getMutateRuntimeStateInvalidationTags, extraOptions: RUNTIME_HEAVY_READ_OPTIONS }),
    completeReview: build.mutation({
      query: buildCompleteReviewQuery,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
      invalidatesTags: getMutateRuntimeStateInvalidationTags,
    }),

    reviewRuntimeDiscoveryContradiction: build.mutation({
      query: buildReviewRuntimeDiscoveryContradictionQuery,
      extraOptions: RUNTIME_HEAVY_READ_OPTIONS,
      invalidatesTags: getMutateRuntimeStateInvalidationTags,
    }),

    updateRuntimeSectionEvidence: build.mutation({
      query: buildUpdateRuntimeSectionEvidenceQuery,
      invalidatesTags: getUpdateRuntimeSectionEvidenceInvalidationTags,
    }),

    clearRuntimeSectionEvidence: build.mutation({
      query: buildClearRuntimeSectionEvidenceQuery,
      invalidatesTags: getClearRuntimeSectionEvidenceInvalidationTags,
    }),

    reviewRuntimeSectionEvidence: build.mutation({
      query: buildReviewRuntimeSectionEvidenceQuery,
      invalidatesTags: getReviewRuntimeSectionEvidenceInvalidationTags,
    }),

    reviewAllRuntimeSectionEvidence: build.mutation({
      query: buildReviewAllRuntimeSectionEvidenceQuery,
      invalidatesTags: getReviewAllRuntimeSectionEvidenceInvalidationTags,
    }),

    acceptRuntimeSection: build.mutation({
      query: buildAcceptRuntimeSectionQuery,
      invalidatesTags: getAcceptRuntimeSectionInvalidationTags,
    }),

    executeRuntimeAction: build.mutation({
      query: buildExecuteRuntimeActionQuery,
      invalidatesTags: getExecuteRuntimeActionInvalidationTags,
    }),
  }),
  overrideExisting: false,
})

export const {
  useStartWebResearchRunMutation,
  useGetWebResearchRunsQuery,
  useGetWebResearchRunQuery,
  useGetAcquisitionRunsQuery,
  useGetDocumentUploadPolicyQuery,
  useLazyGetAcquisitionRunsQuery,
  useLazyGetAcquisitionRunQuery,
  useGetResearchConfigurationQuery,
  useCancelAcquisitionRunMutation,
  useGetAcquisitionRunQuery,
  useGetEvidenceOriginalQuery,
  useDownloadEvidenceOriginalMutation,
  usePlanRuntimeOutcomeRequestMutation,
  useConfirmRuntimeOutcomeRequestPlanMutation,
  useLazyRetrieveRuntimeOutcomeRequestPlanQuery,
  useListAvailableFrameworkPackagesQuery,
  useListRuntimeInstancesQuery,
  useLazyListRuntimeInstancesQuery,
  useListRuntimeInstanceActivityQuery,
  useCreateRuntimeInstanceMutation,
  useCreateRuntimeRevisionMutation,
  useAdmitRuntimePostLockEvidenceMutation,
  useGetRuntimeInstanceQuery,
  useGetRuntimeInstanceSummaryQuery,
  useGetRuntimeStateBootstrapQuery,
  useGetRuntimeStateSectionSummaryQuery,
  useGetRuntimeStateEvidenceQuery,
  useGetRuntimeStateSourcesQuery,
  useGetRuntimeStateSourceSummaryQuery,
  useGetRuntimeStateEvidenceInventoryQuery,
  useGetRuntimeStateGraphManifestQuery,
  useGetRuntimeStateDiscoveryHealthQuery,
  useGetRuntimeStateLockBasisQuery,
  useGetRuntimePostLockOperationalCapabilityQuery,
  useSubmitRuntimePostLockEvidenceMutation,
  useLazyGetRuntimePostLockEvidenceQuery,
  useGetRuntimePostLockEvidenceQuery,
  useGetRuntimePostLockEvidenceListQuery,
  useGetRuntimePostLockImpactHistoryQuery,
  useLazyGetRuntimePostLockImpactHistoryQuery,
  useRecordRuntimePostLockImpactMutation,
  useGetRuntimeStateContradictionHistoryQuery,
  useGetRuntimeStateFindingsQuery,
  useGetRuntimeStateGraphProjectionQuery,
  useGetRuntimeStateGraphNeighbourhoodQuery,
  useGetRuntimeStateOutcomeHandoffReadinessQuery,
  useGetRuntimeEvidenceQuery,
  useGetRuntimeOutputAssetQuery,
  useGetRuntimeOutputAssetsQuery,
  useGetRuntimeOutputLabQuery,
  useGetRuntimeOutputLabDefinitionsQuery,
  useGetRuntimeOutputLabReadinessQuery,
  useGetRuntimeOutcomeStudioQuery,
  useGetArchivedEvidencePreviewQuery,
  useSaveArchivedEvidencePreviewMutation,
  useGetRuntimeSyntheticOutcomeRunQuery,
  useGetRuntimeOutcomeStudioReadinessQuery,
  useGetRuntimeOutcomeSessionQuery,
  useLazyGetRuntimeOutcomeSessionQuery,
  useGetRuntimeOutcomeSessionAssetsQuery,
  useGetRuntimeOutcomeAssetQuery,
  useLazyGetRuntimeOutcomeAssetQuery,
  useLazyGetRuntimeOutcomeAssetPreviewQuery,
  useLazyGetRuntimeOutcomeDraftPreviewQuery,
  useLazyGetRuntimeOutcomeDraftCompareQuery,
  useGetRuntimeOutcomeAssetVersionQuery,
  useApproveRuntimeOutcomeDraftMutation,
  useReviseRuntimeOutcomeAssetMutation,
  useDiscardRuntimeOutcomeDraftMutation,
  usePublishRuntimeOutcomeAssetMutation,
  useLazyExportRuntimeOutcomeAssetQuery,
  useRenderRuntimeOutcomeAssetMutation,
  useGetRuntimeOutcomeAssetRenderOutputsQuery,
  useCreateRuntimeOutcomeSessionMutation,
  useSubmitRuntimeOutcomeMessageMutation,
  useGenerateRuntimeOutcomeResponseMutation,
  useUpdateRuntimeOutcomeSessionFromLatestTruthMutation,
  useGetRuntimeTruthQualityQuery,
  useGetRuntimeIntelligenceGraphQuery,
  useGetRuntimeIntelligenceGraphCoverageQuery,
  useGetRuntimeIntelligenceGraphHealthQuery,
  useGetRuntimeIntelligenceGraphNodeLineageQuery,
  useGetRuntimeIntelligenceGraphSectionDependenciesQuery,
  useGetRuntimeRendererQuery,
  useCreateRuntimeOutputRequestMutation,
  useGenerateRuntimeOutputRequestMutation,
  useLazyExportRuntimeOutputAssetQuery,
  usePublishRuntimeOutputAssetMutation,
  useMutateRuntimeStateMutation,
  useRebuildRuntimeIntelligenceGraphMutation,
  useAcceptRuntimeDiscoveryMutation,
  useAcceptRuntimeSectionMutation,
  useClearRuntimeSectionEvidenceMutation,
  useResetRuntimeDiscoveryMutation,
  useReviewRuntimeDiscoveryEvidenceMutation,
  useRecordRuntimeSourceVerificationMutation,
  useGetRuntimeDiscoveryContradictionsQuery,
  useGetReviewCompletionQuery,
  useGetEvidencePackageQuery,
  useLazyGetEvidencePackageQuery,
  useGetEvidenceNeutralQualificationQuery,
  useSaveEvidenceNeutralQualificationMutation,
  useLazyGetEvidenceNeutralQualificationReceiptQuery,
  useLazyGetEvidenceNeutralQualificationRequestQuery,
  useGetEvidenceNeutralQualificationHistoryQuery,
  useLazyGetEvidencePackageReceiptQuery,
  useBatchReviewEvidenceMutation,
  useFreezeEvidencePackageMutation,
  useSaveEvidencePackageMutation,
  useCompleteReviewMutation,
  useReviewRuntimeDiscoveryContradictionMutation,
  useReviewRuntimeSectionEvidenceMutation,
  useReviewAllRuntimeSectionEvidenceMutation,
  useUpdateRuntimeSectionEvidenceMutation,
  useUpdateRuntimeDiscoveryInputsMutation,
  useExecuteRuntimeActionMutation,
} = runtimeInstanceApi
