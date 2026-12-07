import { renderSafeMarkdown } from '../../utils/safeMarkdown.jsx'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  MdArrowBack,
  MdCheck,
  MdCheckCircle,
  MdClose,
  MdDeleteOutline,
  MdDownload,
  MdOutlineArticle,
  MdPlayArrow,
  MdPublish,
  MdRefresh,
  MdVisibility,
} from 'react-icons/md'
import { Link } from '../../components/Link'
import { Button, ButtonGroup } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { ErrorSupportPanel } from '../../components/ErrorSupportPanel'
import { Spinner } from '../../components/Spinner'
import { Status } from '../../components/Status'
import { TabView } from '../../components/TabView'
import { Textarea } from '../../components/Textarea'
import { Select } from '../../components/Select'
import { useToaster } from '../../components/Toaster'
import { useTenantContext } from '../../hooks/useTenantContext.js'
import { getSessionRevision, subscribeToSession } from '../../utils/tokenStorage.js'
import {
  usePlanRuntimeOutcomeRequestMutation,
  useConfirmRuntimeOutcomeRequestPlanMutation,
  useCreateRuntimeOutcomeSessionMutation,
  useLazyRetrieveRuntimeOutcomeRequestPlanQuery,
  useApproveRuntimeOutcomeDraftMutation,
  useDiscardRuntimeOutcomeDraftMutation,
  useGenerateRuntimeOutcomeResponseMutation,
  useGetRuntimeOutcomeAssetRenderOutputsQuery,
  useGetRuntimeOutcomeStudioQuery,
  useGetRuntimeOutcomeStudioReadinessQuery,
  useGetRuntimeOutcomeSessionQuery,
  useLazyExportRuntimeOutcomeAssetQuery,
  useLazyGetRuntimeOutcomeSessionQuery,
  useLazyGetRuntimeOutcomeAssetPreviewQuery,
  useLazyGetRuntimeOutcomeDraftCompareQuery,
  useLazyGetRuntimeOutcomeAssetQuery,
  useLazyGetRuntimeOutcomeDraftPreviewQuery,
  usePublishRuntimeOutcomeAssetMutation,
  useRenderRuntimeOutcomeAssetMutation,
  useSubmitRuntimeOutcomeMessageMutation,
  useUpdateRuntimeOutcomeSessionFromLatestTruthMutation,
} from '../../store/api/runtimeInstanceApi.js'
import { formatDateTime } from '../../utils/dateTime.js'
import { normalizeError, stripRequestReference } from '../../utils/errors.js'
import {
  formatRuntimeTokenLabel,
  getOutcomeStudioReturnTarget,
} from '../../utils/runtimeWorkspace.js'
import './OutcomeStudioWorkspace.css'
import DuplicateOutcomeDialog from './DuplicateOutcomeDialog.jsx'
import ControlledOutcomePanel from './ControlledOutcomePanel.jsx'
import PrivateDocxPreviewPanel from './PrivateDocxPreviewPanel.jsx'
import { controlledOutcomeRuntimeId } from './controlledOutcomeModel.js'

const EMPTY_ARRAY = Object.freeze([])
const DOWNLOAD_CLEANUP_DELAY_MS = 1000
const REQUEST_HISTORY_PREVIEW_LIMIT = 5
const OUTPUT_CONTRACT_CLARIFICATION_CODE = 'OUTCOME_OUTPUT_CONTRACT_CLARIFICATION_REQUIRED'
const normalizeRequestText = (value) => String(value || '').trim().replace(/\s+/g, ' ')
const formatPlanningIntentValue = (value) => {
  if (Array.isArray(value)) return value.map((entry) => formatPlanningIntentValue(entry)).join('; ')
  if (value && typeof value === 'object') {
    const label = value.label || value.name || value.schemaKey || value.packKey || value.key
    const version = [value.semanticVersion, value.version].find((candidate) => (
      typeof candidate === 'string' && /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(candidate)
    ))
    return [label, version && `Version ${version}`].filter(Boolean).join(' · ') || 'Not specified'
  }
  return value || 'Not specified'
}
const planningIntentSummary = (intent = {}) => {
  const resolutionBasis = intent.resolutionBasis && typeof intent.resolutionBasis === 'object'
    ? intent.resolutionBasis
    : {}
  const rows = [
    ['Original request', intent.originalRequest],
    ['Output type', [intent.outputTypeLabel, intent.requestedOutputTypeKey].filter(Boolean).join(' · ')],
    ['Output type basis', resolutionBasis.requestedOutputTypeKey],
    ['Audience', intent.audience],
    ['Audience basis', resolutionBasis.audience],
    ['Decision purpose', intent.decisionPurpose],
    ['Decision purpose basis', resolutionBasis.decisionPurpose],
    ['Evidence source', intent.evidenceSource],
    ['Evidence source basis', resolutionBasis.evidenceSource],
    ['Constraints', intent.constraints],
    ['Constraints basis', resolutionBasis.constraints],
    ['Format', intent.format],
    ['Format basis', resolutionBasis.format],
    ['Channel', intent.channel],
    ['Channel basis', resolutionBasis.channel],
    ['Selected schema', intent.selectedSchema || intent.outputSchema],
    ['Knowledge Packs', intent.knowledgePackSummary || intent.selectedKnowledgePacks || intent.knowledgePacks],
  ]
  return rows.filter(([, value]) => (
    Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && value !== ''
  )).map(([label, value]) => [label, label.endsWith(' basis') || ['Format', 'Channel'].includes(label)
    ? formatRuntimeTokenLabel(value)
    : value])
}

const isExactClarificationReceipt = (receipt, requestId) => Boolean(
  receipt
  && String(receipt.contractVersion || '').trim()
  && token(receipt.stageKey) === 'CLARIFICATION'
  && token(receipt.status) === 'PASSED'
  && String(receipt.receiptId || '').trim()
  && String(receipt.requestId || '').trim() === String(requestId || '').trim()
  && String(receipt.requestHash || '').trim()
  && String(receipt.intentFingerprint || '').trim()
  && String(receipt.handoffFingerprint || '').trim()
  && String(receipt.confirmedBy || '').trim()
  && String(receipt.executedAt || '').trim()
)

const clarificationReceiptCandidates = ({ planning, session, governanceEvidence } = {}) => {
  if (planning) return [[planning.plan?.clarificationReceipt, planning.requestId]].filter(([receipt]) => receipt)
  const sessionRequestId = session?.requestId
    || session?.contextBindings?.requestId
    || session?.contextBindings?.outcomeRequestId
  const governanceRequestId = governanceEvidence?.requestId
    || governanceEvidence?.clarificationReceipt?.requestId
  return [
    [planning?.plan?.clarificationReceipt, planning?.requestId],
    [session?.clarificationReceipt, sessionRequestId],
    [session?.contextBindings?.clarificationReceipt, sessionRequestId],
    [governanceEvidence?.clarificationReceipt, governanceRequestId],
  ].filter(([receipt]) => receipt)
}

const exactClarificationReceipt = (context) => clarificationReceiptCandidates(context)
  .find(([receipt, requestId]) => isExactClarificationReceipt(receipt, requestId))?.[0] || null

const isValidPlanningResponse = (result, action) => {
  const status = token(result?.status)
  const executionStatus = token(result?.execution?.status)
  const validExecution = (
    (executionStatus === 'READY' && result?.execution?.canExecute === true)
    || (executionStatus === 'BLOCKED' && result?.execution?.canExecute === false)
  )
  if (!String(result?.continuation || '').trim() || !String(result?.requestId || '').trim() || !validExecution) return false
  if (['CONFIRM', 'RETRIEVE'].includes(action) && status !== 'SAVED') return false

  if (status === 'BLOCKED') {
    return ['ANSWER', 'RE_RESOLVE'].includes(action) && executionStatus === 'BLOCKED'
      && result.execution.canExecute === false && (result.plan === undefined || result.plan === null)
      && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(result.requestId)
      && typeof result.continuation === 'string' && result.continuation.length <= 32768
      && Array.isArray(result.blockers) && result.blockers.length > 0 && result.blockers.length <= 20
      && new Set(result.blockers).size === result.blockers.length
      && result.blockers.every((code) => typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,95}$/.test(code))
  }

  if (status === 'CLARIFICATION_REQUIRED') {
    return executionStatus === 'BLOCKED' && Boolean(String(result.question || '').trim())
  }
  if (status === 'CONFIRMATION_REQUIRED') {
    const intent = result.intent
    return executionStatus === 'BLOCKED'
      && intent && typeof intent === 'object'
      && Boolean(String(intent.originalRequest || '').trim())
      && Boolean(String(intent.requestedOutputTypeKey || '').trim())
      && Array.isArray(intent.audience) && intent.audience.length > 0
      && Boolean(String(intent.decisionPurpose || '').trim())
      && Boolean(String(intent.evidenceSource || '').trim())
      && Boolean(String(intent.format || '').trim())
      && Array.isArray(intent.missingRequiredFields) && intent.missingRequiredFields.length === 0
  }
  if (status === 'SAVED') {
    return Boolean(String(result?.plan?.planId || '').trim())
      && isExactClarificationReceipt(result?.plan?.clarificationReceipt, result.requestId)
  }
  return false
}
const GOVERNED_RENDER_FORMATS = new Set(['MARKDOWN', 'HTML', 'DOCX', 'PDF', 'PPTX'])

const payload = (response) => response?.data ?? response ?? null
const token = (value) => String(value || '').trim().toUpperCase()
const idOf = (record, keys) => {
  const value = keys
    .map((key) => record?.[key])
    .find((candidate) => candidate !== null && candidate !== undefined)
  return String(value ?? '').trim()
}
const sessionIdOf = (session) => idOf(session, ['sessionId', 'id', '_id'])
const draftIdOf = (draft) => idOf(draft, ['draftId', 'id', '_id'])
const assetIdOf = (asset) => idOf(asset, ['outcomeAssetId', 'assetId', 'id', '_id'])
const isUserRequestMessage = (message) => token(message?.role) !== 'ASSISTANT'

const informationCurrentnessOf = (record) => token(
  record?.informationStatus?.currentness
  || record?.informationStatus?.status
  || record?.truthSignature?.currentness
  || record?.truthSignature?.status
  || 'UNKNOWN',
)

const isInformationCurrent = (record) => informationCurrentnessOf(record) === 'CURRENT'
const approvalReadinessOf = (draft) => draft?.approvalReadiness || null
const isExecutionApprovalReady = (draft) => {
  const readiness = approvalReadinessOf(draft)
  return readiness?.contractVersion === 'outcome-studio.execution-approval-readiness.v2'
    && token(readiness.status) === 'PASSED'
    && readiness.approvalAvailable === true
}

const activeSessionFrom = (studio) => {
  const sessions = Array.isArray(studio?.sessions) ? studio.sessions : EMPTY_ARRAY
  return sessions.find((session) => token(session?.status) === 'ACTIVE') || null
}

const buildDraftRows = (drafts, { sessionInformationCurrent }) => drafts.map((draft, index) => {
  const draftId = draftIdOf(draft)
  const informationCurrentness = informationCurrentnessOf(draft)
  const approvalReadiness = approvalReadinessOf(draft)
  const approvalDisabledReason = !draftId
    ? 'Approval is unavailable until the draft has been persisted.'
    : !isExecutionApprovalReady(draft)
      ? approvalReadiness?.message || 'Approval is blocked until all required execution evidence passes for this exact draft version.'
      : draft.approvalAvailable === false
        ? 'Approval is not available for this draft.'
      : !sessionInformationCurrent || informationCurrentness !== 'CURRENT'
        ? 'Approval is blocked until the draft uses current verified business information.'
        : ''
  const previewDisabledReason = !draftId
    ? 'Preview is unavailable until the draft has been persisted.'
    : draft.contentReview?.result && token(draft.contentReview.result) !== 'ALLOW'
      ? 'Preview is unavailable until the draft passes content review.'
      : !sessionInformationCurrent || informationCurrentness !== 'CURRENT'
        ? 'Preview is blocked until the draft uses current verified business information.'
        : ''

  return {
    approvalDisabledReason,
    draft,
    draftId,
    informationCurrentness,
    key: draftId || `unpersisted-draft-${index}`,
    previewDisabledReason,
    readyToApprove: !approvalDisabledReason,
  }
})

const statusVariant = (value) => {
  const normalized = token(value)
  if (['READY', 'CURRENT', 'BOUND', 'RECORDED', 'ACTIVE', 'APPROVED', 'PUBLISHED', 'PASSED', 'RESPONSE_READY', 'RESPONSE_GENERATED'].includes(normalized)) return 'success'
  if (['BLOCKED', 'FAILED', 'ERROR', 'STALE', 'OBSOLETE', 'NOT_RECORDED', 'MISSING'].includes(normalized)) return 'error'
  if (['PENDING', 'PENDING_RESPONSE', 'DRAFT', 'READY_WITH_GAPS', 'OUT_OF_DATE', 'IN_PROGRESS', 'BOUNDED_FIXTURE'].includes(normalized)) return 'warning'
  return 'neutral'
}

const isStagePassed = (status) => token(status) === 'PASSED'
const isExecutionPassed = (status) => token(status) === 'PASSED'
const isEvidenceInputPassed = (status) => statusVariant(status) === 'success'
const sourceContextLabelOf = (sourceOutput) => token(sourceOutput?.sourceType) === 'FRAMEWORK_HANDOFF'
  ? 'Locked Framework Runtime handoff'
  : sourceOutput?.outputAssetId
    ? 'Governed source asset'
    : 'Not recorded'
const compareBlockerOf = (error) => (
  normalizeError(error)?.details?.blockerReason
  || (error?.data?.error?.state?.compareAvailable === false ? 'OUTCOME_DRAFT_PREVIOUS_ITERATION_MISSING' : '')
  || ''
)

const OUTCOME_PROVIDER_SAFE_CONTEXT_STAGE_LABELS = Object.freeze({
  REQUEST: 'request preparation',
  TRUTH: 'verified information',
  KNOWLEDGE_SELECTION: 'knowledge selection',
  KNOWLEDGE_VERSION: 'knowledge version lookup',
  GUIDANCE: 'guidance preparation',
  SAFE_CONTEXT: 'safe-context validation',
})

const OUTCOME_PROVIDER_SAFE_CONTEXT_CODE_MESSAGES = Object.freeze({
  REQUEST_INVALID: 'the request could not be validated',
  TRUTH_UNUSABLE: 'the verified information could not be used',
  KNOWLEDGE_SELECTION_INVALID: 'the selected guidance could not be validated',
  KNOWLEDGE_VERSION_UNAVAILABLE: 'a selected guidance version was unavailable',
  GUIDANCE_NOT_USABLE: 'the selected guidance could not be used safely',
  REQUIRED_GUIDANCE_UNAVAILABLE: 'required guidance was not available',
  GUIDANCE_CONTENT_REJECTED: 'selected guidance content was rejected by the safety checks',
  SAFE_CONTEXT_VALIDATION_FAILED: 'the safe context did not pass validation',
})

const providerSafeContextDiagnosticMessage = (diagnostic) => {
  if (!diagnostic || typeof diagnostic !== 'object') return ''
  const stage = OUTCOME_PROVIDER_SAFE_CONTEXT_STAGE_LABELS[diagnostic.failureStage]
  const reason = OUTCOME_PROVIDER_SAFE_CONTEXT_CODE_MESSAGES[diagnostic.diagnosticCode]
  if (!stage || !reason) return ''
  return ` Diagnostic: ${stage}; ${reason}.`
}

const executionCheckDetails = (check = {}) => [
  check.providerKey,
  check.model,
  check.configurationVersion,
  check.schemaName && `Schema ${check.schemaName}${check.schemaVersion ? ` v${check.schemaVersion}` : ''}`,
  check.strict === true ? 'Strict' : '',
  check.requestId && `Request ${check.requestId}`,
  check.responseId && `Response ${check.responseId}`,
  Number(check.latencyMs) > 0 ? `${Number(check.latencyMs)} ms` : '',
].filter(Boolean).join(' · ')

const OUTCOME_STUDIO_STAGE_LABELS = Object.freeze({
  CLARIFICATION: 'Clarification',
  GUARDRAILS: 'Guardrails',
  VALIDATION: 'Validation',
  OUTCOME_READINESS: 'Outcome readiness',
})

const OUTCOME_STUDIO_STAGE_STATUS_LABELS = Object.freeze({
  PENDING: 'Pending',
  IN_PROGRESS: 'In progress',
  PASSED: 'Passed',
  BLOCKED: 'Blocked',
  BOUNDED_FIXTURE: 'Bounded fixture',
})

const isBoundedFixture = (readiness = {}) => [
  readiness?.evidenceMode,
  readiness?.sourceMode,
  readiness?.reasoningChain?.mode,
  readiness?.truthBinding?.mode,
].some((value) => token(value).includes('FIXTURE'))

const firstReadinessBlocker = (readiness = {}) => {
  const blocker = Array.isArray(readiness.blockers) ? readiness.blockers[0] : null
  return String(blocker?.message || blocker?.code || '').trim()
}

const firstBlockedSafetyGate = (readiness = {}) => {
  const gates = Array.isArray(readiness?.safetyGates?.gates) ? readiness.safetyGates.gates : EMPTY_ARRAY
  return gates.find((gate) => token(gate?.status) === 'BLOCKED')
    || gates.find((gate) => token(gate?.status) !== 'PASSED') || null
}

const safetyChecksPassed = (readiness) => Array.isArray(readiness?.safetyGates?.gates)
  && readiness.safetyGates.gates.length > 0
  && readiness.safetyGates.gates.every((gate) => token(gate?.status) === 'PASSED')

const EXECUTION_BLOCKER_MESSAGES = Object.freeze({
  PROVIDER_UNAVAILABLE: 'Draft generation is blocked because the drafting service is unavailable.',
  DRAFTING_SERVICE_UNAVAILABLE: 'Draft generation is blocked because the drafting service is unavailable.',
  KNOWLEDGE_PACK_RESOLUTION_NOT_RECORDED: 'Draft generation is blocked until Knowledge Pack resolution is recorded.',
  SAFETY_EXECUTION_RECEIPT_MISSING: 'Draft generation is blocked until the safety execution receipt is recorded.',
  FRAMEWORK_HANDOFF_NOT_CURRENT: 'Draft generation is blocked until the Framework handoff is current.',
  INFORMATION_NOT_CURRENT: 'Draft generation is blocked until the session uses current verified business information.',
  CLARIFICATION_RECEIPT_MISSING: 'Draft generation is blocked until the Clarification receipt is recorded.',
})

const blockerMessageOf = (blocker) => {
  if (!blocker) return ''
  if (typeof blocker === 'string') return EXECUTION_BLOCKER_MESSAGES[token(blocker)] || ''
  return String(blocker.message || EXECUTION_BLOCKER_MESSAGES[token(blocker.code)] || '').trim()
}

const assessedSectionDeficit = (evidence) => !evidence.clarification?.errors?.length
  && Array.isArray(evidence.sectionLedger)
  && evidence.sectionLedger.some((section) => section.required
    && ['UNRESOLVED', 'PARTIAL', 'METADATA_ONLY'].includes(section.status))

const evidenceReadinessReview = (evidence) => String(evidence.clarification?.firstBoundary || '').includes('SECTION_REFERENCE_UNRESOLVED')
  ? 'Some governed section references do not resolve to current evidence. Review these references and required section support before re-resolving this request.'
  : String(evidence.clarification?.firstBoundary || '').startsWith('sourceSnapshot.')
  ? 'The governed evidence snapshot could not be read completely. Section sufficiency has not been assessed. Ask a workspace administrator to review evidence readiness before re-resolving this request.'
  : 'The governed evidence and output bindings could not be verified for generation. Ask a workspace administrator to review readiness before re-resolving this request.'

const blockedPlanningReason = (code) => {
  if (code === 'NO_ELIGIBLE_OUTPUT_CONTRACT') return 'No active compatible output contract is available. Ask a workspace administrator to review the configuration before checking this request again.'
  const layer = /^REQUESTED_(AUDIENCE|CHANNEL|STYLE|LANGUAGE|VISUAL_SYSTEM|INDUSTRY)_(UNAVAILABLE|AMBIGUOUS)$/.exec(code)
  if (layer) {
    const labels = { AUDIENCE: 'audience', CHANNEL: 'channel', STYLE: 'style', LANGUAGE: 'language', VISUAL_SYSTEM: 'visual', INDUSTRY: 'industry' }
    return `The requested ${labels[layer[1]]} guidance is ${layer[2] === 'UNAVAILABLE' ? 'unavailable' : 'ambiguous'}. Review this selection with a workspace administrator before checking this request again.`
  }
  return 'Planning is unavailable until the governed output contract and evidence bindings can be resolved. Review readiness before checking this request again.'
}
const blockedPlanningQuestions = new Set(['What outcome should this output achieve?', 'What decision should this output support?',
  'Who will use this output?', 'Who is the audience? Separate multiple audiences with a semicolon.',
  'What output format do you want?', 'What is the delivery channel? Reply skip if unspecified.',
  'What additional requirements apply? Separate them with a semicolon, or reply skip.', 'Which output type do you want? Use its name.'])

const preciseGenerationBlocker = ({ clarificationPassed = true, informationCurrent, planning, readiness, studio }) => {
  if (token(planning?.status) === 'BLOCKED') return blockedPlanningReason(planning.blockers?.[0])
  const evidence = planning?.plan?.evidenceToMeaning || planning?.evidenceToMeaning
  if (evidence?.clarification?.required) return assessedSectionDeficit(evidence)
    ? 'Required sections need supporting evidence before a draft can be generated. Review the evidence readiness below, then re-resolve this request.'
    : evidenceReadinessReview(evidence)
  if (!informationCurrent) return EXECUTION_BLOCKER_MESSAGES.INFORMATION_NOT_CURRENT
  if (!clarificationPassed) return EXECUTION_BLOCKER_MESSAGES.CLARIFICATION_RECEIPT_MISSING
  const planningBlockers = Array.isArray(planning?.execution?.blockers) ? planning.execution.blockers : EMPTY_ARRAY
  const readinessBlockers = Array.isArray(readiness?.blockers) ? readiness.blockers : EMPTY_ARRAY
  const studioBlockers = Array.isArray(studio?.readiness?.blockers) ? studio.readiness.blockers : EMPTY_ARRAY
  const blockedGates = [firstBlockedSafetyGate(readiness), firstBlockedSafetyGate(studio?.readiness)]
  const candidates = [
    ...(token(planning?.status) === 'SAVED' ? planningBlockers : EMPTY_ARRAY),
    ...blockedGates,
    ...readinessBlockers,
    ...studioBlockers,
  ]
  for (const candidate of candidates) {
    const message = blockerMessageOf(candidate)
    if (message) return message
  }
  const reason = token(planning?.execution?.reason)
  if (token(planning?.status) === 'SAVED' && EXECUTION_BLOCKER_MESSAGES[reason]) {
    return EXECUTION_BLOCKER_MESSAGES[reason]
  }
  return 'Draft readiness has not been recorded yet.'
}

const stage = (key, status, message, nextAction = '', evidence = null) => ({
  key,
  label: OUTCOME_STUDIO_STAGE_LABELS[key],
  status,
  statusLabel: OUTCOME_STUDIO_STAGE_STATUS_LABELS[status],
  message,
  nextAction,
  evidence,
})

const getOutcomeStudioStages = ({
  readiness = {},
  session = null,
  planning = null,
  requestMessages = EMPTY_ARRAY,
  draftRows = EMPTY_ARRAY,
  governanceEvidence = null,
  selectedDraftRow = null,
  selectedDraftPreview = null,
  generationBlockedReason = '',
} = {}) => {
  const fixture = isBoundedFixture(readiness)
  const fixtureStatus = fixture ? 'BOUNDED_FIXTURE' : 'PASSED'
  const activeSession = token(session?.status) === 'ACTIVE'
  const receiptContext = { planning, session, governanceEvidence }
  const clarificationReceipt = exactClarificationReceipt(receiptContext)
  const hasReceiptCandidate = clarificationReceiptCandidates(receiptContext).length > 0
  const hasRequest = requestMessages.length > 0 || Boolean(planning)
  const clarification = clarificationReceipt
    ? stage('CLARIFICATION', 'PASSED', 'The confirmed request has an exact Clarification execution receipt.')
    : hasReceiptCandidate
      ? stage('CLARIFICATION', 'BLOCKED', 'The Clarification receipt is incomplete or does not match this request.', 'Re-confirm the request against the current Framework handoff.')
      : activeSession || hasRequest
        ? stage('CLARIFICATION', 'IN_PROGRESS', 'Clarification is waiting for a confirmed request receipt.', 'Review and confirm the inferred request plan.')
        : stage('CLARIFICATION', 'PENDING', 'No governed request has been confirmed yet.', 'Describe the outcome you need.')

  const blockedGate = firstBlockedSafetyGate(readiness)
  const guardrails = blockedGate || firstReadinessBlocker(readiness)
    ? stage(
        'GUARDRAILS',
        'BLOCKED',
        blockedGate?.message || firstReadinessBlocker(readiness) || 'A mandatory readiness check is blocking the flow.',
        blockedGate?.blockerReason || 'Resolve the reported readiness blocker before generating an outcome.',
      )
    : Array.isArray(readiness?.safetyGates?.gates) && readiness.safetyGates.gates.length > 0
      ? stage('GUARDRAILS', fixtureStatus, 'The server-owned safety gates are passed for this flow.', fixture ? 'This pass is bounded by the controlled fixture.' : '')
      : stage('GUARDRAILS', 'PENDING', 'The server has not supplied the mandatory safety-gate result yet.', 'Refresh readiness before generating an outcome.')

  const currentDraftRow = selectedDraftRow
    || draftRows.find((row) => token(row?.draft?.status) === 'ACTIVE')
    || draftRows[0]
  const selectedContentReview = token(selectedDraftRow?.draft?.contentReview?.result)
  const validation = !draftRows.length
    ? clarificationReceipt
      ? stage('VALIDATION', 'IN_PROGRESS', 'The request is waiting for a Working Draft v1.', generationBlockedReason
          ? `${generationBlockedReason} Resolve the readiness blocker before creating a draft.`
          : 'Generate Draft v1, then open its in-context Preview.')
      : stage('VALIDATION', 'PENDING', 'Validation begins after a confirmed request produces a Working Draft.', 'Confirm the request, then create the first draft.')
    : selectedDraftRow && selectedDraftPreview
      ? selectedDraftPreview.previewAvailable === false || (selectedContentReview && selectedContentReview !== 'ALLOW')
        ? stage('VALIDATION', 'BLOCKED', 'The selected draft did not pass customer-content validation.', 'Resolve the validation finding before approval or finalisation.')
        : stage('VALIDATION', fixtureStatus, `Working Draft v${selectedDraftRow.draft.currentIterationNumber || 1} is open in the in-context Preview surface.`, fixture ? 'Preview is bounded fixture evidence; it does not prove generation quality.' : '')
      : stage('VALIDATION', 'IN_PROGRESS', 'A Working Draft exists but its current version is not open in Preview.', 'Open Preview for the current draft before approving it.')

  const executionReady = Boolean(currentDraftRow) && isExecutionApprovalReady(currentDraftRow.draft)
  const resolvedGuardrails = guardrails.status === 'PENDING' && executionReady
    ? stage(
        'GUARDRAILS',
        fixtureStatus,
        'The exact draft version passed the required execution guardrails.',
        fixture ? 'This pass is bounded by the controlled fixture.' : '',
      )
    : guardrails

  const readyDraft = draftRows.find((row) => row.readyToApprove)
  const outcomeReadiness = clarification.status !== 'PASSED'
    ? stage('OUTCOME_READINESS', 'PENDING', 'Outcome readiness is waiting for a confirmed Clarification receipt.', 'Confirm the request before progressing to outcome readiness.')
    : resolvedGuardrails.status === 'BLOCKED'
    ? stage('OUTCOME_READINESS', 'BLOCKED', 'Outcome readiness is unavailable while guardrails are blocked.', 'Resolve the earlier blocked stage first.')
    : validation.status === 'BLOCKED'
      ? stage('OUTCOME_READINESS', 'BLOCKED', 'Outcome readiness is blocked by the validation result.', 'Resolve validation before approval or finalisation.')
      : readyDraft && validation.status === 'PASSED'
        ? stage('OUTCOME_READINESS', fixtureStatus, 'The current draft is ready for explicit approval.', fixture ? 'Approval remains bounded by the controlled fixture.' : '')
        : draftRows.length
          ? stage('OUTCOME_READINESS', 'IN_PROGRESS', 'The flow is still preparing a draft for explicit approval.', 'Complete Preview and any conversational revision before approval.')
          : stage('OUTCOME_READINESS', 'PENDING', 'No outcome is available until the earlier stages pass.', 'Complete Clarification, Guardrails, and Validation first.')

  const trackedStages = [clarification, resolvedGuardrails, validation, outcomeReadiness]

  const evidenceSources = [
    currentDraftRow?.draft?.governanceEvidence,
    selectedDraftRow?.draft?.governanceEvidence,
    session?.governanceEvidence,
    governanceEvidence,
  ].filter(Boolean)
  const stageEvidence = (stageKey) => {
    for (const source of evidenceSources) {
      const evidence = Array.isArray(source.stages)
        ? source.stages.find((item) => item.key === stageKey)
        : null
      if (evidence) return { ...evidence, notice: source.notice }
    }
    return null
  }

  return trackedStages.map((item) => ({
    ...item,
    evidence: item.key === 'GUARDRAILS'
      ? {
          ...stageEvidence(item.key),
          inputs: (stageEvidence(item.key)?.inputs || []).filter((input) => input.key !== 'safety-gates'),
          currentReadinessChecks: readiness?.safetyGates?.gates || EMPTY_ARRAY,
        }
      : stageEvidence(item.key),
  }))
}

const refetchAll = async (...refetchers) => {
  const results = await Promise.allSettled(
    refetchers.filter((refetcher) => typeof refetcher === 'function').map((refetcher) => refetcher()),
  )
  const rejected = results.find((result) => result.status === 'rejected')
  if (rejected) throw rejected.reason
}

const downloadExport = (exported, fallbackName, fallbackMimeType) => {
  const isBase64 = exported?.encoding === 'base64' && exported?.contentBase64
  let content = exported?.content
  if (isBase64) {
    try {
      const binary = window.atob(exported.contentBase64)
      content = Uint8Array.from(binary, (character) => character.charCodeAt(0))
    } catch {
      throw new Error('Export content could not be decoded.')
    }
  } else if (typeof content !== 'string') {
    content = JSON.stringify(content ?? {}, null, 2)
  }
  const objectUrl = URL.createObjectURL(new Blob([content], {
    type: exported?.mimeType || fallbackMimeType || 'application/octet-stream',
  }))
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = exported?.filename || fallbackName
  link.rel = 'noopener'
  link.hidden = true
  document.body.appendChild(link)
  link.click()
  window.setTimeout(() => {
    link.remove()
    URL.revokeObjectURL(objectUrl)
  }, DOWNLOAD_CLEANUP_DELAY_MS)
  return link.download
}

const evidenceDialogIdOf = (stageKey) => `outcome-studio-stage-evidence-${String(stageKey || '').toLowerCase()}`

const OUTCOME_EVIDENCE_KIND_LABELS = Object.freeze({
  PACK_EXECUTION: 'Pack execution',
  PACK_RECEIPT: 'Pack receipt',
  FRAMEWORK_CONTROL: 'Framework control',
  NOT_RECORDED: 'Evidence type not recorded',
})

const evidenceKindLabel = (value) => (
  OUTCOME_EVIDENCE_KIND_LABELS[String(value || '').trim().toUpperCase()]
  || OUTCOME_EVIDENCE_KIND_LABELS.NOT_RECORDED
)

const renderEvidenceAcknowledgement = (passed, label) => (
  <span
    className={`outcome-studio-workspace__execution-mark outcome-studio-workspace__execution-mark--${passed ? 'passed' : 'not-passed'}`}
    aria-label={label}
    role="img"
  >
    {passed ? <MdCheck aria-hidden="true" /> : <MdClose aria-hidden="true" />}
  </span>
)

const renderStageEvidenceContent = (item) => (
  <div className="outcome-studio-workspace__stage-evidence-body">
    {item.evidence.currentReadinessChecks ? (
      <div className="outcome-studio-workspace__stage-evidence-section">
        <h4>Current pre-generation checks</h4>
        <p>These readiness checks are not execution receipts. Recorded pack execution evidence is shown separately below.</p>
        {item.evidence.currentReadinessChecks.length ? (
          <>
            <p>{item.evidence.currentReadinessChecks.filter((check) => token(check.status) === 'PASSED').length}/{item.evidence.currentReadinessChecks.length} checks passed</p>
            <ul className="outcome-studio-workspace__stage-evidence-checks">
              {item.evidence.currentReadinessChecks.map((check) => (
                <li key={check.code || check.key}>
                  <strong>{check.label || formatRuntimeTokenLabel(check.code || check.key)}</strong>
                  <Status variant={statusVariant(check.status)} size="sm">{formatRuntimeTokenLabel(check.status, 'Not recorded')}</Status>
                  {check.message ? <span>{check.message}</span> : null}
                </li>
              ))}
            </ul>
          </>
        ) : <p>Current readiness checks have not been recorded.</p>}
      </div>
    ) : null}
    <p className="outcome-studio-workspace__stage-evidence-status">
      {item.evidence.evidenceLabel || 'Evidence status not recorded.'}
    </p>
    <div className="outcome-studio-workspace__stage-evidence-section">
      <h4>Knowledge Packs</h4>
      {item.evidence.knowledgePacks?.length ? (
        <ul className="outcome-studio-workspace__stage-evidence-list">
          {item.evidence.knowledgePacks.map((pack) => {
            const executionChecks = Array.isArray(pack.executionChecks) ? pack.executionChecks : []
            const hasExecutionReceipt = executionChecks.length > 0
            const packExecutionPassed = hasExecutionReceipt && isExecutionPassed(pack.executionStatus)
            const hasDispositionDiagnostics = hasExecutionReceipt
              && pack.projectionDisposition
              && pack.projectionDisposition !== 'NOT_RECORDED'
            return (
              <li key={`${pack.packKey}-${pack.versionId || pack.semanticVersion}`}>
                <div className="outcome-studio-workspace__pack-heading">
                  {renderEvidenceAcknowledgement(
                    packExecutionPassed,
                    `${pack.label || pack.packKey}: ${packExecutionPassed ? 'execution passed' : hasExecutionReceipt ? 'execution not passed' : 'execution not recorded'}`,
                  )}
                  <div>
                    <strong>{pack.label || pack.packKey}</strong>
                    <span>{pack.packKey}{pack.semanticVersion ? ` · v${pack.semanticVersion}` : ''}</span>
                  </div>
                </div>
                <small>{pack.roles?.join(' · ') || pack.role || 'Binding role not recorded'} · {pack.assignmentStatus === 'NOT_STAGE_TAGGED' ? 'stage assignment not recorded' : pack.evidenceLabel}</small>
                <small>
                  Boundary: {formatRuntimeTokenLabel(pack.boundary || 'NOT_RECORDED')} · Receipt: {formatRuntimeTokenLabel(pack.receiptType || 'NOT_RECORDED')} · Status: {formatRuntimeTokenLabel(pack.receiptStatus || pack.executionStatus || 'NOT_RECORDED')}
                </small>
                {hasExecutionReceipt ? (
                  <>
                    <small>
                    {pack.suppliedEntryCount || 0} supplied / {pack.projectedEntryCount || 0} projected
                    {pack.suppliedCategories?.length ? ` · ${pack.suppliedCategories.join(', ')}` : ''}
                    {pack.sharedContribution ? ' · shared/deduplicated contribution' : ''}
                    </small>
                  {hasDispositionDiagnostics ? (
                    <small>
                      {pack.safeCandidateEntryCount || 0} safe candidates · {formatRuntimeTokenLabel(pack.projectionDisposition)} · {formatRuntimeTokenLabel(pack.admissionDisposition)}
                    </small>
                  ) : null}
                  </>
                ) : (
                  <small>Binding evidence only; no execution receipt row is asserted for this stage.</small>
                )}
                {hasExecutionReceipt ? (
                  <ul className="outcome-studio-workspace__execution-checks" aria-label={`${pack.label || pack.packKey} execution checks`}>
                    {executionChecks.map((check) => (
                      <li key={check.key}>
                        {renderEvidenceAcknowledgement(
                          isExecutionPassed(check.status),
                          `${formatRuntimeTokenLabel(check.key)}: ${isExecutionPassed(check.status) ? 'passed' : formatRuntimeTokenLabel(check.status)}`,
                        )}
                        <span>
                          <strong>{formatRuntimeTokenLabel(check.key)}</strong> · {formatRuntimeTokenLabel(check.status)}
                          <small> · Evidence type: {evidenceKindLabel(check.evidenceKind)}</small>
                          {check.message ? ` · ${check.message}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : <p>No Knowledge Pack assignment is recorded for this stage.</p>}
    </div>
    <div className="outcome-studio-workspace__stage-evidence-section">
      <h4>Other inputs</h4>
      <dl className="outcome-studio-workspace__stage-evidence-inputs">
        {(item.evidence.inputs || []).map((input) => (
          <div key={input.key}>
            <dt>{input.label}</dt>
            <dd>
              {renderEvidenceAcknowledgement(
                isEvidenceInputPassed(input.status),
                `${input.label}: ${isEvidenceInputPassed(input.status) ? 'passed' : formatRuntimeTokenLabel(input.status)}`,
              )}
              <Status variant={statusVariant(input.status)} size="sm">{formatRuntimeTokenLabel(input.status)}</Status>
              <span>{input.value}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
    {item.evidence.checks?.length ? (
      <div className="outcome-studio-workspace__stage-evidence-section">
        <h4>Checks</h4>
        <ul className="outcome-studio-workspace__stage-evidence-checks">
          {item.evidence.checks.map((check) => (
            <li key={check.key}>
              {renderEvidenceAcknowledgement(
                isExecutionPassed(check.status),
                `${formatRuntimeTokenLabel(check.key)}: ${isExecutionPassed(check.status) ? 'passed' : formatRuntimeTokenLabel(check.status)}`,
              )}
              <span>
                <strong>{check.label || formatRuntimeTokenLabel(check.key)}</strong>
                <small> · Evidence type: {evidenceKindLabel(check.evidenceKind)}</small>
                {check.message ? ` · ${check.message}` : ''}
                {executionCheckDetails(check) ? <small> · {executionCheckDetails(check)}</small> : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
    ) : null}
  </div>
)

const readinessText = (value) => typeof value === 'string' ? value.trim() : ''
const readinessNextAction = (value) => {
  const action = readinessText(value)
  if (!action || /^[A-Z][A-Z0-9_]+$/.test(action)) {
    return 'Review the named evidence through the governed runtime workflow, then re-resolve this request.'
  }
  return action
}
const readinessSectionStatus = (section, sourceAssertionsOnly = false) => {
  if (sourceAssertionsOnly) {
    const labels = {
      SOURCE_ASSERTION_CONTEXT: 'Retained source quotations; independent verification is not established.',
      REQUEST_CONTEXT: 'The confirmed request; no new customer facts.',
      RECORDED_LIMITATIONS: 'Recorded limitations and unknowns; no new customer facts.',
    }
    if (labels[section.status]) return labels[section.status]
  }
  if (['OMITTED', 'OPTIONAL', 'OPTIONAL_OMITTED'].includes(section.status) && section.required === false) {
    return 'Optional; omitted as permitted by the selected schema.'
  }
  if (section.status === 'SUPPORTED') return `${section.required ? 'Required' : 'Optional'}; supporting evidence available.`
  if (section.status === 'PARTIAL') return 'Partially supported; remaining claims or references need clarification.'
  if (section.status === 'METADATA_ONLY') return 'Metadata only; no admissible customer claim supports this section.'
  return `${section.required ? 'Required' : 'Optional'}; supporting evidence needs clarification.`
}

export function EvidenceReadiness({ evidence, currentSnapshot }) {
  const sourceAssertionsOnly = evidence.mode === 'NATIVE_SOURCE_ASSERTIONS' && evidence.draftingBasis === 'SOURCE_PRESENTED_ONLY'
  const snapshot = currentSnapshot || evidence.snapshotReadiness
  const receiptHash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : ''
  const contractVersion = ['evidence-to-draft.v2', 'evidence-to-meaning.v1'].includes(evidence.contractVersion)
    ? evidence.contractVersion : ''
  const contractHash = receiptHash(evidence.contractHash)
  const savedSnapshotHash = receiptHash(evidence.snapshotReadiness?.overallHash)
  const currentSnapshotHash = receiptHash(currentSnapshot?.overallHash)
  const sourceCount = Number.isSafeInteger(snapshot?.totalSourceCount) && snapshot.totalSourceCount >= 0
    ? snapshot.totalSourceCount : null
  const unresolvedReferences = Array.isArray(snapshot?.unresolvedReferences)
    ? snapshot.unresolvedReferences.filter((item) => readinessText(item?.sourceSectionKey) && readinessText(item?.missingReference)) : []
  const sections = Array.isArray(evidence.sectionLedger) ? evidence.sectionLedger : []
  const needsClarification = evidence.clarification?.required === true
  const sectionDeficit = assessedSectionDeficit(evidence)
  const questions = Array.isArray(evidence.clarification?.questions) ? evidence.clarification.questions : []
  const candidates = Array.isArray(evidence.contradictionLedger) ? evidence.contradictionLedger : []
  const readyToDraft = evidence.status === 'READY_TO_DRAFT' && evidence.canExecute === true && !needsClarification
  return <section aria-label="Evidence readiness">
    <h4>Evidence readiness</h4>
    {snapshot ? <p>{snapshot.completeness === 'COMPLETE'
      ? `Current evidence snapshot: Complete. ${snapshot.totalEvidenceCount} evidence records inventoried; ${snapshot.projectedEvidenceCount} records in the governed section projection. Snapshot completeness does not establish section sufficiency.`
      : 'Current evidence snapshot: Incomplete or not assessed. Draft generation remains unavailable.'}</p> : null}
    {currentSnapshot ? <p>This current read does not replace the saved plan receipt. Re-resolve the request to record current evidence; existing readiness blockers still apply.</p> : null}
    {sourceCount !== null ? <p>Sources inventoried: {sourceCount}.</p> : null}
    {contractVersion || contractHash || savedSnapshotHash || currentSnapshotHash ? <details>
      <summary>Evidence receipt details</summary>
      <dl>
        {contractVersion ? <div><dt>Evidence-to-draft contract version</dt><dd>{contractVersion}</dd></div> : null}
        {contractHash ? <div><dt>Saved contract hash</dt><dd>{contractHash}</dd></div> : null}
        {savedSnapshotHash ? <div><dt>Saved snapshot hash</dt><dd>{savedSnapshotHash}</dd></div> : null}
        {currentSnapshotHash ? <div><dt>Current diagnostic snapshot hash</dt><dd>{currentSnapshotHash}</dd></div> : null}
      </dl>
    </details> : null}
    {readyToDraft ? <p>{sourceAssertionsOnly
      ? 'Ready for source-attributed drafting using retained quotations and recorded limitations. This does not establish the business claims. Draft and ARL review are still required.'
      : 'Ready to Draft. The saved evidence handoff supports drafting. ARL meaning review is still required.'}</p> : null}
    <p>{needsClarification
      ? 'Clarification is required before draft generation. Confirming a request does not establish sufficient evidence.'
      : sourceAssertionsOnly ? 'The proposed section use is bound to the retained source material. Unknown business facts remain unknown.'
      : 'Supporting evidence is available for the selected sections. Draft review is still required.'}</p>
    {needsClarification && !sections.length ? <p>Output section support has not been assessed.</p> : null}
    {sections.length ? <ul>{sections.map((section, index) => <li key={`${section.targetSectionKey || 'section'}-${index}`}>
      <strong>{section.heading || 'Selected section'}</strong>{' — '}
      {needsClarification && !sectionDeficit
        ? 'Section sufficiency has not been assessed.'
        : readinessSectionStatus(section, sourceAssertionsOnly)}
      {sectionDeficit && section.status !== 'SUPPORTED' && !['OMITTED', 'OPTIONAL', 'OPTIONAL_OMITTED'].includes(section.status) && !questions.length
        ? <p>Which current customer evidence supports this section, and where are its source, validation and proof requirements recorded?</p> : null}
    </li>)}</ul> : null}
    {unresolvedReferences.length ? <div>
      <h5>Unresolved source references</h5>
      <p>These stored source mappings remain unresolved. The selected output's section ledger determines which support is required.</p>
      <ul>{unresolvedReferences.map((item, index) => <li key={`source-reference-${index}`}>
        <p>Source section: {readinessText(item.sourceSectionKey)}</p>
        <p>Reference: {readinessText(item.missingReference)}</p>
        <p>Missing input: A located source mapping for this exact reference.</p>
        <p>Which current governed evidence resolves the stored reference "{readinessText(item.missingReference)}" in "{readinessText(item.sourceSectionKey)}"?</p>
        <p>Next action: Review the named evidence through the governed runtime workflow, then re-resolve this request.</p>
      </li>)}</ul>
    </div> : null}
    {needsClarification && questions.length ? <div>
      <h5>What needs to be resolved</h5>
      <ul>{questions.map((item, index) => <li key={`clarification-${index}`}>
        {readinessText(item.sectionKey || item.sourceSectionKey) ? <p>Section: {readinessText(item.sectionKey || item.sourceSectionKey)}</p> : null}
        {readinessText(item.sourceSectionKey) && item.sectionKey !== item.sourceSectionKey && readinessText(item.sectionKey)
          ? <p>Source section: {readinessText(item.sourceSectionKey)}</p> : null}
        {readinessText(item.missingReference) ? <p>Reference: {readinessText(item.missingReference)}</p> : null}
        {readinessText(item.missingInput) ? <p>Missing input: {readinessText(item.missingInput)}</p> : null}
        {readinessText(item.question) ? <p>{readinessText(item.question)}</p> : null}
        <p>Next action: {readinessNextAction(item.nextAction)}</p>
      </li>)}</ul>
    </div> : null}
    {candidates.length ? <div>
      <h5>Contradiction candidates</h5>
      <p>Candidates retain their source references. Qualification, scope, time and materiality determine whether they affect required section support.</p>
      <ul>{candidates.map((candidate, index) => <li key={readinessText(candidate.candidateId) || index}>
        {readinessText(candidate.candidateId) || 'Candidate'}{' — '}
        {candidate.disposition === 'COMPATIBLE_QUALIFICATION' ? 'Compatible qualification; retained for review.'
          : candidate.disposition === 'NOT_COMPARABLE' ? 'Different scope or time; retained for review.'
          : candidate.disposition === 'SOURCE_REVIEWED_NOT_CONTRADICTORY' ? 'Reviewed as not contradictory; source review retained.'
          : 'Unresolved; review the affected section and source evidence.'}
        {Array.isArray(candidate.evidenceReferences) ? <p>References: {candidate.evidenceReferences.map(readinessText).filter(Boolean).join(', ')}</p> : null}
        {Array.isArray(candidate.affectedSectionKeys) ? <p>Affected sections: {candidate.affectedSectionKeys.map(readinessText).filter(Boolean).join(', ')}</p> : null}
      </li>)}</ul>
    </div> : null}
    {needsClarification ? <p>{sectionDeficit
      ? 'Review the governed evidence and its source records, then re-resolve this request. Required sections must be supported; optional omissions follow the selected schema.'
      : evidenceReadinessReview(evidence)}</p> : null}
  </section>
}

function isSourceProposalDisplayable(proposal) {
  const version2 = proposal?.contractVersion === 'native-source-assertion-draft-proposal.v2'
  const supported = (version2 || proposal?.contractVersion === 'native-source-assertion-draft-proposal.v1')
    && proposal.draftingUse === 'SOURCE_ASSERTIONS_ONLY_NOT_SOURCE_VERIFICATION'
    && ['PROPOSED', 'CONFIRMED'].includes(proposal.status)
    && Array.isArray(proposal.assertions) && Array.isArray(proposal.sections)
    && Array.isArray(proposal.omissions) && Array.isArray(proposal.sourceRelationshipReviews)
  if (!supported || !version2) return supported
  const references = new Set(proposal.assertions.map(row => row?.evidenceReference))
  if (!references.size || [...references].some(reference => typeof reference !== 'string' || !reference.trim())) return false
  let totalBytes = 0
  return proposal.sections.some(section => section?.representation === 'SOURCE_ASSERTIONS') && proposal.sections.every(section => {
    if (!section || typeof section.narrative !== 'string' || !Array.isArray(section.evidenceReferences)
      || !section.narrative.isWellFormed() || typeof section.targetSectionKey !== 'string' || !section.targetSectionKey.trim()
      || typeof section.heading !== 'string' || !section.heading.trim()
      || new Set(section.evidenceReferences).size !== section.evidenceReferences.length
      || section.evidenceReferences.some(reference => !references.has(reference))) return false
    if (section.representation === 'SOURCE_ASSERTIONS') {
      const bytes = new TextEncoder().encode(section.narrative).length
      totalBytes += bytes
      return section.requestUse === null && section.narrative.trim().length > 0
        && bytes <= 600 && totalBytes <= 1200 && section.evidenceReferences.length > 0
    }
    if (section.narrative !== '' || section.evidenceReferences.length !== 0) return false
    return section.representation === 'REQUEST_CONTEXT' ? ['PURPOSE', 'FOLLOW_UP'].includes(section.requestUse)
      : section.representation === 'RECORDED_LIMITATIONS' && section.requestUse === null
  })
}

function SourceAssertionProposal({ proposal, required }) {
  if (!proposal && !required) return null
  if (!isSourceProposalDisplayable(proposal)) {
    return <p role="status">The source-use proposal could not be displayed. Reopen the plan before confirming its use.</p>
  }
  const quotationLabels = new Map(proposal.assertions.map((item, index) => [item.evidenceReference, `Quotation ${index + 1}`]))
  const quotationLabel = reference => quotationLabels.get(reference) || 'Unresolved quotation reference'
  const version2 = proposal.contractVersion === 'native-source-assertion-draft-proposal.v2'
  const representationLabel = section => version2 && section.representation === 'REQUEST_CONTEXT'
    ? section.requestUse === 'PURPOSE' ? 'Confirmed purpose' : 'Source follow-up questions'
    : ({
    SOURCE_ASSERTIONS: 'Retained source quotations',
    REQUEST_CONTEXT: 'Your confirmed request',
    RECORDED_LIMITATIONS: 'Recorded limitations and unknowns',
  }[section.representation] || 'Unrecognised source use')
  return <section aria-label="Source statements proposed for drafting">
    <h4>{proposal.status === 'CONFIRMED' ? 'Confirmed drafting use' : 'Source statements proposed for drafting'}</h4>
    <p>These are attributed source statements, not independently verified business facts. Confirming the plan records their use in this draft; it does not verify the sources or change the locked evidence.</p>
    {version2 ? <p>The summaries below are proposed interpretations of retained quotations. Check their wording against those quotations before confirming. Neither citation checks nor confirmation prove that an interpretation is faithful.</p> : null}
    <ul>{proposal.sections.map(section => <li key={section.targetSectionKey}>
      <strong>{readinessText(section.heading)}</strong>{' — '}{representationLabel(section)}
      {version2 && section.representation === 'SOURCE_ASSERTIONS' ? <>
        <p><strong>{proposal.status === 'CONFIRMED' ? 'Confirmed for drafting: source-grounded interpretation' : 'Proposed source-grounded interpretation'}</strong></p>
        <p>{section.narrative}</p>
      </> : null}
      {Array.isArray(section.evidenceReferences) && section.evidenceReferences.length
        ? <p>{section.evidenceReferences.map(quotationLabel).join(', ')}</p> : null}
    </li>)}</ul>
    <details>
      <summary>Retained quotations ({proposal.assertions.length})</summary>
      <ol>{proposal.assertions.map((assertion, index) => <li key={assertion.evidenceReference}>
        <strong>Quotation {index + 1}: {readinessText(assertion.sourceLabel)}</strong>
        <blockquote>{typeof assertion.exactExcerpt === 'string' ? assertion.exactExcerpt : ''}</blockquote>
        <p>Source: {readinessText(assertion.sourceUrl)}</p>
        <p>Captured: {readinessText(assertion.capture?.capturedAt) || 'Not recorded'}. Capture time does not establish when the business statement was effective.</p>
        {readinessText(assertion.review?.rationale) ? <p>Recorded acceptance: {assertion.review.rationale}</p> : null}
        {Array.isArray(assertion.unknowns) && assertion.unknowns.length ? <p>Unknown or not recorded: {assertion.unknowns.map(readinessText).filter(Boolean).join('; ')}.</p> : null}
        {Array.isArray(assertion.restrictions) && assertion.restrictions.length ? <p>Restrictions: {assertion.restrictions.map(readinessText).filter(Boolean).join('; ')}.</p> : null}
      </li>)}</ol>
    </details>
    {proposal.omissions.length ? <div>
      <h5>Material not selected for this draft</h5>
      <ul>{proposal.omissions.map(omission => <li key={omission.evidenceReference}>
        {quotationLabel(omission.evidenceReference)}{' — '}{omission.reason === 'SOURCE_METADATA_ONLY'
          ? 'Source metadata only' : omission.reason === 'NOT_SELECTED_FOR_REQUEST' ? 'Not selected for this request' : 'Omission reason not recognised'}
      </li>)}</ul>
    </div> : null}
    {proposal.sourceRelationshipReviews.length ? <details>
      <summary>Recorded source-pair decisions</summary>
      <ul>{proposal.sourceRelationshipReviews.map(review => <li key={review.contradictionId}>
        <p>{Array.isArray(review.evidenceReferences) ? review.evidenceReferences.map(quotationLabel).join(' / ') : 'Pair references not recorded'}{' — '}{formatRuntimeTokenLabel(review.reviewStatus, 'Not recorded')}</p>
        <p>{readinessText(review.limitation)}</p>
        <p>Business comparison dimensions: {Object.entries(review.businessDimensions || {}).map(([key, value]) => `${formatRuntimeTokenLabel(key)}: ${formatRuntimeTokenLabel(value)}`).join('; ')}.</p>
      </li>)}</ul>
    </details> : null}
    <p>Missing business scope, effective dates, independent verification and proof remain unknown. Source disagreements must remain visible as limitations.</p>
  </section>
}

function CustomerOutcomeStudioWorkspace() {
  const { runtimeInstanceId = '' } = useParams()
  const location = useLocation()
  const sessionSelections = new URLSearchParams(location.search).getAll('sessionId')
  const explicitSessionSelected = sessionSelections.length > 0
  const explicitSessionId = sessionSelections.length === 1 && /^[A-Za-z0-9_-]{1,160}$/.test(sessionSelections[0])
    ? sessionSelections[0] : ''
  const sessionSelectionKey = JSON.stringify(sessionSelections)
  const navigate = useNavigate()
  const { addToast } = useToaster()
  const { customerId, tenantId } = useTenantContext()
  const runtimeScope = useMemo(
    () => ({ runtimeInstanceId, customerId, tenantId }),
    [runtimeInstanceId, customerId, tenantId],
  )
  const runtimeScopeReady = Boolean(runtimeInstanceId && customerId && tenantId)
  const [activeTab, setActiveTab] = useState(0)
  const [prompt, setPrompt] = useState('')
  const [planning, setPlanning] = useState(null)
  const [planningOriginalRequest, setPlanningOriginalRequest] = useState('')
  const [planningBusy, setPlanningBusy] = useState(false)
  const sessionRevision = useSyncExternalStore(subscribeToSession, getSessionRevision, getSessionRevision)
  const planningScopeKey = `${runtimeInstanceId}:${customerId}:${tenantId}:${sessionRevision}:${sessionSelectionKey}`
  const planningSequence = useRef(0)
  const planningBusyRef = useRef(false)
  const planningRegionRef = useRef(null)
  const [planRequest] = usePlanRuntimeOutcomeRequestMutation()
  const [confirmPlan] = useConfirmRuntimeOutcomeRequestPlanMutation()
  const [createSession] = useCreateRuntimeOutcomeSessionMutation()
  const [retrievePlan] = useLazyRetrieveRuntimeOutcomeRequestPlanQuery()
  useEffect(() => {
    planningSequence.current += 1
    planningBusyRef.current = false
    setPlanning(null); setPlanningOriginalRequest(''); setPlanningBusy(false); setPrompt(''); setComposerError(''); setPendingDuplicate(null)
    setPendingDiscard(null); setSelectedAssetId(''); setUncertainPrompt('')
    return () => { planningSequence.current += 1 }
  }, [planningScopeKey])

  useEffect(() => {
    if (planning) planningRegionRef.current?.focus()
  }, [planning])
  const [composerError, setComposerError] = useState('')
  const [uncertainPrompt, setUncertainPrompt] = useState('')
  const [requestSubmitting, setRequestSubmitting] = useState(false)
  const [pendingDiscard, setPendingDiscard] = useState(null)
  const [pendingDuplicate, setPendingDuplicate] = useState(null)
  const [selectedAssetId, setSelectedAssetId] = useState('')
  const [selectedDraftId, setSelectedDraftId] = useState('')
  const [selectedDraftPreview, setSelectedDraftPreview] = useState(null)
  const [selectedDraftCompare, setSelectedDraftCompare] = useState(null)
  const [draftPreviewView, setDraftPreviewView] = useState('CONTENT')
  const [assetPreviewView, setAssetPreviewView] = useState('CONTENT')
  const [draftPreviewError, setDraftPreviewError] = useState(null)
  const [draftCompareError, setDraftCompareError] = useState(null)
  const [openEvidenceStageKey, setOpenEvidenceStageKey] = useState('')
  const [busyKeys, setBusyKeys] = useState(() => new Set())
  const [showAllRequests, setShowAllRequests] = useState(false)
  const draftPreviewRequestRef = useRef(0)
  const requestedDraftIterationRef = useRef('')
  const currentSelectedDraftIterationRef = useRef('')

  const studioQuery = useGetRuntimeOutcomeStudioQuery(runtimeScope, { skip: !runtimeScopeReady })
  const readinessQuery = useGetRuntimeOutcomeStudioReadinessQuery(
    runtimeScope,
    { skip: !runtimeScopeReady },
  )
  const studio = payload(studioQuery.data)
  const dedicatedReadiness = payload(readinessQuery.data)
  const readiness = useMemo(
    () => dedicatedReadiness || studio?.readiness || {},
    [dedicatedReadiness, studio?.readiness],
  )
  const activeSession = activeSessionFrom(studio)
  const queriedSessionId = explicitSessionSelected ? explicitSessionId : sessionIdOf(activeSession)
  const executionScopeKey = `${planningScopeKey}:${queriedSessionId}`
  const sessionQuery = useGetRuntimeOutcomeSessionQuery(
    { ...runtimeScope, sessionId: queriedSessionId },
    { skip: !runtimeScopeReady || !queriedSessionId },
  )
  const exactSelectedSession = payload(sessionQuery.currentData)
  const selectedSessionVerified = Boolean(explicitSessionId && !sessionQuery.isLoading && !sessionQuery.isFetching
    && !sessionQuery.error && sessionIdOf(exactSelectedSession) === explicitSessionId)
  const sessionSelectionBlocked = explicitSessionSelected && !selectedSessionVerified
  const session = explicitSessionSelected ? (selectedSessionVerified ? exactSelectedSession : null)
    : payload(sessionQuery.data) || activeSession
  const activeSessionId = explicitSessionSelected ? (selectedSessionVerified ? explicitSessionId : '') : queriedSessionId
  const executionScopeRef = useRef(executionScopeKey)
  executionScopeRef.current = executionScopeKey
  useEffect(() => () => { executionScopeRef.current = null }, [])

  const [generateResponse] = useGenerateRuntimeOutcomeResponseMutation()
  const [submitMessage, submitState] = useSubmitRuntimeOutcomeMessageMutation()
  const [loadSessionForReconciliation] = useLazyGetRuntimeOutcomeSessionQuery()
  const [updateTruth, updateTruthState] = useUpdateRuntimeOutcomeSessionFromLatestTruthMutation()
  const [approveDraft] = useApproveRuntimeOutcomeDraftMutation()
  const [discardDraft, discardState] = useDiscardRuntimeOutcomeDraftMutation()
  const [publishAsset] = usePublishRuntimeOutcomeAssetMutation()
  const [renderAsset] = useRenderRuntimeOutcomeAssetMutation()
  const [exportAsset] = useLazyExportRuntimeOutcomeAssetQuery()
  const [loadAsset, assetDetailState] = useLazyGetRuntimeOutcomeAssetQuery()
  const [loadPreview, assetPreviewState] = useLazyGetRuntimeOutcomeAssetPreviewQuery()
  const [loadDraftCompare] = useLazyGetRuntimeOutcomeDraftCompareQuery()
  const [loadDraftPreview] = useLazyGetRuntimeOutcomeDraftPreviewQuery()

  const deliverables = useMemo(() => (
    (Array.isArray(studio?.deliverables?.available) ? studio.deliverables.available : EMPTY_ARRAY)
      .map((item) => ({
        ...item,
        key: String(item?.key || '').trim().toLowerCase(),
        label: String(item?.label || '').trim(),
      }))
      .filter((item) => item.key && item.label)
  ), [studio?.deliverables?.available])
  const messages = useMemo(
    () => (Array.isArray(session?.messages) ? session.messages : EMPTY_ARRAY),
    [session?.messages],
  )
  const requestMessages = useMemo(() => messages.filter(isUserRequestMessage), [messages])
  const newestFirstRequestMessages = [...requestMessages].reverse()
  const visibleMessages = showAllRequests
    ? newestFirstRequestMessages
    : newestFirstRequestMessages.slice(0, REQUEST_HISTORY_PREVIEW_LIMIT)
  const drafts = useMemo(
    () => (Array.isArray(session?.drafts) ? session.drafts : EMPTY_ARRAY)
      .filter((draft) => token(draft?.status) === 'ACTIVE'),
    [session?.drafts],
  )
  const assets = Array.isArray(session?.assets)
    ? session.assets
    : !explicitSessionSelected && Array.isArray(studio?.assets) ? studio.assets : EMPTY_ARRAY
  const selectedAsset = assets.find((asset) => assetIdOf(asset) === selectedAssetId) || null
  const selectedAssetDetail = payload(assetDetailState.data)
  const selectedPreview = payload(assetPreviewState.data)
  const renderOutputsQuery = useGetRuntimeOutcomeAssetRenderOutputsQuery(
    { ...runtimeScope, outcomeAssetId: selectedAssetId },
    { skip: !runtimeScopeReady || !selectedAssetId },
  )
  const renderOutputs = payload(renderOutputsQuery.data)?.outputs || EMPTY_ARRAY
  const previewError = assetDetailState.error || assetPreviewState.error
  const previewLoading = assetDetailState.isFetching || assetPreviewState.isFetching
  const draftPreviewSupportError = draftPreviewError
    ? {
        ...normalizeError(draftPreviewError),
        message: 'This draft preview is temporarily unavailable. Refresh and try again.',
      }
    : null
  const information = studio?.information || studio?.truthBinding?.truthSignature || {}
  const isSessionInformationCurrent = !sessionSelectionBlocked && (!activeSessionId || isInformationCurrent(session))
  const draftRows = useMemo(
    () => buildDraftRows(drafts, { sessionInformationCurrent: isSessionInformationCurrent }),
    [drafts, isSessionInformationCurrent],
  )
  const selectedDraftRow = draftRows.find((row) => row.draftId === selectedDraftId) || null
  const selectedDraftIterationId = String(selectedDraftRow?.draft?.currentIterationId || '').trim()
  currentSelectedDraftIterationRef.current = selectedDraftIterationId
  const readyDraftCount = draftRows.filter((row) => row.readyToApprove).length
  const unavailableDraftCount = draftRows.length - readyDraftCount
  const conversationEnabled = studio?.conversation?.enabled === true && isSessionInformationCurrent
  const revisionMode = Boolean(selectedDraftRow && !planning)
  const planningBlocked = token(planning?.status) === 'BLOCKED'
  const sourceProposal = planning?.plan?.nativeSourceProposal || planning?.nativeSourceProposal
  const sourceProposalRequired = Boolean(sourceProposal)
    || (planning?.plan?.evidenceToMeaning || planning?.evidenceToMeaning)?.mode === 'NATIVE_SOURCE_ASSERTIONS'
  const sourceProposalUnavailable = sourceProposalRequired && !isSourceProposalDisplayable(sourceProposal)
  const clarificationPassed = Boolean(exactClarificationReceipt({
    planning,
    session,
    governanceEvidence: studio?.governanceEvidence,
  }))
  const responseGenerationAvailable = (
    isSessionInformationCurrent
    && clarificationPassed
    && studio?.safetyGates?.responseGenerationAvailable === true
    && dedicatedReadiness?.canReason === true
    && dedicatedReadiness?.safetyGates?.responseGenerationAvailable === true
    && safetyChecksPassed(dedicatedReadiness)
    && !planningBlocked
    && !(token(planning?.status) === 'SAVED' && token(planning?.execution?.status) === 'BLOCKED')
  )
  const generationBlockedReason = responseGenerationAvailable
    ? ''
    : preciseGenerationBlocker({
        clarificationPassed,
        informationCurrent: isSessionInformationCurrent,
        planning,
        readiness: dedicatedReadiness,
        studio,
      })
  const stageTracker = useMemo(() => getOutcomeStudioStages({
    governanceEvidence: studio?.governanceEvidence,
    readiness,
    session,
    planning,
    requestMessages,
    draftRows,
    selectedDraftRow,
    selectedDraftPreview,
    generationBlockedReason,
  }), [
    studio?.governanceEvidence,
    readiness,
    session,
    planning,
    requestMessages,
    draftRows,
    selectedDraftRow,
    selectedDraftPreview,
    generationBlockedReason,
  ])
  const setBusy = (key, active = true) => {
    setBusyKeys((current) => {
      const next = new Set(current)
      if (active) next.add(key)
      else next.delete(key)
      return next
    })
  }
  const isBusy = (key) => busyKeys.has(key)
  const draftPreviewTabIndex = { CONTENT: 0, GOVERNANCE: 1, COMPARE: 2 }[draftPreviewView] ?? 0
  const assetPreviewTabIndex = assetPreviewView === 'GOVERNANCE' ? 1 : 0
  const loading = studioQuery.isLoading || readinessQuery.isLoading
  const pageError = studioQuery.error || readinessQuery.error

  useEffect(() => {
    draftPreviewRequestRef.current += 1
    setShowAllRequests(false)
    setSelectedDraftId('')
    setSelectedDraftPreview(null)
    setSelectedDraftCompare(null)
    setDraftPreviewView('CONTENT')
    setDraftPreviewError(null)
    setDraftCompareError(null)
    requestedDraftIterationRef.current = ''
    setBusyKeys((current) => new Set(
      [...current].filter((key) => !key.startsWith('preview:')),
    ))
  }, [activeSessionId, planningScopeKey])

  useEffect(() => {
    if (
      !selectedDraftId
      || !requestedDraftIterationRef.current
      || requestedDraftIterationRef.current === selectedDraftIterationId
    ) return

    draftPreviewRequestRef.current += 1
    requestedDraftIterationRef.current = ''
    setSelectedDraftId('')
    setSelectedDraftPreview(null)
    setSelectedDraftCompare(null)
    setDraftPreviewView('CONTENT')
    setDraftPreviewError(null)
    setDraftCompareError(null)
    setBusyKeys((current) => new Set(
      [...current].filter((key) => !key.startsWith('preview:')),
    ))
  }, [selectedDraftId, selectedDraftIterationId])

  useEffect(() => {
    if (!selectedDraftCompare && draftPreviewView === 'COMPARE') setDraftPreviewView('CONTENT')
  }, [selectedDraftCompare, draftPreviewView])

  const notify = (title, description, variant = 'success') => addToast({ title, description, variant })
  const failureMessage = (error) => {
    const normalized = normalizeError(error)
    return `${stripRequestReference(normalized.message)}${providerSafeContextDiagnosticMessage(normalized.diagnostic)}${normalized.requestId ? ` Reference: ${normalized.requestId}` : ''}`
  }
  const previewFailureMessage = (error) => {
    const normalized = normalizeError(error)
    const reference = normalized.requestId ? ` Reference: ${normalized.requestId}` : ''
    return `This output preview is temporarily unavailable. Refresh and try again.${reference}`
  }

  const refreshFailureMessage = (error) => {
    const normalized = normalizeError(error)
    const reference = normalized.requestId ? ` Reference: ${normalized.requestId}` : ''
    return `The change was saved, but the latest Outcome Studio information could not be loaded. Refresh the page.${reference}`
  }

  const refreshAfterMutation = async (
    message,
    {
      title = 'Outcome Studio updated',
      refetchers = [sessionQuery.refetch, studioQuery.refetch, readinessQuery.refetch],
    } = {},
  ) => {
    try {
      await refetchAll(...refetchers)
    } catch (error) {
      notify('Outcome Studio refresh needed', refreshFailureMessage(error), 'warning')
      return false
    }
    notify(title, message)
    return true
  }


  const handlePlanStep = async (action = 'ANSWER', savedPlanBinding = null) => {
    if (planningBusyRef.current || !runtimeScopeReady || sessionSelectionBlocked) return
    if (action === 'CONFIRM' && sourceProposalUnavailable) return
    if (planningBlocked && (action !== 'ANSWER' || !planningOriginalRequest)) return
    const sequence = ++planningSequence.current
    const scopeKey = planningScopeKey
    const revision = sessionRevision
    const stillCurrent = () => planningSequence.current === sequence
      && planningScopeKey === scopeKey
      && getSessionRevision() === revision
    const consumesPrompt = !['CONFIRM', 'RETRIEVE'].includes(action)
    planningBusyRef.current = true
    setPlanningBusy(true); setComposerError('')
    try {
      let response
      if (action === 'CONFIRM') {
        response = await confirmPlan({ ...runtimeScope, requestId: planning.requestId,
          body: { continuation: planning.continuation, confirm: true } }).unwrap()
      } else if (action === 'RETRIEVE') {
        const binding = planning?.plan ? { requestId: planning.requestId, planId: planning.plan.planId } : savedPlanBinding
        if (!binding?.requestId || !binding?.planId) throw new Error('Saved request binding is unavailable')
        response = await retrievePlan({ ...runtimeScope, requestId: binding.requestId, planId: binding.planId }, false).unwrap()
      } else {
        response = await planRequest({ ...runtimeScope, body: { prompt: planningBlocked ? planningOriginalRequest : normalizeRequestText(prompt), action,
          ...(planning?.continuation ? { continuation: planning.continuation } : {}) } }).unwrap()
      }
      if (!stillCurrent()) return
      const result = payload(response)
      if (!isValidPlanningResponse(result, action)) throw new Error('Invalid planning response')
      if (action === 'CONFIRM') {
        await createSession({
          ...runtimeScope,
          body: { requestId: result.requestId, planId: result.plan.planId },
        }).unwrap()
        if (!stillCurrent()) return
        await refetchAll(studioQuery.refetch, readinessQuery.refetch)
        if (!stillCurrent()) return
      }
      setPlanning(result)
      if (token(result.status) === 'BLOCKED') {
        const original = typeof result.intent?.originalRequest === 'string' && result.intent.originalRequest.trim()
          ? result.intent.originalRequest : planningBlocked ? planningOriginalRequest : normalizeRequestText(prompt)
        setPlanningOriginalRequest(original); setPrompt(original)
      } else if (consumesPrompt) { setPlanningOriginalRequest(''); setPrompt('') }
    } catch (error) {
      if (stillCurrent()) setComposerError(failureMessage(error) || 'Planning is unavailable. Retry this exact step; no new request will be created.')
    } finally {
      if (stillCurrent()) {
        planningBusyRef.current = false
        setPlanningBusy(false)
      }
    }
  }


  const setClarificationFromError = (error) => {
    const normalized = normalizeError(error)
    if (token(normalized.code) !== OUTPUT_CONTRACT_CLARIFICATION_CODE) return false
    setComposerError(stripRequestReference(normalized.message))
    return true
  }

  const reconcileMessageSubmission = async ({
    beforeMessages = [],
    boundOutputTypeKey = '',
    promptText,
    targetSessionId,
  }) => {
    const beforeIds = new Set(beforeMessages.map((message) => idOf(message, ['messageId', 'id', '_id'])).filter(Boolean))
    try {
      const response = await loadSessionForReconciliation({
        ...runtimeScope,
        sessionId: targetSessionId,
      }).unwrap()
      const refreshedSession = payload(response)
      const refreshedMessages = (Array.isArray(refreshedSession?.messages) ? refreshedSession.messages : EMPTY_ARRAY)
        .filter(isUserRequestMessage)
      if (refreshedMessages.some((message) => !idOf(message, ['messageId', 'id', '_id']))) {
        throw new Error('Outcome Studio returned an unidentifiable request during reconciliation.')
      }
      const newMessages = refreshedMessages.filter((message) => (
        !beforeIds.has(idOf(message, ['messageId', 'id', '_id']))
      ))
      const normalizedPrompt = normalizeRequestText(promptText)
      const normalizedBoundKey = String(boundOutputTypeKey || refreshedSession?.requestedOutputTypeKey || '')
        .trim()
        .toLowerCase()
      const matchingMessages = newMessages.filter((message) => {
        const messageKey = String(message?.requestedOutputTypeKey || '').trim().toLowerCase()
        return normalizeRequestText(message?.content || message?.prompt) === normalizedPrompt
          && (!normalizedBoundKey || !messageKey || messageKey === normalizedBoundKey)
      })

      if (newMessages.length === 1 && matchingMessages.length === 1) {
        setPrompt('')
        setComposerError('')
        setUncertainPrompt('')
        await refetchAll(studioQuery.refetch, readinessQuery.refetch)
        notify(
          'Outcome Studio request recovered',
          'The request was saved even though its first response was interrupted.',
          'warning',
        )
        return 'COMMITTED'
      }
      if (newMessages.length === 0) return 'NOT_COMMITTED'
    } catch {
      // The fail-closed branch below intentionally covers query and identity uncertainty.
    }

    setUncertainPrompt(promptText)
    setComposerError('Outcome Studio could not confirm whether this request was saved. Refresh before trying again.')
    return 'UNCERTAIN'
  }

  const submitPromptToSession = async ({
    beforeMessages = [],
    boundOutputTypeKey = '',
    promptText,
    targetSessionId,
  }) => {
    try {
      await submitMessage({
        ...runtimeScope,
        sessionId: targetSessionId,
        body: { prompt: promptText },
      }).unwrap()
      setPrompt('')
      setComposerError('')
      setUncertainPrompt('')
      await refreshAfterMutation('Outcome Studio request submitted.')
      return true
    } catch (error) {
      const reconciliation = await reconcileMessageSubmission({
        beforeMessages,
        boundOutputTypeKey,
        promptText,
        targetSessionId,
      })
      if (reconciliation === 'COMMITTED' || reconciliation === 'UNCERTAIN') return reconciliation === 'COMMITTED'
      if (setClarificationFromError(error)) {
        notify('Outcome Studio needs clarification', failureMessage(error), 'warning')
      } else {
        notify('Outcome Studio action failed', failureMessage(error), 'error')
      }
      return false
    }
  }

  const handleSubmit = async () => {
    const promptText = normalizeRequestText(prompt)
    if (!selectedDraftRow || planning || !conversationEnabled || !activeSessionId || !promptText || requestSubmitting) return
    setRequestSubmitting(true)
    setComposerError('')
    try {
      await submitPromptToSession({
        beforeMessages: requestMessages,
        boundOutputTypeKey: session?.requestedOutputTypeKey,
        promptText,
        targetSessionId: activeSessionId,
      })
    } finally {
      setRequestSubmitting(false)
    }
  }

  const handleGenerate = async (message) => {
    const messageId = idOf(message, ['messageId', 'id', '_id'])
    if (!activeSessionId || !messageId || generationBlockedReason) return
    const operationKey = `generate:${messageId}`
    const scopeKey = executionScopeKey
    const revision = sessionRevision
    const stillCurrent = () => executionScopeRef.current === scopeKey && getSessionRevision() === revision
    setBusy(operationKey)
    try {
      await generateResponse({
        ...runtimeScope,
        sessionId: activeSessionId,
        messageId,
        body: { allowReadyWithGaps: true },
      }).unwrap()
      if (!stillCurrent()) return
      await refreshAfterMutation('Outcome Studio draft generated.')
    } catch (error) {
      if (stillCurrent()) {
        notify('Outcome Studio action failed', failureMessage(error), 'error')
        try {
          await refetchAll(sessionQuery.refetch)
        } catch {
          if (stillCurrent()) notify('Outcome Studio session unavailable', 'The session could not be reloaded. Reload the page to check its saved status.', 'warning')
        }
      }
    } finally {
      setBusy(operationKey, false)
    }
  }

  const handleUpdateTruth = async () => {
    if (!activeSessionId || sessionSelectionBlocked) return
    try {
      await updateTruth({ ...runtimeScope, sessionId: activeSessionId, body: {} }).unwrap()
      await refreshAfterMutation('Outcome Studio information updated.')
    } catch (error) {
      notify('Outcome Studio action failed', failureMessage(error), 'error')
    }
  }

  const handleApprove = async (draftRow) => {
    const { draftId } = draftRow || {}
    if (!activeSessionId || !draftId || draftRow.approvalDisabledReason) return false

    const operationKey = `approve:${draftId}`
    setBusy(operationKey)
    try {
      await approveDraft({ ...runtimeScope, sessionId: activeSessionId, draftId, body: {} }).unwrap()
      await refreshAfterMutation('Working draft approved as a governed output.')
      setActiveTab(2)
      return true
    } catch (error) {
      notify('Outcome Studio action failed', failureMessage(error), 'error')
      return false
    } finally {
      setBusy(operationKey, false)
    }
  }

  const handleDiscard = async () => {
    const draftId = draftIdOf(pendingDiscard)
    if (!activeSessionId || sessionSelectionBlocked || !draftId || !pendingDiscard?.updatedAt) return
    try {
      await discardDraft({
        ...runtimeScope,
        sessionId: activeSessionId,
        draftId,
        expectedUpdatedAt: pendingDiscard.updatedAt,
      }).unwrap()
      setPendingDiscard(null)
      await refreshAfterMutation(
        'The draft was retained in history and removed from active work.',
        {
          title: 'Working draft discarded',
          refetchers: [sessionQuery.refetch, studioQuery.refetch],
        },
      )
    } catch (error) {
      notify('Draft discard failed', failureMessage(error), 'error')
    }
  }

  const handleViewAsset = async (asset) => {
    const outcomeAssetId = assetIdOf(asset)
    setSelectedAssetId(outcomeAssetId)
    setAssetPreviewView('CONTENT')
    await Promise.allSettled([
      loadAsset({ ...runtimeScope, outcomeAssetId }),
      loadPreview({ ...runtimeScope, outcomeAssetId }),
    ])
  }

  const handlePreviewDraft = async (draftRow) => {
    const { draft, draftId, previewDisabledReason } = draftRow || {}
    const draftIterationId = String(draft?.currentIterationId || '').trim()
    if (!activeSessionId || !draftId || !draftIterationId || previewDisabledReason) return

    const requestId = draftPreviewRequestRef.current + 1
    draftPreviewRequestRef.current = requestId
    requestedDraftIterationRef.current = draftIterationId
    currentSelectedDraftIterationRef.current = draftIterationId
    setSelectedDraftId(draftId)
    setSelectedDraftPreview(null)
    setSelectedDraftCompare(null)
    setDraftPreviewView('CONTENT')
    setDraftPreviewError(null)
    setDraftCompareError(null)
    const operationKey = `preview:${draftId}`
    setBusy(operationKey)
    try {
      const [previewResult, compareResult] = await Promise.allSettled([
        loadDraftPreview({
          ...runtimeScope,
          sessionId: activeSessionId,
          draftId,
        }).unwrap(),
        loadDraftCompare({
          ...runtimeScope,
          sessionId: activeSessionId,
          draftId,
        }).unwrap(),
      ])
      if (
        draftPreviewRequestRef.current !== requestId
        || currentSelectedDraftIterationRef.current !== draftIterationId
      ) return
      if (previewResult.status === 'rejected') throw previewResult.reason
      setSelectedDraftPreview(payload(previewResult.value))
      if (compareResult.status === 'fulfilled') {
        setSelectedDraftCompare(payload(compareResult.value))
      } else if (compareBlockerOf(compareResult.reason) !== 'OUTCOME_DRAFT_PREVIOUS_ITERATION_MISSING') {
        setDraftCompareError(compareResult.reason)
      }
    } catch (error) {
      if (draftPreviewRequestRef.current !== requestId) return
      setDraftPreviewError(error)
    } finally {
      if (draftPreviewRequestRef.current === requestId) setBusy(operationKey, false)
    }
  }

  const handlePublish = async (asset) => {
    const outcomeAssetId = assetIdOf(asset)
    if (
      !outcomeAssetId
      || !asset?.currentVersionId
      || !isInformationCurrent(asset)
      || asset?.distributionAvailable === false
      || token(asset?.status) === 'PUBLISHED'
    ) return
    const operationKey = `publish:${outcomeAssetId}`
    setBusy(operationKey)
    try {
      await publishAsset({ ...runtimeScope, outcomeAssetId, body: {} }).unwrap()
      await refreshAfterMutation('Approved output published.')
    } catch (error) {
      notify('Publish failed', failureMessage(error), 'error')
    } finally {
      setBusy(operationKey, false)
    }
  }

  const handleExport = async (asset, formatDescriptor) => {
    const outcomeAssetId = assetIdOf(asset)
    if (
      !outcomeAssetId
      || !asset?.currentVersionId
      || !isInformationCurrent(asset)
      || asset?.distributionAvailable === false
    ) return
    const format = token(formatDescriptor?.format)
    const operationKey = `export:${outcomeAssetId}:${format}`
    setBusy(operationKey)
    try {
      const response = await (GOVERNED_RENDER_FORMATS.has(format)
        ? renderAsset({ ...runtimeScope, outcomeAssetId, format }).unwrap()
        : exportAsset({ ...runtimeScope, outcomeAssetId, format }).unwrap())
      const exported = payload(response)
      const extension = String(formatDescriptor?.extension || format).toLowerCase()
      const filename = downloadExport(
        exported,
        `${runtimeInstanceId || 'outcome'}.${extension}`,
        formatDescriptor?.mimeType,
      )
      notify('Export ready', filename)
    } catch (error) {
      notify('Export failed', failureMessage(error), 'error')
    } finally {
      setBusy(operationKey, false)
    }
  }

  const renderDraftPreviewBody = (preview) => (
    String(preview?.markdown || '').trim()
      ? <div className="outcome-studio-workspace__preview-body outcome-studio-workspace__preview-body--markdown">{renderSafeMarkdown(preview.markdown, { headingOffset: preview.markdownHeadingOffset === 0 ? 0 : 3, sourceQuoteFormat: preview.sourceQuoteFormat })}</div>
      : preview?.sections?.length
        ? <div className="outcome-studio-workspace__preview-body">{preview.sections.map((section) => <section key={section.key || section.label}><h4>{section.label}</h4><p>{section.body}</p></section>)}</div>
        : <Status variant="neutral" size="sm">Preview content is not available for this version.</Status>
  )

  const renderDraftGovernanceView = () => {
    const draft = selectedDraftRow?.draft || {}
    const versionBound = Boolean(selectedDraftPreview?.draftIterationId)
      && selectedDraftPreview.draftIterationId === draft.currentIterationId
    const contentReviewPassed = token(draft.contentReview?.result) === 'ALLOW'
    const executionPassed = isExecutionApprovalReady(draft)
    return (
      <div className="outcome-studio-workspace__draft-governance-view">
        <dl className="outcome-studio-workspace__draft-governance-list">
          <div><dt>Draft identity</dt><dd>{draft.draftId || 'Not recorded'}</dd></div>
          <div><dt>Current version</dt><dd>v{draft.currentIterationNumber || 1} · {draft.currentIterationId || 'Not recorded'}</dd></div>
          <div><dt>Content review</dt><dd><Status variant={statusVariant(draft.contentReview?.result)} size="sm">{formatRuntimeTokenLabel(draft.contentReview?.result || 'NOT_RECORDED')}</Status></dd></div>
          <div><dt>Execution approval readiness</dt><dd><Status variant={statusVariant(draft.approvalReadiness?.status)} size="sm">{formatRuntimeTokenLabel(draft.approvalReadiness?.status || 'NOT_RECORDED')}</Status></dd></div>
        </dl>
        <ul className="outcome-studio-workspace__draft-governance-checks" aria-label="Working draft governance checks">
          <li>{renderEvidenceAcknowledgement(versionBound, `Current draft version binding: ${versionBound ? 'passed' : 'not passed'}`)}<span>Current preview is bound to the persisted draft iteration.</span></li>
          <li>{renderEvidenceAcknowledgement(contentReviewPassed, `Customer content review: ${contentReviewPassed ? 'passed' : 'not passed'}`)}<span>Customer content review is {contentReviewPassed ? 'allowed' : 'not passed'}.</span></li>
          <li>{renderEvidenceAcknowledgement(executionPassed, `Execution evidence: ${executionPassed ? 'passed' : 'not passed'}`)}<span>Required execution evidence for this exact version is {executionPassed ? 'recorded' : 'not recorded'}.</span></li>
        </ul>
        <p className="outcome-studio-workspace__draft-governance-note">Governance metadata is shown here and in the readiness path; it is not included in customer content.</p>
      </div>
    )
  }

  const renderDraftCompareView = () => {
    if (draftCompareError) {
      return <div className="outcome-studio-workspace__error"><Status variant="error" size="sm" showIcon>Draft comparison is temporarily unavailable.</Status><ErrorSupportPanel error={normalizeError(draftCompareError)} context="outcome-studio-draft-compare" /></div>
    }
    if (!selectedDraftCompare?.compareAvailable) {
      return <Status variant="neutral" size="sm">Compare is unavailable until a conversational revision creates a previous draft version.</Status>
    }
    return (
      <div className="outcome-studio-workspace__draft-compare-grid" aria-label="Working draft version comparison">
        {[['from', selectedDraftCompare.from, 'Previous version'], ['to', selectedDraftCompare.to, 'Current version']].map(([key, version, label]) => (
          <article key={key} className="outcome-studio-workspace__draft-compare-column">
            <header><div><span className="outcome-studio-workspace__kicker">{label}</span><h4>{version?.title || 'Working draft'}</h4></div><Status variant="info" size="sm">v{version?.iterationNumber || '?'}</Status></header>
            {renderDraftPreviewBody(version)}
          </article>
        ))}
      </div>
    )
  }

  const renderApprovedAssetGovernanceView = () => {
    const asset = selectedAssetDetail || selectedAsset || {}
    const versions = Array.isArray(asset.versions) ? asset.versions : EMPTY_ARRAY
    const currentVersion = versions.find(
      (version) => version?.outcomeAssetVersionId === asset.currentVersionId,
    ) || null
    if (versions.length > 0 && !currentVersion) {
      return <Status variant="warning" size="sm">Governance evidence is unavailable for the current approved version.</Status>
    }
    const evidence = currentVersion?.governanceEvidence || asset.governanceEvidence || {}
    const sourceOutput = evidence.sourceOutput || {}
    const truthBinding = evidence.truthBinding || {}
    const runtimeContext = evidence.runtimeContext || {}
    const knowledgeResolution = evidence.knowledgeResolution || {}
    const governedReasoning = evidence.governedReasoning || {}
    const record = evidence.record || {}
    const stagedPacks = (Array.isArray(evidence.stages) ? evidence.stages : EMPTY_ARRAY)
      .flatMap((stageItem) => Array.isArray(stageItem.knowledgePacks) ? stageItem.knowledgePacks : EMPTY_ARRAY)
    const uniquePacks = Array.from(new Map(stagedPacks.map((pack) => [
      `${pack.packKey || pack.label || 'pack'}:${pack.versionId || pack.semanticVersion || ''}`,
      pack,
    ])).values())
    const assetIdentity = asset.outcomeAssetId || record.id
    const versionIdentity = currentVersion?.outcomeAssetVersionId || asset.currentVersionId || record.iterationId
    const versionNumber = currentVersion?.versionNumber || asset.currentVersionNumber || record.versionNumber
    const valueOrNotRecorded = (value) => value || 'Not recorded'
    return (
      <div className="outcome-studio-workspace__asset-governance-view">
        <dl className="outcome-studio-workspace__asset-governance-list">
          <div><dt>Asset identity</dt><dd>{valueOrNotRecorded(assetIdentity)}</dd></div>
          <div><dt>Approved version</dt><dd>v{versionNumber || '?'} · {valueOrNotRecorded(versionIdentity)}</dd></div>
          <div><dt>Source deliverable</dt><dd><Status variant={statusVariant(sourceOutput.status)} size="sm">{formatRuntimeTokenLabel(sourceOutput.status || 'NOT_RECORDED')}</Status><span>{valueOrNotRecorded(sourceOutput.outputTypeLabel || sourceOutput.outputTypeKey || sourceOutput.outputAssetId)}</span></dd></div>
          <div><dt>Verified information / Certified Truth</dt><dd><Status variant={statusVariant(truthBinding.currentness || truthBinding.status)} size="sm">{formatRuntimeTokenLabel(truthBinding.currentness || truthBinding.status || 'NOT_RECORDED')}</Status><span>{valueOrNotRecorded([truthBinding.status, truthBinding.truthSignatureId].filter(Boolean).join(' · '))}</span></dd></div>
          <div><dt>Runtime context</dt><dd>{valueOrNotRecorded([runtimeContext.runtimeInstanceKey, runtimeContext.runtimeType, runtimeContext.frameworkKey, runtimeContext.packageKey, runtimeContext.packageVersion].filter(Boolean).join(' · '))}</dd></div>
          <div><dt>Knowledge resolution</dt><dd><Status variant={statusVariant(knowledgeResolution.status)} size="sm">{formatRuntimeTokenLabel(knowledgeResolution.status || 'NOT_RECORDED')}</Status><span>{valueOrNotRecorded([knowledgeResolution.manifestKey, knowledgeResolution.manifestVersion, knowledgeResolution.policyVersion].filter(Boolean).join(' · '))}</span></dd></div>
          <div><dt>Governed reasoning chain</dt><dd><Status variant={statusVariant(governedReasoning.executionId || governedReasoning.runtimeArtifactId ? 'RECORDED' : 'NOT_RECORDED')} size="sm">{formatRuntimeTokenLabel(governedReasoning.executionId || governedReasoning.runtimeArtifactId ? 'RECORDED' : 'NOT_RECORDED')}</Status><span>{valueOrNotRecorded([governedReasoning.executionId, governedReasoning.runtimeArtifactId, governedReasoning.providerMode].filter(Boolean).join(' · '))}</span></dd></div>
          <div><dt>Content validation</dt><dd><Status variant={statusVariant(asset.contentReview?.result || currentVersion?.contentReview?.result)} size="sm">{formatRuntimeTokenLabel(asset.contentReview?.result || currentVersion?.contentReview?.result || 'NOT_RECORDED')}</Status><span>{valueOrNotRecorded(asset.contentReview?.checkedAt || currentVersion?.contentReview?.checkedAt)}</span></dd></div>
        </dl>
        <div className="outcome-studio-workspace__asset-governance-section">
          <div className="outcome-studio-workspace__panel-heading"><div><h4>Knowledge Pack execution</h4><p>Server-projected binding and execution evidence for this approved asset version.</p></div><Status variant={uniquePacks.length ? 'info' : 'neutral'} size="sm">{uniquePacks.length} pack{uniquePacks.length === 1 ? '' : 's'}</Status></div>
          {uniquePacks.length ? (
            <ul className="outcome-studio-workspace__asset-governance-packs" aria-label="Approved asset Knowledge Pack execution">
                  {uniquePacks.map((pack) => {
                const hasReceipt = Array.isArray(pack.executionChecks) && pack.executionChecks.length > 0
                const passed = hasReceipt && isExecutionPassed(pack.executionStatus)
                return <li key={`${pack.packKey || pack.label}-${pack.versionId || pack.semanticVersion}`}>
                  {renderEvidenceAcknowledgement(passed, `${pack.label || pack.packKey}: ${passed ? 'execution passed' : hasReceipt ? 'execution not passed' : 'execution not recorded'}`)}
                  <span><strong>{pack.label || pack.packKey || 'Knowledge Pack'}</strong><small>{valueOrNotRecorded([pack.packKey, pack.semanticVersion ? `v${pack.semanticVersion}` : '', pack.executionStatus ? formatRuntimeTokenLabel(pack.executionStatus) : ''].filter(Boolean).join(' · '))}</small></span>
                </li>
              })}
            </ul>
          ) : <Status variant="neutral" size="sm">Knowledge Pack execution is not recorded for this asset version.</Status>}
        </div>
        <p className="outcome-studio-workspace__draft-governance-note">This view contains governance and linkage metadata only. The Content view remains the customer-facing body.</p>
      </div>
    )
  }

  const renderSummary = () => {
    const frameworkHandoff = readiness.frameworkHandoff || {}
    const sourceOutput = information.sourceOutput || null
    const frameworkHandoffStatus = formatRuntimeTokenLabel(frameworkHandoff.status || 'UNKNOWN')
    const frameworkHandoffCurrentness = formatRuntimeTokenLabel(frameworkHandoff.currentness || 'UNKNOWN')
    const frameworkHandoffContractVersion = frameworkHandoff.contractVersion || 'Contract not recorded'
    return (
      <section className="outcome-studio-workspace__summary" aria-label="Outcome Studio readiness and information">
      <div className="outcome-studio-workspace__summary-copy">
        <span>Readiness</span>
        <strong>{readiness.summary || 'Outcome Studio readiness is being evaluated.'}</strong>
      </div>
      <dl className="outcome-studio-workspace__summary-list">
        <div>
          <dt>Workspace availability</dt>
          <dd><Status variant={statusVariant(readiness.state)} size="sm" showIcon>{token(readiness.state) === 'READY' ? 'Available' : formatRuntimeTokenLabel(readiness.state || 'UNKNOWN')}</Status></dd>
        </div>
        <div>
          <dt>Request drafting readiness</dt>
          <dd><Status variant={!activeSessionId && !planning ? 'neutral' : responseGenerationAvailable ? 'success' : 'warning'} size="sm" showIcon>{!activeSessionId && !planning ? 'No request selected' : responseGenerationAvailable ? 'Ready to generate' : 'Blocked'}</Status></dd>
          {(activeSessionId || planning) && generationBlockedReason ? <dd>{generationBlockedReason}</dd> : null}
        </div>
        <div>
          <dt>Information</dt>
          <dd>{formatRuntimeTokenLabel(information.currentness || information.status || 'UNKNOWN')}</dd>
        </div>
        <div>
          <dt>Deliverables</dt>
          <dd>{deliverables.length} available</dd>
        </div>
        <div>
          <dt>Framework handoff</dt>
          <dd>
            <Status variant={statusVariant(frameworkHandoff.status)} size="sm" showIcon>
              {frameworkHandoffStatus}
            </Status>
            <small className="outcome-studio-workspace__summary-detail">
              {frameworkHandoffCurrentness !== frameworkHandoffStatus ? `${frameworkHandoffCurrentness} · ` : ''}
              {frameworkHandoffContractVersion}
            </small>
          </dd>
        </div>
        <div>
          <dt>Evidence readiness</dt>
          <dd>
            {frameworkHandoff.evidenceReadiness?.status
              ? [
                  formatRuntimeTokenLabel(frameworkHandoff.evidenceReadiness.status),
                  frameworkHandoff.evidenceReadiness.unresolvedContradictionCount
                    ? `${frameworkHandoff.evidenceReadiness.unresolvedContradictionCount} unresolved contradiction candidates`
                    : '',
                  Array.isArray(frameworkHandoff.evidenceReadiness.missingDomains)
                    && frameworkHandoff.evidenceReadiness.missingDomains.length > 0
                    ? `missing ${frameworkHandoff.evidenceReadiness.missingDomains.join(', ')}`
                    : '',
                ].filter(Boolean).join(' · ')
              : 'Not recorded'}
          </dd>
        </div>
        {frameworkHandoff.runtimeIntegrity?.outputRequirements ? (
          <div>
            <dt>Output requirements</dt>
            <dd>
              {formatRuntimeTokenLabel(frameworkHandoff.runtimeIntegrity.outputRequirements.status || 'NOT_RECORDED')}
              <small className="outcome-studio-workspace__summary-detail">
                generated {frameworkHandoff.runtimeIntegrity.outputRequirements.generatedPresent ? 'recorded' : 'not recorded'} · accepted {frameworkHandoff.runtimeIntegrity.outputRequirements.acceptedPresent ? 'recorded' : 'not recorded'}
              </small>
            </dd>
          </div>
        ) : null}
        {frameworkHandoff.runtimeIntegrity?.workspaceScope ? (
          <div>
            <dt>Workspace scope</dt>
            <dd>{formatRuntimeTokenLabel(frameworkHandoff.runtimeIntegrity.workspaceScope.status || 'UNKNOWN')}</dd>
          </div>
        ) : null}
        {frameworkHandoff.runtimeIntegrity?.outputContract ? (
          <div>
            <dt>Handoff output contract</dt>
            <dd>{formatRuntimeTokenLabel(frameworkHandoff.runtimeIntegrity.outputContract.state || 'UNSELECTED_CONTEXT')}</dd>
          </div>
        ) : null}
        {frameworkHandoff.handoffId ? (
          <div>
            <dt>Handoff identity</dt>
            <dd>
              {frameworkHandoff.handoffId}
              <small className="outcome-studio-workspace__summary-detail">
                revision {frameworkHandoff.runtimeIntegrity?.runtimeRevision || 'not recorded'}
              </small>
            </dd>
          </div>
        ) : null}
        {frameworkHandoff.runtimeIntegrity?.malformedScopedViewKeys?.length ? (
          <div>
            <dt>Malformed scoped views</dt>
            <dd>{frameworkHandoff.runtimeIntegrity.malformedScopedViewKeys.join(', ')}</dd>
          </div>
        ) : null}
        <div>
          <dt>Source context</dt>
          <dd>{sourceContextLabelOf(sourceOutput)}</dd>
        </div>
        </dl>
        {readiness.blockers?.length ? (
          <ul className="outcome-studio-workspace__messages" aria-label="Outcome Studio blockers">
            {readiness.blockers.map((blocker) => <li key={blocker.code || blocker.message}>{blocker.message}</li>)}
          </ul>
        ) : null}
      </section>
    )
  }

  const renderStageTracker = () => (
    <section className="outcome-studio-workspace__stage-tracker" aria-label="Outcome Studio stage progress">
      <div className="outcome-studio-workspace__stage-heading">
        <div>
          <span className="outcome-studio-workspace__kicker">Governed progression</span>
          <h2>Outcome readiness path</h2>
          <p>Each stage is shown from the current server-owned session and readiness state. A mandatory blocked stage prevents a governed outcome.</p>
          <p className="outcome-studio-workspace__stage-acknowledgement-legend" aria-label="Stage result legend">
            <span><MdCheck aria-hidden="true" /> Tick = the displayed stage passed; pre-generation checks are not draft execution receipts</span>
            <span><MdClose aria-hidden="true" /> Cross = not passed</span>
          </p>
          {studio?.governanceEvidence?.notice ? <p className="outcome-studio-workspace__stage-evidence-notice">{studio.governanceEvidence.notice}</p> : null}
        </div>
        <Status variant={stageTracker.every(({ status }) => isStagePassed(status)) ? 'success' : 'warning'} size="sm" showIcon>
          {stageTracker.filter(({ status }) => isStagePassed(status)).length}/{stageTracker.length} stages passed
        </Status>
      </div>
      <ol className="outcome-studio-workspace__stage-list">
        {stageTracker.map((item, index) => (
          <li key={item.key} className={`outcome-studio-workspace__stage outcome-studio-workspace__stage--${item.status.toLowerCase()}`}>
            <div className="outcome-studio-workspace__stage-index" aria-hidden="true">{index + 1}</div>
            <div className="outcome-studio-workspace__stage-copy">
              <div className="outcome-studio-workspace__stage-title">
                <div className="outcome-studio-workspace__stage-title-label">
                  <span
                    className={`outcome-studio-workspace__stage-acknowledgement outcome-studio-workspace__stage-acknowledgement--${isStagePassed(item.status) ? 'complete' : 'incomplete'}`}
                    role="img"
                    aria-label={`${item.label}: ${isStagePassed(item.status) ? 'passed' : 'not passed'}`}
                  >
                    {isStagePassed(item.status) ? <MdCheck aria-hidden="true" /> : <MdClose aria-hidden="true" />}
                  </span>
                  <h3>{item.label}</h3>
                </div>
                <Status variant={statusVariant(item.status)} size="sm" showIcon>{item.statusLabel}</Status>
              </div>
              <p>{item.message}</p>
              {item.nextAction ? <p className="outcome-studio-workspace__stage-next">Next: {item.nextAction}</p> : null}
              {item.evidence ? (
                <div className="outcome-studio-workspace__stage-evidence">
                  <button
                    type="button"
                    className="outcome-studio-workspace__stage-evidence-trigger"
                    aria-haspopup="dialog"
                    aria-label={`${item.label} evidence details`}
                    aria-expanded={openEvidenceStageKey === item.key}
                    aria-controls={evidenceDialogIdOf(item.key)}
                    onClick={() => setOpenEvidenceStageKey(item.key)}
                  >
                    <span>Evidence details</span>
                    <small>{item.evidence.knowledgePacks?.length || 0} Knowledge Packs · {item.evidence.inputs?.length || 0} recorded inputs</small>
                  </button>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {stageTracker.map((item) => {
        if (!item.evidence) return null
        const dialogId = evidenceDialogIdOf(item.key)
        const titleId = `${dialogId}-title`
        return (
          <Dialog
            key={dialogId}
            id={dialogId}
            open={openEvidenceStageKey === item.key}
            onClose={() => setOpenEvidenceStageKey('')}
            size="xl"
            aria-labelledby={titleId}
          >
            <Dialog.Header>
              <div className="outcome-studio-workspace__stage-evidence-dialog-heading">
                {renderEvidenceAcknowledgement(
                  isStagePassed(item.status),
                  `${item.label}: ${isStagePassed(item.status) ? 'passed' : 'not passed'}`,
                )}
                <div>
                  <h2 id={titleId}>{item.label} evidence</h2>
                  <p className="outcome-studio-workspace__stage-evidence-dialog-status">{item.statusLabel}</p>
                </div>
              </div>
            </Dialog.Header>
            <Dialog.Body>{renderStageEvidenceContent(item)}</Dialog.Body>
            <Dialog.Footer>
              <Button variant="outline" onClick={() => setOpenEvidenceStageKey('')}>Close</Button>
            </Dialog.Footer>
          </Dialog>
        )
      })}
    </section>
  )

  if (loading) {
    return <div className="outcome-studio-workspace__state" role="status"><Spinner size="lg" aria-label="Loading Outcome Studio" /></div>
  }

  if (pageError) {
    return (
      <section className="outcome-studio-workspace outcome-studio-workspace--state">
        <Status variant="error" showIcon>{failureMessage(pageError)}</Status>
        <Button variant="outline" leftIcon={<MdArrowBack aria-hidden="true" />} onClick={() => navigate(getOutcomeStudioReturnTarget(runtimeInstanceId), { state: location.state?.returnState })}>Return to Execution Workspace</Button>
      </section>
    )
  }

  return (
    <section className="outcome-studio-workspace">
      <header className="outcome-studio-workspace__header">
        <div>
          <p className="outcome-studio-workspace__kicker">Customer workspace</p>
          <h1>Outcome Studio</h1>
          <p>Shape, review, and approve business deliverables using verified information.</p>
        </div>
        <Button variant="outline" size="sm" leftIcon={<MdArrowBack aria-hidden="true" />} onClick={() => navigate(getOutcomeStudioReturnTarget(runtimeInstanceId), { state: location.state?.returnState })}>Execution Workspace</Button>
      </header>

      {renderSummary()}
      {renderStageTracker()}

      <div className="outcome-studio-workspace__main">
        <TabView activeTab={activeTab} onTabChange={setActiveTab} aria-label="Outcome Studio sections">
          <TabView.Tab label="Conversation">
            <section className="outcome-studio-workspace__panel" aria-label="Outcome Studio conversation">
              <div className="outcome-studio-workspace__panel-heading">
                <div><h2>Conversation</h2><p>Describe the business outcome and refine it over multiple requests.</p></div>
                {activeSessionId ? <Status variant="success" size="sm" showIcon>Session active</Status> : <Status variant="neutral" size="sm">No active session</Status>}
              </div>
              {sessionSelectionBlocked ? <div role="status" className="outcome-studio-workspace__notice">
                {explicitSessionId && (sessionQuery.isLoading || sessionQuery.isFetching)
                  ? 'Loading the selected session.'
                  : 'The selected session is unavailable. Refresh the page to check this session.'}
              </div> : null}
              {!isSessionInformationCurrent && activeSessionId ? (
                <div className="outcome-studio-workspace__notice">
                  <Status variant="warning" size="sm" showIcon>Information out of date</Status>
                  <Button variant="outline" size="sm" loading={updateTruthState.isLoading} leftIcon={<MdRefresh aria-hidden="true" />} onClick={handleUpdateTruth}>Use latest information</Button>
                </div>
              ) : null}
              <div className="outcome-studio-workspace__composer">
                <div ref={planningRegionRef} role="status" aria-live="polite" aria-atomic="true" tabIndex={-1}>
                {planning ? <section aria-label={planningBlocked ? 'Blocked request planning' : 'Request plan'} className="outcome-studio-workspace__notice">
                  <div><Status variant={planning.status === 'SAVED' && token(planning.execution?.status) === 'READY' ? 'success' : 'warning'} size="sm">{planning.status === 'SAVED' ? 'Plan saved' : formatRuntimeTokenLabel(planning.status)}</Status>
                    {planningBlocked ? <><h3>Request planning is blocked</h3><ul>{planning.blockers.map((code) => <li key={code}>{blockedPlanningReason(code)}</li>)}</ul>
                      <p>This planning step has not saved a new plan or started draft generation. Resolve the reported planning boundary, then check the same request again. To change its instructions, start a revised request.</p>
                      {!planning.intent?.originalRequest ? <p>Original request: {planningOriginalRequest}</p> : null}</> : null}
                    {planning.question && (!planningBlocked || blockedPlanningQuestions.has(planning.question)) ? <p>{planning.question}</p> : null}
                    {!planningBlocked && planning.message ? <p>{planning.message}</p> : null}
                    {planning.intent && typeof planning.intent === 'object' ? <dl>{planningIntentSummary(planning.intent).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatPlanningIntentValue(value)}</dd></div>)}</dl> : null}
                    {planning.plan ? <p>Plan version {planning.plan.planVersion}. Clarification receipt recorded.</p> : null}
                    {(planning.plan?.evidenceToMeaning || planning.evidenceToMeaning) ? <EvidenceReadiness evidence={planning.plan?.evidenceToMeaning || planning.evidenceToMeaning} currentSnapshot={planning.plan?.currentSnapshotReadiness} /> : null}
                    <SourceAssertionProposal proposal={sourceProposal} required={sourceProposalRequired} />
                    {planning.status === 'SAVED' && token(planning.execution?.status) === 'BLOCKED' ? <p>{preciseGenerationBlocker({ clarificationPassed, informationCurrent: isSessionInformationCurrent, planning, readiness: dedicatedReadiness, studio })}</p> : null}
                  </div>
                  <ButtonGroup><Button variant="outline" disabled={planningBusy || sessionSelectionBlocked} onClick={() => { planningSequence.current += 1; setPlanning(null); setSelectedDraftId(''); setPrompt(planningBlocked ? planningOriginalRequest : ''); setPlanningOriginalRequest(''); setComposerError(''); setUncertainPrompt('') }}>{planningBlocked ? 'Start a revised request' : 'New request'}</Button>
                    {planningBlocked ? <Button variant="outline" loading={planningBusy} disabled={planningBusy || sessionSelectionBlocked || !planningOriginalRequest} onClick={() => handlePlanStep('ANSWER')}>Check planning again</Button> : null}
                    {planning.plan ? <Button variant="outline" disabled={planningBusy} onClick={() => handlePlanStep('RETRIEVE')}>Retrieve saved plan</Button> : null}
                  </ButtonGroup>
                </section> : null}
                </div>
                <Textarea
                  id="outcome-studio-request"
                  label="Your request"
                  value={prompt}
                  rows={5}
                  maxLength={studio?.conversation?.requestMaxLength || 2000}
                  disabled={planningBlocked || sessionSelectionBlocked || planningBusy || requestSubmitting || (revisionMode && !conversationEnabled)}
                  error={composerError}
                  helperText={planningBlocked ? 'The original request is preserved. Start a revised request to edit its instructions.' : revisionMode ? 'Describe the revision to the current working draft.' : planning?.status === 'CONFIRMATION_REQUIRED' ? 'Describe an amendment and apply it, or confirm the prefilled request plan. No output is generated.' : planning?.status === 'SAVED' ? 'To change this request, state the re-resolution reason below. Start a new request for an independent plan.' : 'Describe the output you want. We will ask only for required missing facts before you confirm a plan. No output is generated.'}
                  onChange={(event) => {
                    setPrompt(event.target.value)
                    setComposerError('')
                    setUncertainPrompt('')
                  }}
                />
                {revisionMode ? <div className="outcome-studio-workspace__asset-binding" role="status"><Status variant="info" size="sm" showIcon>Composer bound to current draft</Status><span>{selectedDraftRow.draft.title || selectedDraftRow.draft.outputTypeLabel || 'Working draft'} · v{selectedDraftRow.draft.currentIterationNumber || 1}</span><small>Submitting a revision keeps the same governed asset identity and creates the next draft version.</small></div> : null}
                <ButtonGroup align="end" stackOnMobile fullWidthOnMobile>
                  {revisionMode ? <Button variant="outline" disabled={requestSubmitting} onClick={() => { setSelectedDraftId(''); setPrompt(''); setComposerError(''); setUncertainPrompt('') }}>New request</Button> : null}
                  {!revisionMode && planning?.status === 'CONFIRMATION_REQUIRED' ? <Button variant="outline" disabled={planningBusy || !prompt.trim()} onClick={() => handlePlanStep('RE_RESOLVE')}>Apply amendment</Button> : null}
                  {!planningBlocked ? <Button
                    loading={planningBusy || requestSubmitting || submitState.isLoading}
                    disabled={
                      sessionSelectionBlocked || !runtimeScopeReady || (revisionMode
                        ? !prompt.trim() || !conversationEnabled || normalizeRequestText(uncertainPrompt) === normalizeRequestText(prompt)
                        : planning?.status === 'CONFIRMATION_REQUIRED' ? Boolean(prompt.trim()) || sourceProposalUnavailable : !prompt.trim())
                    }
                    leftIcon={<MdPlayArrow aria-hidden="true" />}
                    onClick={revisionMode ? handleSubmit : () => handlePlanStep(planning?.status === 'CONFIRMATION_REQUIRED' ? 'CONFIRM' : planning?.status === 'SAVED' ? 'RE_RESOLVE' : 'ANSWER')}
                  >
                    {revisionMode ? 'Submit revision' : planning?.status === 'CONFIRMATION_REQUIRED' ? 'Confirm and save plan' : planning?.status === 'SAVED' ? 'Re-resolve request' : planning ? 'Continue planning' : 'Plan request'}
                  </Button> : null}
                </ButtonGroup>
              </div>
              {!planning && session?.requestPlan?.requestId && session?.requestPlan?.planId ? <Button
                variant="outline" disabled={planningBusy || !runtimeScopeReady}
                onClick={() => handlePlanStep('RETRIEVE', session.requestPlan)}
              >Retrieve saved plan</Button> : null}
              <div className="outcome-studio-workspace__history">
                <h3>Session request history</h3>
                {generationBlockedReason && activeSessionId ? <p id="outcome-generation-blocked-reason">{generationBlockedReason}</p> : null}
                {sessionQuery.error ? (
                  <div className="outcome-studio-workspace__error">
                    <Status variant="error" size="sm" showIcon>Conversation could not be loaded.</Status>
                    <ErrorSupportPanel error={normalizeError(sessionQuery.error)} context="outcome-studio-session" />
                  </div>
                ) : sessionQuery.isLoading ? <Spinner size="sm" aria-label="Loading conversation" /> : requestMessages.length ? (
                  <ol id="outcome-studio-request-history" aria-label="Outcome Studio session request history">
                    {visibleMessages.map((message) => {
                      const messageId = idOf(message, ['messageId', 'id', '_id'])
                      const messageContent = String(message.content || message.prompt || '').trim() || 'Request unavailable'
                      const isPending = token(message.responseStatus) === 'PENDING_RESPONSE'
                      const isGenerating = isBusy(`generate:${messageId}`)
                      const statusLabel = isGenerating
                        ? 'Generating draft'
                        : isPending
                          ? generationBlockedReason ? 'Generation blocked' : 'Ready to generate'
                          : token(message.responseStatus) === 'RESPONSE_GENERATED'
                            ? 'Draft created'
                            : formatRuntimeTokenLabel(message.responseStatus || message.status)
                      const statusDescription = isGenerating
                        ? 'Your draft is being created. This may take a moment.'
                        : isPending
                          ? generationBlockedReason || 'No draft has been created for this request yet.'
                          : token(message.responseStatus) === 'RESPONSE_GENERATED'
                            ? 'A draft was created from this request.'
                            : ''
                      return (
                        <li key={messageId}>
                          <div>
                            <strong>{messageContent}</strong>
                            <span className="outcome-studio-workspace__request-time">{formatDateTime(message.submittedAt, 'Time unavailable')}</span>
                          </div>
                          <div>
                            <Status variant={isGenerating ? 'warning' : statusVariant(message.responseStatus || message.status)} size="sm">
                              {statusLabel}
                            </Status>
                            {statusDescription ? <p className="outcome-studio-workspace__request-status-copy">{statusDescription}</p> : null}
                            {isPending ? (
                              <Button
                                size="sm"
                                loading={isGenerating}
                                disabled={Boolean(generationBlockedReason)}
                                aria-describedby={generationBlockedReason ? 'outcome-generation-blocked-reason' : undefined}
                                onClick={() => handleGenerate(message)}
                              >
                                Generate draft
                              </Button>
                            ) : null}
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                ) : <Status variant="neutral" size="sm">No session requests yet</Status>}
                {requestMessages.length > REQUEST_HISTORY_PREVIEW_LIMIT ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-controls="outcome-studio-request-history"
                    aria-expanded={showAllRequests}
                    onClick={() => setShowAllRequests((current) => !current)}
                  >
                    {showAllRequests ? 'Show recent requests' : 'View all requests'}
                  </Button>
                ) : null}
              </div>
            </section>
          </TabView.Tab>

          <TabView.Tab label="Working Drafts">
            <section className="outcome-studio-workspace__panel" aria-label="Outcome Studio working drafts">
              <div className="outcome-studio-workspace__panel-heading"><div><h2>Working Drafts</h2><p>Review active drafts before creating an immutable approved output.</p></div><Status variant={readyDraftCount ? 'success' : draftRows.length ? 'warning' : 'neutral'} size="sm">{readyDraftCount} ready to approve · {unavailableDraftCount} unavailable</Status></div>
              {sessionQuery.error ? (
                <div className="outcome-studio-workspace__error">
                  <Status variant="error" size="sm" showIcon>Working drafts could not be loaded.</Status>
                  <ErrorSupportPanel error={normalizeError(sessionQuery.error)} context="outcome-studio-session" />
                </div>
              ) : sessionQuery.isLoading ? <Spinner size="sm" aria-label="Loading working drafts" /> : draftRows.length ? (
                <ul className="outcome-studio-workspace__items" aria-label="Working drafts">
                  {draftRows.map((draftRow) => {
                    const { approvalDisabledReason, draft, draftId, informationCurrentness, key, previewDisabledReason, readyToApprove } = draftRow
                    const approvalReasonId = `outcome-draft-approval-reason-${key}`
                    const previewReasonId = `outcome-draft-preview-reason-${key}`
                    return <li key={key}><div><h3>{draft.title || draft.outputTypeLabel || 'Working draft'}</h3><p>Current iteration {draft.currentIterationNumber || 1} · Updated {formatDateTime(draft.updatedAt, 'Time unavailable')}</p><Status variant={readyToApprove ? 'success' : 'warning'} size="sm">{readyToApprove ? 'Ready to approve' : 'Approval unavailable'}</Status><Status variant={statusVariant(informationCurrentness)} size="sm">Information {formatRuntimeTokenLabel(informationCurrentness)}</Status>{previewDisabledReason ? <p id={previewReasonId}>{previewDisabledReason}</p> : null}{approvalDisabledReason && approvalDisabledReason !== previewDisabledReason ? <p id={approvalReasonId}>{approvalDisabledReason}</p> : null}</div><ButtonGroup align="end"><Button variant="danger" size="sm" leftIcon={<MdDeleteOutline aria-hidden="true" />} disabled={!draftId || !draft.updatedAt || discardState.isLoading} onClick={() => setPendingDiscard(draft)}>Discard</Button><Button variant="outline" size="sm" leftIcon={<MdVisibility aria-hidden="true" />} loading={isBusy(`preview:${draftId}`)} disabled={Boolean(previewDisabledReason)} aria-describedby={previewDisabledReason ? previewReasonId : undefined} onClick={() => handlePreviewDraft(draftRow)}>Preview</Button><Button size="sm" leftIcon={<MdCheckCircle aria-hidden="true" />} loading={isBusy(`approve:${draftId}`)} disabled={Boolean(approvalDisabledReason)} aria-describedby={approvalDisabledReason ? (approvalDisabledReason === previewDisabledReason ? previewReasonId : approvalReasonId) : undefined} onClick={() => handleApprove(draftRow)}>Approve draft</Button></ButtonGroup></li>
                  })}
                </ul>
              ) : <Status variant="neutral" size="sm">No working drafts</Status>}
              {selectedDraftRow ? (
                <section className="outcome-studio-workspace__preview" aria-label="Outcome Studio working draft preview">
                  <div className="outcome-studio-workspace__panel-heading">
                    <div><h3>Working Draft Preview</h3><p>{selectedDraftRow.draft.title || selectedDraftRow.draft.outputTypeLabel || 'Working draft'}</p></div>
                    {isBusy(`preview:${selectedDraftId}`) ? <Spinner size="sm" aria-label="Loading working draft preview" /> : <Status variant={draftPreviewError ? 'error' : selectedDraftPreview ? 'success' : 'neutral'} size="sm">{draftPreviewError ? 'Unavailable' : selectedDraftPreview ? 'Available' : 'Not loaded'}</Status>}
                  </div>
                  <TabView
                    activeTab={draftPreviewTabIndex}
                    onTabChange={(index) => setDraftPreviewView(['CONTENT', 'GOVERNANCE', 'COMPARE'][index])}
                    className="outcome-studio-workspace__draft-view-tabs"
                    aria-label="Working draft views"
                  >
                    <TabView.Tab label="Content">
                      {draftPreviewSupportError ? <div className="outcome-studio-workspace__error"><Status variant="error" size="sm" showIcon>{draftPreviewSupportError.message}</Status><ErrorSupportPanel error={draftPreviewSupportError} context="outcome-studio-draft-preview" /></div> : renderDraftPreviewBody(selectedDraftPreview)}
                    </TabView.Tab>
                    <TabView.Tab label="Governance">
                      {draftPreviewSupportError ? <div className="outcome-studio-workspace__error"><Status variant="error" size="sm" showIcon>{draftPreviewSupportError.message}</Status><ErrorSupportPanel error={draftPreviewSupportError} context="outcome-studio-draft-preview" /></div> : renderDraftGovernanceView()}
                    </TabView.Tab>
                    <TabView.Tab label="Compare" disabled={!selectedDraftCompare}>
                      {draftPreviewSupportError ? <div className="outcome-studio-workspace__error"><Status variant="error" size="sm" showIcon>{draftPreviewSupportError.message}</Status><ErrorSupportPanel error={draftPreviewSupportError} context="outcome-studio-draft-preview" /></div> : renderDraftCompareView()}
                    </TabView.Tab>
                  </TabView>
                </section>
              ) : null}
            </section>
          </TabView.Tab>

          <TabView.Tab label="Approved Outputs">
            <section className="outcome-studio-workspace__panel" aria-label="Outcome Studio approved outputs">
              <div className="outcome-studio-workspace__panel-heading"><div><h2>Approved Outputs</h2><p>Preview, publish, and export approved governed versions.</p></div><Status variant={assets.length ? 'success' : 'neutral'} size="sm">{assets.length} output{assets.length === 1 ? '' : 's'}</Status></div>
              {assets.length ? <ul className="outcome-studio-workspace__items" aria-label="Approved outputs">{assets.map((asset) => {
                const assetId = assetIdOf(asset)
                const formats = Array.isArray(asset.supportedFormats) ? asset.supportedFormats : (deliverables.find((item) => item.key === String(asset.outputTypeCapabilityKey || asset.outputTypeKey || '').toLowerCase())?.formats || EMPTY_ARRAY)
                const distributionReason = !asset.currentVersionId
                  ? 'This output is not ready for distribution yet.'
                  : !isInformationCurrent(asset)
                    ? 'Publish and export are blocked until this output uses current verified business information.'
                    : asset.distributionAvailable === false
                      ? 'Publish and export are unavailable until this output passes customer content review.'
                      : ''
                const previewReason = !asset.currentVersionId
                  ? 'This output is not ready for preview yet.'
                  : !isInformationCurrent(asset)
                    ? 'Preview is blocked until this output uses current verified business information.'
                    : asset.previewAvailable === false
                      ? 'Preview is unavailable until this output passes customer content review.'
                      : ''
                const publishReason = distributionReason || (token(asset.status) === 'PUBLISHED' ? 'This output has already been published.' : '')
                const reasonId = `outcome-output-reason-${assetId}`
                const previewReasonId = `outcome-output-preview-reason-${assetId}`
                return <li key={assetId}><div><h3>{asset.title || asset.outputTypeLabel || 'Approved output'}</h3><p>Version {asset.currentVersionNumber || 1} | Generated {formatDateTime(asset.generatedAt || asset.createdAt, 'Time unavailable')}</p><Status variant={statusVariant(asset.status)} size="sm">{formatRuntimeTokenLabel(asset.status || 'APPROVED')}</Status>{previewReason ? <p id={previewReasonId}>{previewReason}</p> : null}{publishReason && publishReason !== previewReason ? <p id={reasonId}>{publishReason}</p> : null}</div><ButtonGroup align="end"><Button variant="outline" size="sm" leftIcon={<MdVisibility aria-hidden="true" />} disabled={Boolean(previewReason)} aria-describedby={previewReason ? previewReasonId : undefined} onClick={() => handleViewAsset(asset)}>Preview</Button><Button className="outcome-studio-workspace__successor-action" variant="outline" size="sm" leftIcon={<MdRefresh aria-hidden="true" />} disabled={!runtimeScopeReady || !assetId || !asset.currentVersionId} onClick={() => setPendingDuplicate(asset)}>Duplicate as Working Draft — Preserve this version</Button><Button variant="outline" size="sm" leftIcon={<MdPublish aria-hidden="true" />} loading={isBusy(`publish:${assetId}`)} disabled={Boolean(publishReason)} aria-describedby={publishReason ? (publishReason === previewReason ? previewReasonId : reasonId) : undefined} onClick={() => handlePublish(asset)}>Publish</Button>{formats.map((descriptor) => { const format = typeof descriptor === 'string' ? descriptor : descriptor.format; const formatDescriptor = typeof descriptor === 'string' ? { format: descriptor } : descriptor; return <Button key={format} variant="outline" size="sm" leftIcon={<MdDownload aria-hidden="true" />} loading={isBusy(`export:${assetId}:${token(format)}`)} disabled={Boolean(distributionReason)} aria-describedby={distributionReason ? (distributionReason === previewReason ? previewReasonId : reasonId) : undefined} onClick={() => handleExport(asset, formatDescriptor)}>{formatDescriptor.label || formatRuntimeTokenLabel(format)}</Button> })}</ButtonGroup></li>
              })}</ul> : <Status variant="neutral" size="sm">No approved outputs</Status>}
              {selectedAsset ? (
                <section className="outcome-studio-workspace__preview" aria-label="Outcome Studio generated body preview">
                  <div className="outcome-studio-workspace__panel-heading"><div><h3>Generated Body Preview</h3><p>{selectedAsset.title || selectedAsset.outputTypeLabel}</p></div>{previewLoading ? <Spinner size="sm" aria-label="Loading output preview" /> : <Status variant={previewError ? 'error' : selectedPreview?.previewAvailable === false ? 'warning' : selectedPreview ? 'success' : 'neutral'} size="sm">{previewError || selectedPreview?.previewAvailable === false ? 'Unavailable' : selectedPreview ? 'Available' : 'Not loaded'}</Status>}</div>
                  <TabView
                    activeTab={assetPreviewTabIndex}
                    onTabChange={(index) => setAssetPreviewView(index === 1 ? 'GOVERNANCE' : 'CONTENT')}
                    className="outcome-studio-workspace__draft-view-tabs"
                    aria-label="Approved output views"
                  >
                    <TabView.Tab label="Content">
                      {previewError ? <Status variant="error" size="sm" showIcon>{previewFailureMessage(previewError)}</Status> : String(selectedPreview?.markdown || '').trim() ? <div className="outcome-studio-workspace__preview-body outcome-studio-workspace__preview-body--markdown">{renderSafeMarkdown(selectedPreview.markdown, { headingOffset: selectedPreview.markdownHeadingOffset === 0 ? 0 : 3, sourceQuoteFormat: selectedPreview.sourceQuoteFormat })}</div> : selectedPreview?.sections?.length ? <div className="outcome-studio-workspace__preview-body">{selectedPreview.sections.map((section) => <section key={section.key || section.label}><h4>{section.label}</h4><p>{section.body}</p></section>)}</div> : selectedAssetDetail ? <Status variant="neutral" size="sm">Preview content is not available for this version.</Status> : null}
                    </TabView.Tab>
                    <TabView.Tab label="Governance">
                      {renderApprovedAssetGovernanceView()}
                    </TabView.Tab>
                  </TabView>
                </section>
              ) : null}
              {selectedAsset ? <section className="outcome-studio-workspace__preview" aria-label="Outcome Studio render outputs"><div className="outcome-studio-workspace__panel-heading"><div><h3>Render outputs</h3><p>Presentations of the active asset version; governed content remains shared.</p></div>{renderOutputsQuery.isFetching ? <Spinner size="sm" aria-label="Loading render outputs" /> : <Status variant={renderOutputs.length ? 'success' : 'neutral'} size="sm">{renderOutputs.length} recorded</Status>}</div>{renderOutputs.length ? <ul className="outcome-studio-workspace__items" aria-label="Render outputs">{renderOutputs.map((output, index) => <li key={output.renderOutputId || `render-output-${index}`}><div><h4>{formatRuntimeTokenLabel(output.format)}</h4><p>{output.artifact?.filename || 'Artifact recorded'} · Version {output.versionNumber || renderOutputsQuery.data?.data?.versionNumber || selectedAsset.currentVersionNumber || 1}</p></div><Status variant={token(output.status) === 'READY' ? 'success' : token(output.status) === 'SUPERSEDED' ? 'neutral' : 'warning'} size="sm">{formatRuntimeTokenLabel(output.status || 'UNKNOWN')}</Status></li>)}</ul> : <Status variant="neutral" size="sm">No governed render outputs have been recorded for this version.</Status>}</section> : null}
            </section>
          </TabView.Tab>
        </TabView>
      </div>

      {pendingDuplicate ? <DuplicateOutcomeDialog key={planningScopeKey} asset={pendingDuplicate} scope={runtimeScope} onClose={() => setPendingDuplicate(null)} onSaved={() => refreshAfterMutation('The governed successor Working Draft is saved. Review it before separate approval.', { title: 'Working Draft saved' })} /> : null}
      <Dialog open={Boolean(pendingDiscard)} onClose={() => !discardState.isLoading && setPendingDiscard(null)} closeOnBackdropClick={!discardState.isLoading} closeOnEscape={!discardState.isLoading} size="sm" aria-labelledby="discard-outcome-draft-title">
        <Dialog.Header><h2 id="discard-outcome-draft-title">Discard working draft?</h2></Dialog.Header>
        <Dialog.Body><p>The draft will leave active work but remain retained in governed history. This cannot be undone here.</p>{!pendingDiscard?.updatedAt ? <Status variant="error" size="sm" showIcon>The draft must be refreshed before it can be discarded.</Status> : null}</Dialog.Body>
        <Dialog.Footer><Button variant="outline" disabled={discardState.isLoading} onClick={() => setPendingDiscard(null)}>Cancel</Button><Button variant="danger" loading={discardState.isLoading} disabled={!pendingDiscard?.updatedAt} leftIcon={<MdDeleteOutline aria-hidden="true" />} onClick={handleDiscard}>Discard draft</Button></Dialog.Footer>
      </Dialog>
    </section>
  )
}

function OutcomeStudioWorkspace() {
  const { runtimeInstanceId = '' } = useParams()
  const { customerId, tenantId } = useTenantContext()
  const navigate = useNavigate()
  if (!controlledOutcomeRuntimeId(runtimeInstanceId)) return <CustomerOutcomeStudioWorkspace />
  return <section className="outcome-studio-workspace">
    <header className="outcome-studio-workspace__header"><div><h1>Outcome Studio · controlled test</h1>
      <p>Native synthetic receipts, isolated from customer output approval and publication.</p></div>
      <Button variant="outline" onClick={() => navigate(getOutcomeStudioReturnTarget(runtimeInstanceId))}>Execution Workspace</Button>
    </header>
    <PrivateDocxPreviewPanel runtimeInstanceId={runtimeInstanceId} customerId={customerId} tenantId={tenantId} />
    <ControlledOutcomePanel runtimeInstanceId={runtimeInstanceId} customerId={customerId} tenantId={tenantId} />
  </section>
}

OutcomeStudioWorkspace.idOf = idOf

export default OutcomeStudioWorkspace
