import { DISCOVERY_WEBSITE_SOURCE_MAX_COUNT, buildEmptyDiscoveryDraftInputs, formatDocumentSize, DOCUMENT_EXTRACTION_STORAGE_NOTE, DOCUMENT_EXTRACTION_HELPER_TEXT, formatSectionSupportingFileError, formatIntelligenceHubEvidenceError, buildDiscoveryContextReadiness, normalizeWebsiteSourceDrafts, buildDiscoveryInputsPayload } from '../../utils/discoveryAcquisition.js'
import { documentAccept, documentCommandRefused, prepareDocumentSelection, readDocumentUploadPolicy, releaseDocumentUploads, unavailableUploadPolicy, uploadDocuments, uploadLimitsLabel } from '../../utils/documentUploads.js'
import { matchRecordedSectionUpload, matchSectionUploadDocuments } from '../WorkspaceStructure/sectionFilesModel.js'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  MdBolt,
  MdAdd,
  MdAccountTree,
  MdArrowBack,
  MdArrowForward,
  MdCheckCircle,
  MdClose,
  MdCompareArrows,
  MdDelete,
  MdDownload,
  MdDonutLarge,
  MdErrorOutline,
  MdFactCheck,
  MdInfoOutline,
  MdInventory2,
  MdLockOutline,
  MdOutlineHistory,
  MdRefresh,
  MdSave,
  MdArticle,
  MdOutlineWarningAmber,
  MdSource,
  MdUploadFile,
} from 'react-icons/md'
import { Badge } from '../../components/Badge'
import { Button, ButtonGroup } from '../../components/Button'
import { Card } from '../../components/Card'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { CoverageHeatGrid } from '../../components/CoverageHeatGrid'
import { Dialog } from '../../components/Dialog'
import { DocumentUploadPolicyRetry } from '../../components/DocumentUploadPolicyRetry/DocumentUploadPolicyRetry.jsx'
import { ErrorSupportPanel } from '../../components/ErrorSupportPanel'
import { HorizontalScroll } from '../../components/HorizontalScroll'
import { Input } from '../../components/Input'
import { Link } from '../../components/Link'
import { ProgressBar } from '../../components/ProgressBar'
import { Select } from '../../components/Select'
import { Spinner } from '../../components/Spinner'
import { Status } from '../../components/Status'
import { TabView } from '../../components/TabView'
import { Textarea } from '../../components/Textarea'
import { Tooltip } from '../../components/Tooltip'
import { useToaster } from '../../components/Toaster'
import { WorkspaceJourney } from '../../components/WorkspaceJourney/WorkspaceJourney.jsx'
import { getWorkspaceJourneyCompletion } from '../../components/WorkspaceJourney/workspaceJourneyModel.js'
import { WorkspaceCapabilities } from './WorkspaceCapabilities.jsx'
import ControlledOutcomePanel from '../OutcomeStudioWorkspace/ControlledOutcomePanel.jsx'
import { controlledOutcomeRuntimeId, readControlledOutcome } from '../OutcomeStudioWorkspace/controlledOutcomeModel.js'
import { useTenantContext } from '../../hooks/useTenantContext.js'
import { getSessionRevision, subscribeToSession } from '../../utils/tokenStorage.js'
import { createAcquisitionRequestTracker } from '../IntelligenceHub/acquisitionRequestTracker.js'
import { acquisitionRunLabel, readOriginalAcquisitionRun } from '../IntelligenceHub/acquisitionRunContract.js'
import { readEvidenceInventory } from '../IntelligenceHub/evidenceInventoryModel.js'
import {
  useGetDocumentUploadPolicyQuery, useLazyGetAcquisitionRunsQuery, useLazyGetAcquisitionRunQuery,
  useAcceptRuntimeDiscoveryMutation,
  useAcceptRuntimeSectionMutation,
  useClearRuntimeSectionEvidenceMutation,
  useExecuteRuntimeActionMutation,
  useCreateRuntimeOutputRequestMutation,
  useCreateRuntimeRevisionMutation,
  useGenerateRuntimeOutputRequestMutation,
  useGetRuntimeStateBootstrapQuery,
  useGetRuntimeStateEvidenceQuery,
  useGetRuntimeStateEvidenceInventoryQuery,
  useGetReviewCompletionQuery,
  useGetRuntimeSyntheticOutcomeRunQuery,
  useGetRuntimeStateGraphManifestQuery,
  useGetRuntimeStateGraphProjectionQuery,
  useGetRuntimeStateSectionSummaryQuery,
  useGetRuntimeOutputLabQuery,
  useGetRuntimeRendererQuery,
  useGetRuntimeTruthQualityQuery,
  useLazyExportRuntimeOutputAssetQuery,
  useMutateRuntimeStateMutation,
  useResetRuntimeDiscoveryMutation,
  useReviewRuntimeDiscoveryEvidenceMutation,
  useReviewAllRuntimeSectionEvidenceMutation,
  useReviewRuntimeSectionEvidenceMutation,
  useUpdateRuntimeSectionEvidenceMutation,
  useUpdateRuntimeDiscoveryInputsMutation,
} from '../../store/api/runtimeInstanceApi.js'
import {
  DISCOVERY_ACQUISITION_PROFILE_GUIDANCE,
  DISCOVERY_ACQUISITION_PROFILES,
  DISCOVERY_ACQUISITION_PROFILE_OPTIONS,
} from '../../constants/discoveryAcquisitionProfiles.js'
import { formatDateOnly, formatDateTimeParts } from '../../utils/dateTime.js'
import { normalizeError, stripRequestReference } from '../../utils/errors.js'
import {
  formatRuntimeTokenLabel,
  getExecutionWorkspaceDestinationHref,
  getRuntimeInstanceDisplayId,
  getOutcomeStudioRoute,
  getRuntimeWorkspaceRoute,
  getRuntimeStatusVariant,
} from '../../utils/runtimeWorkspace.js'
import './RuntimeWorkspace.css'
import DiscoveryContradictionReview from './DiscoveryContradictionReview'
import { AdvisorRecommendation } from './AdvisorRecommendation.jsx'
import { buildAdvisorRecommendation } from './advisorRecommendationModel.js'

const EMPTY_ARRAY = Object.freeze([])
const RuntimeGraphPanel = lazy(() => import('../../components/RuntimeGraphPanel'))
const RUNTIME_WORKSPACE_BACK_FALLBACK = '/app/workspaces/vmf'
const EXECUTION_WORKSPACE_AREAS = Object.freeze([
  { label: 'Intelligence Hub', destination: 'intelligence' },
  { label: 'Intelligence Quality', destination: 'quality' },
  { label: 'Workspace Structure', destination: 'structure' },
  { label: 'Outcome Studio', destination: 'outcome-studio' },
])
const DISCOVERY_INPUT_LABELS = Object.freeze({
  companyWebsite: 'Company website',
  websiteSources: 'Website sources',
  companyName: 'Company name',
  marketRegion: 'Market / region',
  targetOffer: 'Target product or offer',
  notes: 'Optional notes',
})
const INTELLIGENCE_HUB_LABEL = 'Intelligence Hub'
const INTELLIGENCE_HUB_EVIDENCE_LABEL = `${INTELLIGENCE_HUB_LABEL} evidence`
const INTELLIGENCE_HUB_INPUTS_LABEL = `${INTELLIGENCE_HUB_LABEL} inputs`
const INTELLIGENCE_HUB_TAB_INDEXES = Object.freeze({
  OVERVIEW: 0,
  CONTEXT: 1,
  SOURCES: 2,
  EVIDENCE: 3,
  COVERAGE: 4,
  GOVERNANCE: 5,
})
const normalizeIntelligenceHubDisplayText = (value) =>
  String(value || '').trim().replace(/\bDiscovery\b/g, INTELLIGENCE_HUB_LABEL)

const getRendererPayload = (response) => response?.data ?? null

const getRuntimeWorkspaceBackTarget = (state) => {
  const from = typeof state?.from === 'string' ? state.from.trim() : ''
  const allowedTargets = [RUNTIME_WORKSPACE_BACK_FALLBACK, '/app/dashboard']
  if (allowedTargets.some((target) => from === target || from.startsWith(`${target}?`) || from.startsWith(`${target}#`))) return from
  return RUNTIME_WORKSPACE_BACK_FALLBACK
}

function useWorkbenchDocuments(upload, purpose, sectionKey, permitted) {
  const { runtimeInstanceId, customerId, tenantId, sessionRevision, basis, policy } = upload
  const owner = useRef(null)
  const identity = useMemo(() => ({ runtimeInstanceId, customerId, tenantId, sessionRevision, basis, policy, purpose, sectionKey, permitted }),
    [runtimeInstanceId, customerId, tenantId, sessionRevision, basis, policy, purpose, sectionKey, permitted])
  useLayoutEffect(() => {
    if (!permitted || !policy || !basis) return
    const controller = new AbortController()
    owner.current = { identity, controller }
    return () => { controller.abort(); owner.current = null }
  }, [identity, permitted, policy, basis])
  const current = controller => Boolean(controller && !controller.signal.aborted && owner.current?.identity === identity && owner.current.controller === controller
    && getSessionRevision() === sessionRevision)
  return {
    async prepare(files) {
      const controller = owner.current?.controller
      if (!current(controller)) throw new Error(unavailableUploadPolicy)
      const result = await prepareDocumentSelection([], files, policy, () => current(controller))
      if (!current(controller)) throw new Error('The selected revision or upload authority changed.')
      return result
    },
    async submit(files, commit) {
      const controller = owner.current?.controller
      if (!current(controller)) throw new Error('The selected revision or upload authority changed.')
      const batch = await uploadDocuments(files, upload, purpose, sectionKey, () => current(controller), controller.signal, upload.policyRead.refetch)
      const transfer = { ...batch, sent: false, refused: false }
      try {
        if (!current(controller)) throw new Error('The selected revision or upload authority changed.')
        return await commit(batch.references, transfer)
      } finally {
        if (!transfer.sent || transfer.refused) await releaseDocumentUploads(batch.references, upload, purpose, sectionKey, sessionRevision)
      }
    },
  }
}

function DocumentStorageTooltip({ id }) {
  return (
    <Tooltip
      id={id}
      content={DOCUMENT_EXTRACTION_STORAGE_NOTE}
      position="top"
      align="start"
      className="runtime-workspace__action-tooltip runtime-workspace__document-storage-tooltip"
    >
      <button
        type="button"
        className="runtime-workspace__document-storage-tooltip-trigger"
        aria-label="Document storage note"
      >
        <MdInfoOutline className="runtime-workspace__action-icon runtime-workspace__action-icon--info" aria-hidden="true" />
      </button>
    </Tooltip>
  )
}

function SelectedDocumentUploadList({ ariaLabel, documents = [] }) {
  if (!Array.isArray(documents) || documents.length === 0) return null

  return (
    <ul
      className="runtime-workspace__plain-list runtime-workspace__document-upload-list runtime-workspace__document-upload-list--selected"
      aria-label={ariaLabel}
    >
      {documents.map((documentSource) => (
        <li
          className="runtime-workspace__document-upload-item"
          key={`${documentSource.fileName}-${documentSource.sizeBytes}`}
        >
          <span className="runtime-workspace__document-upload-ready-icon" aria-hidden="true">
            <MdCheckCircle />
          </span>
          <span className="runtime-workspace__document-upload-copy">
            <strong>{documentSource.fileName}</strong>
            <span>{`${formatDocumentSize(documentSource.sizeBytes)} staged for extraction`}</span>
          </span>
          <Badge variant="success" size="sm" pill outline>
            Ready to extract
          </Badge>
        </li>
      ))}
    </ul>
  )
}

const RENDERER_WARNING_SEVERITY_VARIANTS = Object.freeze({
  INFO: 'info',
  WARNING: 'warning',
  ERROR: 'danger',
  BLOCKER: 'danger',
})

const TOKEN_STATUS_VARIANTS = Object.freeze({
  BLOCKED: 'error',
  ACCEPTED_TRUTH_READY: 'success',
  ACCEPTED_TRUTH_REVIEW_NEEDED: 'warning',
  DRAFT: 'neutral',
  DRAFT_INPUT_NEEDED: 'warning',
  DEPENDENCY_ACCEPTED_TRUTH_MISSING: 'warning',
  DEPENDENCY_CONTEXT_MISSING: 'warning',
  DEPENDENCY_CONTEXT_INVALIDATED: 'warning',
  FAILED: 'error',
  GENERATED_DIFFERS_FROM_ACCEPTED_TRUTH: 'warning',
  GENERATED_MATCHES_ACCEPTED_TRUTH: 'success',
  GENERATED_REVIEW_NEEDED: 'warning',
  GENERATED_STALE_AGAINST_INPUT: 'warning',
  IN_REVIEW: 'info',
  INSUFFICIENT_EVIDENCE: 'warning',
  MISSING_CONTEXT: 'warning',
  MISSING_ACCEPTED_TRUTH: 'warning',
  APPROVED: 'success',
  PUBLISHED: 'success',
  LOCKED: 'success',
  LOW: 'warning',
  MEDIUM: 'info',
  HIGH: 'success',
  MODERATE: 'info',
  NONE: 'neutral',
  NO_GENERATED_CONTENT: 'neutral',
  NO_SECTION_DEPENDENCIES: 'neutral',
  NOT_READY: 'warning',
  PARTIALLY_READY: 'info',
  PASSED: 'success',
  READY: 'success',
  REGENERATION_REQUIRED: 'warning',
  SATISFIED: 'success',
  SECTION_TRUTH_BLOCKED: 'warning',
  SECTION_TRUTH_LOCKED: 'success',
  SECTION_TRUTH_NOT_CONFIGURED: 'warning',
  SECTION_TRUTH_READY: 'success',
  UNPUBLISHED: 'neutral',
  UNLOCKED: 'neutral',
  UNACCEPTED_GENERATED_CONTENT: 'warning',
  UNKNOWN: 'neutral',
  VALIDATED: 'success',
  VALIDATION_BLOCKED: 'error',
})

const normalizeRuntimeActionToken = (value) => String(value ?? '').trim().toUpperCase()


const SECTION_ACTION_KEYS = Object.freeze({
  GENERATE_SECTION: 'GENERATE_SECTION',
  REGENERATE_SECTION: 'REGENERATE_SECTION',
})

const SECTION_ACTION_KEY_SET = new Set(Object.values(SECTION_ACTION_KEYS))

const DISCOVERY_ACTION_KEYS = Object.freeze({
  SAVE_DISCOVERY_INPUTS: 'SAVE_DISCOVERY_INPUTS',
  BUILD_EVIDENCE_PACK: 'BUILD_EVIDENCE_PACK',
  REFRESH_EVIDENCE_PACK: 'REFRESH_EVIDENCE_PACK',
  ACCEPT_EVIDENCE: 'ACCEPT_EVIDENCE',
})

const DISCOVERY_ACTION_KEY_SET = new Set(Object.values(DISCOVERY_ACTION_KEYS))
const IMMUTABLE_RUNTIME_LIFECYCLE_STAGES = new Set(['APPROVED', 'PUBLISHED', 'LOCKED'])
const IMMUTABLE_RUNTIME_DISCOVERY_REASON = 'Runtime lifecycle truth is approved, published, or locked and cannot be directly mutated.'
const LOCKED_RUNTIME_INSPECTION_REASON =
  'Locked runtimes are read-only. Create a revision before changing discovery or section truth.'

const DISCOVERY_NAV_KEY = 'discovery'
const HIDDEN_RUNTIME_STATE_SECTION_KEYS = new Set(['output-requirements'])
/**
 * Internal compatibility boundary only. Output Lab is deliberately absent
 * from standard customer navigation and is not an Outcome Studio dependency.
 * Keep this surface for internal diagnostics/tests until its compatibility
 * contract is explicitly retired; do not restore it as a customer authoring
 * alternative or use its assets to satisfy Outcome Studio gates.
 */
const OUTPUT_LAB_NAV_KEY = 'output_lab'
const OUTCOME_STUDIO_NAV_KEY = 'outcome_studio'
const OUTPUT_LAB_LABEL = 'Output Lab'
const OUTCOME_STUDIO_LABEL = 'Outcome Studio'
const OUTPUT_LAB_DOWNLOAD_CLEANUP_DELAY_MS = 1000
const ACTIVITY_PREVIEW_LIMIT = 3
const SIGNAL_PREVIEW_LIMIT = 3
const WARNING_PREVIEW_LIMIT = 1

const SIGNAL_STATUS_VARIANTS = Object.freeze({
  BLOCKED: 'danger',
  BLOCKER: 'danger',
  DANGER: 'danger',
  ERROR: 'danger',
  FAILED: 'danger',
  FAILING: 'danger',
  WARNING: 'warning',
  WARN: 'warning',
  AT_RISK: 'warning',
  NEEDS_ATTENTION: 'warning',
  NEEDS_VALIDATION: 'warning',
  SUCCESS: 'success',
  GOOD: 'success',
  HEALTHY: 'success',
  PASSED: 'success',
  READY: 'success',
  INFO: 'info',
  INFORMATION: 'info',
})

const getRuntimeActionLabel = (action, fallback) =>
  action?.buttonLabel || action?.label || fallback

const getSectionActionDisabledReason = ({
  action,
  actionKey,
  editable,
  executingActionKey,
  generatedContent,
  hasGenerationBaseline = false,
  section,
}) => {
  if (!action) return ''
  if (!action.enabled && action.disabledReason) return action.disabledReason
  if (!editable) return 'Current role or permissions do not allow runtime section generation.'
  if (executingActionKey) return 'Another runtime section action is already in progress.'
  if (actionKey === SECTION_ACTION_KEYS.GENERATE_SECTION) {
    const eligibility = section?.generationEligibility ?? null
    if (eligibility && eligibility.canGenerate === false) {
      return eligibility.reason || `Accept ${INTELLIGENCE_HUB_EVIDENCE_LABEL} before generating this section.`
    }
    if (!generatedContent && hasGenerationBaseline) {
      return 'Regenerate this section because previous generated content is archived for comparison.'
    }
  }
  if (actionKey === SECTION_ACTION_KEYS.REGENERATE_SECTION && !generatedContent && !hasGenerationBaseline) {
    return 'Generate this section before regenerating it.'
  }
  return ''
}

const getSectionAcceptanceRegenerationRequiredReason = (section) => {
  const state = section?.state || {}
  const readiness = section?.intelligence?.readiness || {}
  const dependencyState = String(section?.intelligence?.dependency?.state || '').trim().toUpperCase()
  const readinessState = String(readiness.state || '').trim().toUpperCase()
  const stateInvalidationReason = String(state.acceptedInvalidationReason || state.sectionEvidenceInvalidationReason || '').trim().toUpperCase()

  if (readinessState === 'REGENERATION_REQUIRED' && readiness.reason) {
    return readiness.reason
  }

  if (state.needsRegeneration === true) {
    return stateInvalidationReason === 'SECTION_EVIDENCE_CHANGED'
      ? 'Accepted section evidence changed. Regenerate this section before accepting truth.'
      : 'Section content is stale. Regenerate this section before accepting truth.'
  }

  if (dependencyState === 'DEPENDENCY_CONTEXT_INVALIDATED') {
    return 'Accepted upstream section truth changed. Regenerate this section before accepting truth.'
  }

  return ''
}

const getAcceptSectionDisabledReason = ({
  acceptedIsCurrent,
  editable,
  executingActionKey,
  generatedContent,
  isAcceptingSection,
  isSaving,
  section,
}) => {
  if (!generatedContent) return 'Generate this section before accepting it as governed truth.'
  const truthEligibility = section?.intelligence?.truthEligibility || section?.generated?.truthEligibility || null
  if (truthEligibility?.eligible === false) {
    const firstMessage = Array.isArray(truthEligibility.messages)
      ? truthEligibility.messages.find((message) => message?.message)?.message
      : ''
    return firstMessage || 'This generated section needs more evidence before it can be accepted as truth.'
  }
  const regenerationRequiredReason = getSectionAcceptanceRegenerationRequiredReason(section)
  if (regenerationRequiredReason) return regenerationRequiredReason
  if (acceptedIsCurrent) return 'Current generated content is already accepted as governed truth.'
  if (!editable) {
    return section?.readonlyReason || 'Current role or permissions do not allow accepting this section.'
  }
  if (isSaving || isAcceptingSection) return 'Wait for the current section update to finish.'
  if (executingActionKey) return 'Another runtime section action is already in progress.'
  return ''
}

const getDefaultConfirmationMessage = (action) => {
  const label = String(action?.buttonLabel || action?.governedAction || action?.actionKey || 'this runtime action').trim()
  return `Confirm ${label}?`
}

const getDefaultConfirmationTitle = (action) => {
  const label = String(action?.buttonLabel || action?.governedAction || action?.actionKey || 'Runtime Action').trim()
  return `Confirm ${label}`
}

const getRuntimeActionKey = (action) =>
  normalizeRuntimeActionToken(action?.governedAction || action?.actionKey)

const findRuntimeActionByKey = (actions, actionKey) => {
  const normalizedActionKey = normalizeRuntimeActionToken(actionKey)
  if (!normalizedActionKey) return null
  return actions.find((action) => getRuntimeActionKey(action) === normalizedActionKey) || null
}

const getRuntimeActionConfirmationVariant = (action) => {
  const actionKey = getRuntimeActionKey(action)
  if (['ARCHIVE', 'DELETE', 'DELETE_RUNTIME'].includes(actionKey)) return 'danger'
  if (['LOCK_RUNTIME', 'RETURN_TO_DRAFT'].includes(actionKey)) return 'warning'
  return 'default'
}

const getRuntimeActionGateStatus = (validationState) => {
  const normalizedValidationState = normalizeRuntimeActionToken(validationState)
  if (['PASSED', 'VALIDATED', 'VALIDATION_PASSED'].includes(normalizedValidationState)) {
    return {
      variant: 'success',
      message: 'Runtime Validation Gate passed.',
    }
  }
  if (['BLOCKED', 'FAILED', 'ERROR', 'VALIDATION_BLOCKED'].includes(normalizedValidationState)) {
    return {
      variant: 'error',
      message: 'Runtime Validation Gate blocked.',
    }
  }
  if (['PENDING', 'RUNNING', 'IN_PROGRESS', 'WARNING'].includes(normalizedValidationState)) {
    return {
      variant: 'warning',
      message: `Runtime Validation Gate ${formatRuntimeTokenLabel(validationState).toLowerCase()}.`,
    }
  }
  return null
}

const getTokenStatusVariant = (value, fallback = 'neutral') =>
  TOKEN_STATUS_VARIANTS[normalizeRuntimeActionToken(value)] ?? fallback

const getSectionIntelligence = (section) => ({
  ownershipZones: section?.intelligence?.ownershipZones ?? {},
  confidence: section?.intelligence?.confidence ?? section?.confidence ?? null,
  dependency: section?.intelligence?.dependency ?? section?.dependency ?? null,
  compare: section?.intelligence?.compare ?? section?.compare ?? null,
  readiness: section?.intelligence?.readiness ?? section?.readiness ?? null,
  generationControls: section?.intelligence?.generationControls ?? {},
  sourceProjection: section?.intelligence?.sourceProjection ?? null,
  scopedEvidence: section?.intelligence?.scopedEvidence ?? null,
  supportingEvidence: section?.intelligence?.supportingEvidence ?? [],
  generationBoundaries: section?.intelligence?.generationBoundaries ?? [],
  truthEligibility: section?.intelligence?.truthEligibility ?? section?.generated?.truthEligibility ?? null,
  displayProjection: section?.intelligence?.displayProjection ?? {},
})

const getProjectionItems = (value) => (Array.isArray(value) ? value.filter(Boolean) : [])

const getTruthEligibilityMessage = (truthEligibility) => {
  if (!truthEligibility) return ''
  const firstMessage = Array.isArray(truthEligibility.messages)
    ? truthEligibility.messages.find((message) => message?.message)?.message
    : null
  return firstMessage || ''
}

const getDependencySummary = (dependency) => {
  const required = Array.isArray(dependency?.requiredSectionKeys) ? dependency.requiredSectionKeys : []
  const missing = Array.isArray(dependency?.missingSectionKeys) ? dependency.missingSectionKeys : []
  const missingAcceptedTruth = Array.isArray(dependency?.missingAcceptedTruthSectionKeys)
    ? dependency.missingAcceptedTruthSectionKeys
    : []
  const invalidated = Array.isArray(dependency?.invalidatedSectionKeys) ? dependency.invalidatedSectionKeys : []
  if (required.length === 0) return 'No upstream dependencies'
  if (missing.length > 0) return `${missing.length} dependency ${missing.length === 1 ? 'is' : 'are'} missing context`
  if (missingAcceptedTruth.length > 0) {
    return `${missingAcceptedTruth.length} upstream accepted truth ${missingAcceptedTruth.length === 1 ? 'is' : 'items are'} missing`
  }
  if (invalidated.length > 0) {
    return `${invalidated.length} upstream accepted truth ${invalidated.length === 1 ? 'changed' : 'items changed'}`
  }
  if (missing.length === 0) return `${required.length} dependency${required.length === 1 ? '' : 'ies'} satisfied`
  return `${missing.length} dependency ${missing.length === 1 ? 'is' : 'are'} missing context`
}

const getTruthReadinessSummary = (readiness) =>
  readiness?.reason || formatRuntimeTokenLabel(readiness?.state || 'UNKNOWN')

const getActionButtonVariant = () => 'outline'

const formatRuntimeIdentifier = (value) => {
  const normalized = String(value ?? '').trim()
  if (!normalized) return '--'
  if (normalized.length <= 24) return normalized
  return `${normalized.slice(0, 12)}...${normalized.slice(-8)}`
}

const normalizeWarningSeverity = (value) => {
  const severity = String(value ?? '').trim().toUpperCase()
  if (severity === 'INFO' || severity === 'WARNING' || severity === 'ERROR' || severity === 'BLOCKER') {
    return severity
  }
  return 'WARNING'
}

const getWarningSeverityVariant = (severity) =>
  RENDERER_WARNING_SEVERITY_VARIANTS[normalizeWarningSeverity(severity)] ?? 'warning'

const WARNING_SEVERITY_RANK = Object.freeze({
  INFO: 0,
  WARNING: 1,
  ERROR: 2,
  BLOCKER: 3,
})

const getHigherWarningSeverity = (currentSeverity, nextSeverity) => {
  const current = normalizeWarningSeverity(currentSeverity)
  const next = normalizeWarningSeverity(nextSeverity)
  return WARNING_SEVERITY_RANK[next] > WARNING_SEVERITY_RANK[current] ? next : current
}

const getWarningPresentation = (warning) => {
  const code = normalizeRuntimeActionToken(warning?.code)
  if (code.includes('ACTION_POLICY') || code.includes('POLICY_ACTION')) {
    return {
      groupKey: 'workflow-action-alignment',
      title: 'Workflow and action alignment issue',
      summary: 'A governed runtime action is unavailable because its workspace configuration is incomplete.',
    }
  }
  if (code.includes('UI_CONTRACT') || code.includes('PRESENTATION') || code.includes('SECTION_MISSING')) {
    return {
      groupKey: 'workspace-presentation-fallback',
      title: 'Workspace presentation fallback',
      summary: 'The workspace used a safe fallback because configured presentation metadata is incomplete.',
    }
  }
  if (code.includes('RENDER') || code.includes('FALLBACK')) {
    return {
      groupKey: 'workspace-rendering-fallback',
      title: 'Workspace fallback state',
      summary: 'The workspace displayed a safe fallback for one or more governed runtime fields.',
    }
  }
  return {
    groupKey: code || 'runtime-warning',
    title: formatRuntimeTokenLabel(code || 'Runtime warning'),
    summary: 'A runtime configuration warning was returned by the server projection.',
  }
}

const sanitizeWarningMessage = (message) => {
  const normalized = String(message ?? '').trim()
  if (!normalized) return ''
  return normalized
    .replace(/\bUI Contract\b/gi, 'workspace configuration')
    .replace(/\bworkflow policy\b/gi, 'workflow alignment')
    .replace(/\brenderer\b/gi, 'runtime workspace')
    .replace(/\bexecutable by runtime workspace\b/gi, 'available in this workspace')
    .replace(/\bexecutable by renderer\b/gi, 'available in this workspace')
}

const buildWarningGroups = (warnings = EMPTY_ARRAY) => {
  const groups = new Map()
  warnings.forEach((warning) => {
    const presentation = getWarningPresentation(warning)
    const existing = groups.get(presentation.groupKey) || {
      ...presentation,
      count: 0,
      severity: normalizeWarningSeverity(warning?.severity),
      messages: [],
    }
    existing.count += 1
    existing.severity = getHigherWarningSeverity(existing.severity, warning?.severity)
    const safeMessage = sanitizeWarningMessage(warning?.message)
    if (safeMessage && !existing.messages.includes(safeMessage)) {
      existing.messages.push(safeMessage)
    }
    groups.set(presentation.groupKey, existing)
  })
  return Array.from(groups.values()).sort((left, right) => {
    const severityDelta = WARNING_SEVERITY_RANK[right.severity] - WARNING_SEVERITY_RANK[left.severity]
    if (severityDelta !== 0) return severityDelta
    return right.count - left.count
  })
}

const formatWarningCount = (count) =>
  `${count} warning${count === 1 ? '' : 's'}`

const normalizeSignalValue = (value) => String(value ?? '').trim()

const getSignalSummary = (signal) =>
  normalizeSignalValue(signal?.summary ?? signal?.message ?? signal?.label ?? signal?.title)

const getSignalVariant = (signal) => {
  const token = normalizeRuntimeActionToken(
    signal?.variant ?? signal?.severity ?? signal?.status ?? signal?.state ?? signal?.type,
  )
  return SIGNAL_STATUS_VARIANTS[token] ?? 'neutral'
}

const getSignalIcon = (variant) => {
  if (variant === 'success') return <MdCheckCircle aria-hidden="true" />
  if (variant === 'info' || variant === 'neutral') return <MdInfoOutline aria-hidden="true" />
  if (variant === 'warning') return <MdOutlineWarningAmber aria-hidden="true" />
  return <MdErrorOutline aria-hidden="true" />
}

const normalizeActivityValue = (value) => String(value ?? '').trim()

const getActivitySummary = (event) => normalizeActivityValue(event?.summary)

const getActivityActorLabel = (event) =>
  normalizeActivityValue(event?.actorLabel).replace(/\s*<[^>]+>\s*/g, ' ').trim()

const activitySummaryIncludesActor = (summary, actorLabel) => {
  if (!summary || !actorLabel) return false
  return summary.toLocaleLowerCase().includes(actorLabel.toLocaleLowerCase())
}

const buildActivityDisplayEvents = (events = EMPTY_ARRAY) => {
  const groupedEvents = []
  const eventByKey = new Map()

  events.forEach((event) => {
    const summary = getActivitySummary(event)
    if (!summary) return

    const actorLabel = getActivityActorLabel(event)
    const groupKey = [
      summary.toLocaleLowerCase(),
      actorLabel.toLocaleLowerCase(),
    ].join('|')
    const existingEvent = eventByKey.get(groupKey)

    if (!existingEvent) {
      const nextEvent = {
        ...event,
        summary,
        actorLabel,
        occurrenceCount: 1,
      }
      eventByKey.set(groupKey, nextEvent)
      groupedEvents.push(nextEvent)
      return
    }

    existingEvent.occurrenceCount += 1
  })

  return groupedEvents
}

const formatActivityTime = (value) => {
  const parts = formatDateTimeParts(value)
  if (!parts) return ''

  const occurredAt = new Date(parts.iso)
  const now = new Date()
  const isToday =
    occurredAt.getFullYear() === now.getFullYear()
    && occurredAt.getMonth() === now.getMonth()
    && occurredAt.getDate() === now.getDate()
  const timeLabel = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(occurredAt)

  return isToday ? `Today, ${timeLabel}` : `${parts.dateLabel}, ${timeLabel}`
}

const isEmptyStructuredValue = (value) => {
  if (!value || typeof value !== 'object') return false
  if (Array.isArray(value)) return value.length === 0
  return Object.keys(value).length === 0
}

const hasRuntimeValue = (value) => {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (isEmptyStructuredValue(value)) return false
  return true
}

const hasRuntimeStateSummaryAcceptedTruth = (section) => {
  const summary = section?.runtimeStateSummary
  return summary
    && String(summary.stateStatus || summary.truthStatus || '').trim().toUpperCase() === 'ACCEPTED'
    && Boolean(String(summary.truthHash || '').trim())
}

const toProgressCount = (value) => {
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

const getReadySectionCounts = (readiness) => {
  const ready = toProgressCount(readiness?.sectionTruth?.readySectionCount)
  const required = toProgressCount(readiness?.sectionTruth?.requiredSectionCount)
  return ready !== null && required !== null && required > 0 && ready <= required
    ? { ready, required }
    : { ready: null, required: null }
}

const stringifyValue = (value) => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (isEmptyStructuredValue(value)) return ''
  return JSON.stringify(value, null, 2)
}

const stringifyGeneratedContent = (generated) => {
  if (!generated) return ''
  if (typeof generated.content === 'string') return generated.content
  return stringifyValue(generated.content ?? generated)
}

const stringifyAcceptedContent = (accepted) => {
  if (!accepted) return ''
  if (typeof accepted.content === 'string') return accepted.content
  return stringifyValue(accepted.content ?? accepted)
}


const isAcceptedGeneratedCurrent = ({ accepted, generated }) => {
  if (!accepted || !generated) return false

  const acceptedGeneratedAt = String(accepted.sourceGeneratedAt || '').trim()
  const generatedAt = String(generated.generatedAt || '').trim()
  const acceptedInputHash = String(accepted.inputHash || '').trim()
  const generatedInputHash = String(generated.inputHash || '').trim()

  if (acceptedGeneratedAt && generatedAt && acceptedGeneratedAt !== generatedAt) return false
  if (acceptedInputHash && generatedInputHash && acceptedInputHash !== generatedInputHash) return false

  if (acceptedGeneratedAt && generatedAt && acceptedInputHash && generatedInputHash) {
    return true
  }

  return stringifyAcceptedContent(accepted) === stringifyGeneratedContent(generated)
}

const getLatestRevisionValue = (revisions, key) => {
  if (!Array.isArray(revisions)) return null
  for (let index = revisions.length - 1; index >= 0; index -= 1) {
    if (revisions[index]?.[key]) return revisions[index]
  }
  return null
}

const formatReadableRuntimeKey = (value) => {
  const rawValue = String(value || '').trim()
  if (!rawValue) return ''
  return DISCOVERY_INPUT_LABELS[rawValue] || formatRuntimeTokenLabel(rawValue)
}

const formatReadableKeyList = (keys = [], limit = 4) => {
  const labels = keys.map(formatReadableRuntimeKey).filter(Boolean)
  if (labels.length === 0) return ''
  return labels.slice(0, limit).join(', ') + (labels.length > limit ? `, +${labels.length - limit} more` : '')
}

const formatDiscoveryInputsSummary = ({ count, inputValues, keys }) => {
  const keyCount = Number.isFinite(Number(count)) ? Number(count) : keys.length
  if (keys.length > 0) {
    const readableKeys = formatReadableKeyList(keys)
    return `${keyCount} accepted ${INTELLIGENCE_HUB_LABEL} input${keyCount === 1 ? '' : 's'} captured${readableKeys ? `: ${readableKeys}` : ''}.`
  }
  if (hasRuntimeValue(inputValues)) return `${INTELLIGENCE_HUB_INPUTS_LABEL} are captured for governed downstream use.`
  return ''
}

const formatDiscoveryEvidenceSummary = ({ count, evidence, evidenceReady, keys }) => {
  const evidenceCount = Number.isFinite(Number(count)) ? Number(count) : keys.length
  if (evidenceCount > 0) {
    return `${evidenceCount} governed evidence signal${evidenceCount === 1 ? '' : 's'} prepared for section intelligence.`
  }
  if (evidenceReady || hasRuntimeValue(evidence)) {
    return `${INTELLIGENCE_HUB_LABEL} evidence pack is ready for governed downstream use.`
  }
  return ''
}

const getSummaryCount = (summary, key) => {
  const count = Number(summary?.[key])
  return Number.isFinite(count) ? count : 0
}

const hasSourceRegistrySummary = (summary) =>
  getSummaryCount(summary, 'count') > 0
  || (Array.isArray(summary?.sourceTypes) && summary.sourceTypes.length > 0)

const hasEvidenceObjectSummary = (summary) =>
  getSummaryCount(summary, 'evidenceObjectCount') > 0

const hasDiscoveryHealthSummary = (summary) =>
  Boolean(
    summary
    && typeof summary === 'object'
    && !Array.isArray(summary)
    && (
      Number.isFinite(Number(summary.coveragePercent))
      || getSummaryCount(summary, 'evidenceObjectCount') > 0
      || getSummaryCount(summary, 'sourceCount') > 0
      || (Array.isArray(summary.missingAreas) && summary.missingAreas.length > 0)
      || (summary.readiness && typeof summary.readiness === 'object' && !Array.isArray(summary.readiness))
      || (Array.isArray(summary.signalCandidates) && summary.signalCandidates.length > 0)
      || (Array.isArray(summary.contradictionCandidates) && summary.contradictionCandidates.length > 0)
    ),
  )

const formatDiscoveryEvidenceObjectSummary = (summary = {}) => {
  const evidenceObjectCount = getSummaryCount(summary, 'evidenceObjectCount')
  if (evidenceObjectCount === 0) return ''

  const acceptedCount = getSummaryCount(summary, 'acceptedEvidenceCount')
  const pendingCount = getSummaryCount(summary, 'pendingReviewCount')
  const rejectedCount = getSummaryCount(summary, 'rejectedEvidenceCount')

  return `${evidenceObjectCount} evidence object${evidenceObjectCount === 1 ? '' : 's'}: ${
    acceptedCount
  } accepted, ${pendingCount} pending review, ${rejectedCount} rejected.`
}

const formatDiscoveryHealthReasonList = (reasons = []) =>
  reasons.map(formatRuntimeTokenLabel).filter(Boolean).join(', ')

const formatDiscoveryReadinessSummary = (readiness = {}) => {
  const blockers = Array.isArray(readiness.blockerReasons) ? readiness.blockerReasons : []
  const warnings = Array.isArray(readiness.warningReasons) ? readiness.warningReasons : []

  if (blockers.length > 0) return `Blocked by ${formatDiscoveryHealthReasonList(blockers)}.`
  if (warnings.length > 0) return `Watch ${formatDiscoveryHealthReasonList(warnings)}.`
  return 'No readiness blockers are projected.'
}

const formatDiscoverySignalSummary = (signal = {}) => {
  const evidenceObjectCount = getSummaryCount(signal, 'evidenceObjectCount')
  const acceptedEvidenceCount = getSummaryCount(signal, 'acceptedEvidenceCount')
  const pendingReviewCount = getSummaryCount(signal, 'pendingReviewCount')
  const sourceCount = getSummaryCount(signal, 'sourceCount')
  return `${formatRuntimeTokenLabel(signal.signalStrength || 'UNKNOWN')} signal: ${
    evidenceObjectCount
  } evidence object${evidenceObjectCount === 1 ? '' : 's'}, ${
    acceptedEvidenceCount
  } accepted, ${pendingReviewCount} pending, ${sourceCount} source${sourceCount === 1 ? '' : 's'}.`
}

const getAcquisitionProfileGuidance = (profile) =>
  DISCOVERY_ACQUISITION_PROFILE_GUIDANCE[String(profile || '').trim().toUpperCase()]
  || DISCOVERY_ACQUISITION_PROFILE_GUIDANCE[DISCOVERY_ACQUISITION_PROFILES.STANDARD]

const getDiscoveryAcquisitionEffectiveness = ({ discovery, evidenceDetail }) => {
  const candidates = [
    discovery?.acquisitionEffectiveness,
    discovery?.acquisition?.effectiveness,
    evidenceDetail?.acquisitionEffectiveness,
    evidenceDetail?.discovery?.acquisitionEffectiveness,
  ]
  return candidates.find((candidate) =>
    candidate && typeof candidate === 'object' && !Array.isArray(candidate)) || {}
}

const formatInputRecommendationList = (values = [], limit = 4) => {
  const labels = Array.isArray(values)
    ? values.map((value) => String(value || '').trim()).filter(Boolean)
    : []
  if (labels.length === 0) return 'No input recommendations projected.'
  const visibleLabels = labels.slice(0, limit)
  const overflowCount = labels.length - visibleLabels.length
  return `${visibleLabels.join(', ')}${overflowCount > 0 ? `, +${overflowCount} more` : ''}`
}

const formatSourceRegistryTypeLabel = (value) => {
  const normalizedValue = String(value || '').trim().toUpperCase()
  if (normalizedValue === 'DISCOVERY_NOTES') return `${INTELLIGENCE_HUB_LABEL} Notes`
  if (normalizedValue === 'DISCOVERY_INPUTS') return INTELLIGENCE_HUB_INPUTS_LABEL
  return formatRuntimeTokenLabel(value)
}

const formatSourceRegistrySummary = (summary = {}) => {
  const sourceCount = getSummaryCount(summary, 'count')
  if (sourceCount === 0) return ''
  const sourceTypes = Array.isArray(summary.sourceTypes)
    ? summary.sourceTypes.map(formatSourceRegistryTypeLabel).filter(Boolean)
    : []

  return `${sourceCount} registered source${sourceCount === 1 ? '' : 's'}${
    sourceTypes.length > 0 ? `: ${sourceTypes.join(', ')}` : ''
  }.`
}

const formatResetCount = (count, singularLabel, pluralLabel = `${singularLabel}s`) => {
  const normalizedCount = Number(count)
  if (!Number.isFinite(normalizedCount) || normalizedCount < 0) return ''
  return `${normalizedCount} ${normalizedCount === 1 ? singularLabel : pluralLabel}`
}

const isDiscoveryResetActivity = (event = {}) =>
  normalizeRuntimeActionToken(event.activityType) === 'DISCOVERY_RESET'
  || normalizeRuntimeActionToken(event.reset?.reason) === 'DISCOVERY_RESET'

const getDiscoveryResetSummary = ({ activity = EMPTY_ARRAY, discovery = {} } = {}) => {
  const safeDiscovery = discovery && typeof discovery === 'object' && !Array.isArray(discovery)
    ? discovery
    : {}
  const resetActivity = Array.isArray(activity)
    ? activity.find(isDiscoveryResetActivity)
    : null
  const activityReset = resetActivity?.reset && typeof resetActivity.reset === 'object'
    ? resetActivity.reset
    : {}
  const persistedReset = discovery?.resetSummary && typeof discovery.resetSummary === 'object'
    ? discovery.resetSummary
    : {}
  const discoveryState = safeDiscovery.state && typeof safeDiscovery.state === 'object'
    ? safeDiscovery.state
    : {}
  const resetAt = activityReset.resetAt
    || persistedReset.resetAt
    || safeDiscovery.resetAt
    || discoveryState.lastResetAt
    || discoveryState.resetAt
    || ''
  const resetBy = resetActivity?.actorLabel
    || activityReset.resetByLabel
    || persistedReset.resetByLabel
    || ''
  const previousEvidenceSummary = activityReset.previousEvidenceSummary
    || persistedReset.previousEvidenceSummary
    || {}
  const clearedSectionTruthCount = Number.isFinite(Number(activityReset.clearedSectionTruthCount))
    ? Number(activityReset.clearedSectionTruthCount)
    : Number.isFinite(Number(persistedReset.clearedSectionTruthCount))
      ? Number(persistedReset.clearedSectionTruthCount)
      : null

  if (!resetAt && !resetBy && Object.keys(previousEvidenceSummary).length === 0 && clearedSectionTruthCount === null) {
    return null
  }

  return {
    resetAt,
    resetBy,
    previousEvidenceSummary,
    clearedSectionTruthCount,
  }
}

const formatDiscoveryResetPreviousEvidence = (summary = {}) => {
  const parts = [
    formatResetCount(getSummaryCount(summary, 'inputCount'), 'input'),
    formatResetCount(
      getSummaryCount(summary, 'sourceRegistryCount') || getSummaryCount(summary, 'sourceCount'),
      'source',
    ),
    formatResetCount(getSummaryCount(summary, 'evidenceObjectCount'), 'evidence object'),
    formatResetCount(getSummaryCount(summary, 'scopedViewCount'), 'scoped view'),
  ].filter((part) => part && !part.startsWith('0 '))

  return parts.length > 0
    ? `Previous ${INTELLIGENCE_HUB_LABEL} held ${parts.join(', ')}.`
    : `Previous ${INTELLIGENCE_HUB_LABEL} summary was not projected.`
}

const getReviewStatusVariant = (reviewStatus) => {
  const normalizedStatus = String(reviewStatus || '').trim().toUpperCase()
  if (normalizedStatus === 'ACCEPTED') return 'success'
  if (normalizedStatus === 'REJECTED') return 'error'
  return 'neutral'
}

const getEvidenceObjectActionLabel = (evidenceObject = {}) => {
  const candidate = evidenceObject.evidenceObjectId
    || evidenceObject.extractedFact
    || evidenceObject.category
    || evidenceObject.sourceId
    || 'evidence object'
  return String(candidate || '').trim() || 'evidence object'
}

const getEvidenceObjectDisplayTitle = (evidenceObject = {}) =>
  normalizeIntelligenceHubDisplayText(
    evidenceObject.category
      || evidenceObject.title
      || evidenceObject.evidenceObjectId
      || 'Evidence object',
  )

const getEvidenceObjectDisplayText = (evidenceObject = {}) =>
  normalizeIntelligenceHubDisplayText(evidenceObject.extractedFact || evidenceObject.summary)

const getDiscoverySourceRegistry = ({ discovery, evidenceDetail }) => {
  if (Array.isArray(evidenceDetail?.sourceRegistry)) return evidenceDetail.sourceRegistry
  if (Array.isArray(discovery?.sourceRegistry)) return discovery.sourceRegistry
  if (Array.isArray(discovery?.acquisition?.sourceRegistry)) return discovery.acquisition.sourceRegistry
  return EMPTY_ARRAY
}

const getDiscoveryEvidenceObjects = ({ discovery, evidenceDetail }) => {
  if (Array.isArray(evidenceDetail?.evidenceObjects)) return evidenceDetail.evidenceObjects
  if (Array.isArray(discovery?.evidenceObjects)) return discovery.evidenceObjects
  return EMPTY_ARRAY
}

const getSourceRegistryGroupKey = (source = {}) => {
  const fieldKey = String(source.fieldKey || '').trim()
  const sourceId = String(source.sourceId || '').trim()
  const sourceType = String(source.sourceType || source.type || '').trim().toUpperCase()
  const lineageType = String(source.type || '').trim().toUpperCase()
  if (fieldKey === 'companyWebsite' || sourceId === 'input_companyWebsite' || lineageType === 'USER_PROVIDED_WEBSITE') {
    return 'discovery'
  }
  if (sourceType === 'WEBSITE' || lineageType === 'WEBSITE_ACQUISITION') return 'website'
  if (sourceType === 'UPLOADED_DOCUMENT') return 'document'
  return 'discovery'
}

const SOURCE_REGISTRY_GROUP_LABELS = Object.freeze({
  website: 'Website Sources',
  document: 'Document Sources',
  discovery: `${INTELLIGENCE_HUB_LABEL} Sources`,
})

const EVIDENCE_OBJECT_SOURCE_KIND_LABELS = Object.freeze({
  website: 'Website',
  document: 'Document',
  discovery: 'Input',
})

const EVIDENCE_OBJECT_SOURCE_KIND_ORDER = Object.freeze(['discovery', 'website', 'document'])

const COVERAGE_AREA_STATE_META = Object.freeze({
  STRONG: {
    label: 'Strong',
    className: 'strong',
    description: 'Strong accepted evidence coverage',
    icon: MdCheckCircle,
    progressVariant: 'success',
  },
  ADEQUATE: {
    label: 'Adequate',
    className: 'adequate',
    description: 'Adequate accepted evidence coverage',
    icon: MdOutlineWarningAmber,
    progressVariant: 'warning',
  },
  WEAK: {
    label: 'Weak',
    className: 'weak',
    description: 'Weak accepted evidence coverage',
    icon: MdErrorOutline,
    progressVariant: 'danger',
  },
  MISSING: {
    label: 'Missing',
    className: 'missing',
    description: 'No accepted evidence coverage',
    icon: MdInfoOutline,
    progressVariant: 'danger',
  },
})

const getCoverageAreaProgressValue = ({ acceptedEvidenceCount = 0, evidenceCount = 0 } = {}) => {
  const acceptedCount = Number(acceptedEvidenceCount)
  const totalCount = Number(evidenceCount)

  if (!Number.isFinite(acceptedCount) || !Number.isFinite(totalCount) || totalCount <= 0) {
    return 0
  }

  return Math.round((Math.min(Math.max(acceptedCount, 0), totalCount) / totalCount) * 100)
}

const getCoverageAreaProgressText = ({ acceptedEvidenceCount = 0, evidenceCount = 0 } = {}) => {
  const acceptedCount = Number.isFinite(Number(acceptedEvidenceCount)) ? Number(acceptedEvidenceCount) : 0
  const totalCount = Number.isFinite(Number(evidenceCount)) ? Number(evidenceCount) : 0
  return `${acceptedCount} accepted of ${totalCount} evidence object${totalCount === 1 ? '' : 's'}`
}

const buildSourceRegistryGroups = (sourceRegistry = []) => {
  const groupedEntries = sourceRegistry.reduce((groups, source) => {
    const groupKey = getSourceRegistryGroupKey(source)
    return {
      ...groups,
      [groupKey]: [...(groups[groupKey] || []), source],
    }
  }, {})

  return ['website', 'document', 'discovery']
    .map((groupKey) => ({
      key: groupKey,
      label: SOURCE_REGISTRY_GROUP_LABELS[groupKey],
      entries: groupedEntries[groupKey] || [],
    }))
    .filter((group) => group.entries.length > 0)
}

const formatSourceRegistryEvidenceCount = (source = {}) => {
  const count = Number(source.evidenceObjectsGenerated ?? source.evidenceProduced ?? 0)
  if (!Number.isFinite(count) || count <= 0) return ''
  return `${count} evidence object${count === 1 ? '' : 's'}`
}

const formatSourceRegistryEntryTitle = (source = {}) =>
  source.fileName
  || source.url
  || source.finalUrl
  || normalizeIntelligenceHubDisplayText(source.label)
  || normalizeIntelligenceHubDisplayText(source.fieldKey)
  || source.sourceId
  || 'Source'

const buildSourceRegistryLookup = (sourceRegistry = []) =>
  sourceRegistry.reduce((lookup, source) => {
    const sourceId = String(source?.sourceId || '').trim()
    if (!sourceId) return lookup
    return {
      ...lookup,
      [sourceId]: source,
    }
  }, {})

const formatEvidenceObjectSourceLabel = ({ evidenceObject = {}, sourceRegistryById = {} } = {}) => {
  const source = sourceRegistryById[String(evidenceObject.sourceId || '').trim()]
  return source
    ? formatSourceRegistryEntryTitle(source)
    : normalizeIntelligenceHubDisplayText(evidenceObject.sourceLabel)
      || normalizeIntelligenceHubDisplayText(evidenceObject.sourceFileName)
      || ''
}

const getEvidenceObjectSourceKind = ({ evidenceObject = {}, sourceRegistryById = {} } = {}) => {
  const sourceId = String(evidenceObject.sourceId || '').trim()
  const source = sourceRegistryById[sourceId]
  if (source) return getSourceRegistryGroupKey(source)
  const sourceType = String(evidenceObject.sourceType || evidenceObject.type || '').trim().toUpperCase()
  const acquisitionMethod = String(evidenceObject.acquisitionMethod || '').trim().toUpperCase()
  if (sourceType === 'UPLOADED_DOCUMENT' || acquisitionMethod === 'DOCUMENT_INGESTION') return 'document'
  if (sourceType === 'WEBSITE' || acquisitionMethod === 'WEBSITE_ACQUISITION' || sourceId.startsWith('website_')) {
    return 'website'
  }
  return 'discovery'
}

const formatEvidenceObjectSourceKindLabel = (sourceKind) =>
  EVIDENCE_OBJECT_SOURCE_KIND_LABELS[sourceKind] || EVIDENCE_OBJECT_SOURCE_KIND_LABELS.discovery

const buildEvidenceObjectSourceGroups = ({ evidenceObjects = [], sourceRegistryById = {} } = {}) => {
  const groupsByKind = evidenceObjects.reduce((groups, evidenceObject) => {
    const sourceKind = getEvidenceObjectSourceKind({ evidenceObject, sourceRegistryById })
    const existingGroup = groups[sourceKind] || {
      key: sourceKind,
      label: formatEvidenceObjectSourceKindLabel(sourceKind),
      evidenceObjects: [],
    }
    return {
      ...groups,
      [sourceKind]: {
        ...existingGroup,
        evidenceObjects: [...existingGroup.evidenceObjects, evidenceObject],
      },
    }
  }, {})

  return EVIDENCE_OBJECT_SOURCE_KIND_ORDER
    .map((sourceKind) => groupsByKind[sourceKind])
    .filter(Boolean)
}

const formatLineageSourceTitle = (source = {}) =>
  normalizeIntelligenceHubDisplayText(source.label)
  || normalizeIntelligenceHubDisplayText(source.fieldKey)
  || source.fileName
  || source.url
  || source.finalUrl
  || source.sourceId
  || 'Source'

const formatSourceRegistryEntryMeta = (source = {}) => [
  source.documentType || source.assetType || formatSourceRegistryTypeLabel(source.sourceType),
  source.documentStatus || source.acquisitionStatus || source.status,
  formatSourceRegistryEvidenceCount(source),
  source.contentTruncated ? 'Sampled to supported size' : '',
  source.failureReason,
].map((value) => {
  const rawValue = String(value || '').trim()
  if (/^[A-Z0-9]{2,5}$/.test(rawValue)) return rawValue
  return /^[A-Z0-9_]+$/.test(rawValue) ? formatRuntimeTokenLabel(rawValue) : rawValue
}).filter(Boolean).join(' / ')

const getSourceRegistryGroupIcon = (groupKey) => {
  if (groupKey === 'website') return MdSource
  if (groupKey === 'document') return MdUploadFile
  return MdInfoOutline
}

const getSourceRegistryGroupBadgeVariant = (groupKey) => {
  if (groupKey === 'website') return 'primary'
  if (groupKey === 'document') return 'warning'
  return 'info'
}

const getCoverageAreaStateMeta = (state) => {
  const normalizedState = normalizeRuntimeActionToken(state)
  return COVERAGE_AREA_STATE_META[normalizedState] || {
    label: formatRuntimeTokenLabel(normalizedState || 'UNKNOWN'),
    className: 'unknown',
    description: 'Unknown accepted evidence coverage',
    icon: MdInfoOutline,
    progressVariant: 'info',
  }
}

const renderStackedMetricHeading = (label) => {
  const words = String(label || '').trim().split(/\s+/).filter(Boolean)
  if (words.length < 2) return label

  const [firstWord, ...remainingWords] = words
  return (
    <>
      <span className="runtime-workspace__intelligence-metric-heading-lead">{firstWord}</span>
      {' '}
      <span className="runtime-workspace__intelligence-metric-heading-focus">{remainingWords.join(' ')}</span>
    </>
  )
}

const splitInsightListItem = (item) => {
  const text = String(item || '').trim()
  const separatorIndex = text.indexOf(':')

  if (separatorIndex <= 0 || separatorIndex > 42) {
    return { label: '', detail: text }
  }

  return {
    label: text.slice(0, separatorIndex + 1),
    detail: text.slice(separatorIndex + 1).trim(),
  }
}

const normalizeInsightLabel = (value) => String(value || '').replace(/:\s*$/, '').trim()

const buildProjectionDetailRows = (items = EMPTY_ARRAY) => (
  Array.isArray(items)
    ? items.map((item, index) => {
      const text = String(item || '').trim()
      const itemParts = splitInsightListItem(text)
      const title = itemParts.label
        ? normalizeInsightLabel(itemParts.label)
        : text

      return {
        id: `${index}-${text}`,
        title,
        meta: itemParts.label ? itemParts.detail : '',
      }
    }).filter((row) => row.title)
    : EMPTY_ARRAY
)

const buildCompareValueGroups = (value, fallbackTitle = 'Comparison Value') => {
  const text = String(value || '').trim()
  if (!text) {
    return [{
      id: `${fallbackTitle}-empty`,
      title: fallbackTitle,
      icon: MdCompareArrows,
      iconVariant: 'compare',
      badgeVariant: 'neutral',
      rows: [{
        id: `${fallbackTitle}-empty-row`,
        title: 'No content',
        meta: 'No comparison content is available.',
      }],
    }]
  }

  const blocks = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
  const groups = []
  let activeGroup = null

  const ensureGroup = (title = fallbackTitle) => {
    if (!activeGroup) {
      activeGroup = {
        id: `${fallbackTitle}-${groups.length}-${title}`,
        title,
        icon: MdCompareArrows,
        iconVariant: 'compare',
        badgeVariant: 'info',
        rows: [],
      }
      groups.push(activeGroup)
    }

    return activeGroup
  }

  blocks.forEach((block) => {
    const isBullet = /^-\s+/.test(block)
    const isLikelyHeading = blocks.length > 1
      && !isBullet
      && block.length <= 80
      && !/[.!?]$/.test(block)
      && !block.includes('\n')

    if (isLikelyHeading) {
      activeGroup = {
        id: `${fallbackTitle}-${groups.length}-${block}`,
        title: block,
        icon: MdCompareArrows,
        iconVariant: 'compare',
        badgeVariant: 'info',
        rows: [],
      }
      groups.push(activeGroup)
      return
    }

    const group = ensureGroup()
    const cleanedBlock = block.replace(/^-\s+/, '').trim()
    const rowParts = splitInsightListItem(cleanedBlock)
    const rowTitle = rowParts.label
      ? normalizeInsightLabel(rowParts.label)
      : isBullet
        ? cleanedBlock
        : group.rows.length === 0
          ? 'Summary'
          : 'Detail'

    group.rows.push({
      id: `${group.id}-${group.rows.length}-${cleanedBlock}`,
      title: rowTitle,
      meta: rowParts.label ? rowParts.detail : isBullet ? '' : cleanedBlock,
    })
  })

  return groups
    .map((group) => ({
      ...group,
      badgeLabel: '',
    }))
    .filter((group) => group.rows.length > 0)
}

const buildAcceptedTruthSections = (value) => {
  const text = String(value || '').replace(/\r\n?/g, '\n')
  const sourceBlocks = text
    .split(/\n[ \t]*\n+/)
    .filter((block) => block.trim())

  if (sourceBlocks.length === 0) return EMPTY_ARRAY

  const sections = []
  let activeSection = null

  const ensureSection = () => {
    if (!activeSection) {
      activeSection = {
        id: `accepted-truth-section-${sections.length}`,
        heading: '',
        blocks: [],
      }
      sections.push(activeSection)
    }

    return activeSection
  }

  sourceBlocks.forEach((sourceBlock) => {
    const inspectionBlock = sourceBlock.trim()
    const sourceLines = sourceBlock.split('\n')
    const isBulletBlock = sourceLines.length > 0
      && sourceLines.every((line) => line.startsWith('- '))
    const isLikelyHeading = sourceBlocks.length > 1
      && sourceLines.length === 1
      && inspectionBlock.length <= 80
      && !inspectionBlock.startsWith('- ')
      && !/[.!?]$/.test(inspectionBlock)

    if (isLikelyHeading) {
      activeSection = {
        id: `accepted-truth-section-${sections.length}`,
        heading: sourceBlock,
        blocks: [],
      }
      sections.push(activeSection)
      return
    }

    const section = ensureSection()

    if (isBulletBlock) {
      const items = sourceLines.map((line) => line.slice(2))
      const previousBlock = section.blocks[section.blocks.length - 1]

      if (previousBlock?.type === 'list') {
        previousBlock.items.push(...items)
        return
      }

      section.blocks.push({
        type: 'list',
        items,
      })
      return
    }

    section.blocks.push({
      type: 'paragraph',
      text: sourceBlock,
    })
  })

  return sections
}

function AcceptedTruthContent({
  value = '',
  emptyMessage = 'No accepted governed truth has been projected for this section.',
}) {
  const sections = buildAcceptedTruthSections(value)

  if (sections.length === 0) {
    return (
      <p className="runtime-workspace__accepted-truth-empty">
        {emptyMessage}
      </p>
    )
  }

  return (
    <div
      className="runtime-workspace__accepted-truth-content"
      role="group"
      aria-label="Current accepted truth"
    >
      {sections.map((section) => (
        <div className="runtime-workspace__accepted-truth-section" key={section.id}>
          {section.heading ? (
            <h5 className="runtime-workspace__accepted-truth-heading">
              {section.heading}
            </h5>
          ) : null}
          {section.blocks.map((block, blockIndex) => (
            block.type === 'list' ? (
              <ul
                className="runtime-workspace__accepted-truth-list"
                key={`${section.id}-list-${blockIndex}`}
              >
                {block.items.map((item, itemIndex) => (
                  <li key={`${section.id}-item-${blockIndex}-${itemIndex}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p
                className="runtime-workspace__accepted-truth-paragraph"
                key={`${section.id}-paragraph-${blockIndex}`}
              >
                {block.text}
              </p>
            )
          ))}
        </div>
      ))}
    </div>
  )
}

function SourceRegistryGroupList({ groups = EMPTY_ARRAY }) {
  if (!Array.isArray(groups) || groups.length === 0) return null

  return (
    <div className="runtime-workspace__source-registry-groups">
      {groups.map((group) => {
        const GroupIcon = getSourceRegistryGroupIcon(group.key)
        return (
          <div className="runtime-workspace__source-registry-group" key={group.key}>
            <div className="runtime-workspace__source-registry-group-header">
              <span
                className={`runtime-workspace__source-registry-group-icon runtime-workspace__source-registry-group-icon--${group.key}`}
                aria-hidden="true"
              >
                <GroupIcon />
              </span>
              <h4 aria-label={`${group.label} (${group.entries.length})`}>{group.label}</h4>
              <Badge
                variant={getSourceRegistryGroupBadgeVariant(group.key)}
                size="sm"
                pill
                outline
              >
                {`${group.entries.length} source${group.entries.length === 1 ? '' : 's'}`}
              </Badge>
            </div>
            <ul className="runtime-workspace__plain-list runtime-workspace__source-registry-list">
              {group.entries.map((source) => (
                <li key={source.sourceId || source.fieldKey || source.lineageRef}>
                  <strong className="runtime-workspace__source-registry-title">
                    {formatSourceRegistryEntryTitle(source)}
                  </strong>
                  <span className="runtime-workspace__source-registry-meta">
                    {formatSourceRegistryEntryMeta(source)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

function SectionDetailRows({ rows = EMPTY_ARRAY, ariaLabel = '', className = '' }) {
  if (!Array.isArray(rows) || rows.length === 0) return null

  const resolvedClassName = [
    'runtime-workspace__section-detail-rows',
    className,
  ].filter(Boolean).join(' ')
  const listProps = ariaLabel
    ? { role: 'list', 'aria-label': ariaLabel }
    : {}

  return (
    <div className={resolvedClassName} {...listProps}>
      {rows.map((row) => {
        const badgeLabel = String(row.badgeLabel || '').trim()
        const hasMeta = row.meta !== null && row.meta !== undefined && row.meta !== ''
        const title = row.to ? (
          <Link
            to={row.to}
            variant="primary"
            underline="hover"
            className="runtime-workspace__section-detail-link"
          >
            {row.title}
          </Link>
        ) : (
          <strong>{row.title}</strong>
        )

        return (
          <div
            className="runtime-workspace__section-detail-row"
            key={row.id}
            role={ariaLabel ? 'listitem' : undefined}
          >
            <span className="runtime-workspace__section-detail-copy">
              {title}
              {hasMeta ? <span>{row.meta}</span> : null}
            </span>
            {badgeLabel ? (
              <Badge
                variant={row.badgeVariant || 'neutral'}
                size="sm"
                pill
                outline
              >
                {badgeLabel}
              </Badge>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function SectionDetailGroupList({
  groups = EMPTY_ARRAY,
  ariaLabel = '',
  className = '',
}) {
  if (!Array.isArray(groups) || groups.length === 0) return null

  const resolvedClassName = [
    'runtime-workspace__section-detail-groups',
    className,
  ].filter(Boolean).join(' ')
  const listProps = ariaLabel
    ? { role: 'list', 'aria-label': ariaLabel }
    : {}

  return (
    <div className={resolvedClassName} {...listProps}>
      {groups.map((group) => {
        const GroupIcon = group.icon || MdInfoOutline
        const rows = Array.isArray(group.rows) ? group.rows : EMPTY_ARRAY
        const content = group.content || null
        const badgeLabel = String(group.badgeLabel || '').trim()

        if (rows.length === 0 && !content) return null

        return (
          <div
            className="runtime-workspace__section-detail-group"
            key={group.id || group.title}
            role={ariaLabel ? 'listitem' : undefined}
          >
            <div className="runtime-workspace__section-detail-group-header">
              <span
                className={`runtime-workspace__section-detail-group-icon${
                  group.iconVariant ? ` runtime-workspace__section-detail-group-icon--${group.iconVariant}` : ''
                }`}
                aria-hidden="true"
              >
                <GroupIcon />
              </span>
              <h4>{group.title}</h4>
              {badgeLabel ? (
                <Badge
                  variant={group.badgeVariant || 'neutral'}
                  size="sm"
                  pill
                  outline
                >
                  {badgeLabel}
                </Badge>
              ) : null}
            </div>
            {content || (
              <SectionDetailRows
                rows={rows}
                className="runtime-workspace__section-detail-rows--grouped"
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

function IntelligenceDetailRows({ rows = EMPTY_ARRAY }) {
  if (!Array.isArray(rows) || rows.length === 0) return null

  return (
    <div className="runtime-workspace__intelligence-detail-rows">
      {rows.map((row) => {
        const RowIcon = row.icon || MdInfoOutline
        const badgeLabel = String(row.badgeLabel || '').trim()

        return (
          <div className="runtime-workspace__intelligence-detail-row" key={row.id}>
            <span
              className={`runtime-workspace__intelligence-detail-icon${
                row.iconVariant ? ` runtime-workspace__intelligence-detail-icon--${row.iconVariant}` : ''
              }`}
              aria-hidden="true"
            >
              <RowIcon />
            </span>
            <span className="runtime-workspace__intelligence-detail-copy">
              <strong>{row.title}</strong>
              {row.meta ? <span>{row.meta}</span> : null}
            </span>
            {badgeLabel ? (
              <Badge
                variant={row.badgeVariant || 'neutral'}
                size="sm"
                pill
                outline
              >
                {badgeLabel}
              </Badge>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

const getDiscoveryProjection = (renderer) =>
  renderer?.discovery ?? renderer?.evidencePack ?? renderer?.evidence_pack ?? null

const getDiscoveryAcquisitionProfile = (discovery) => {
  const profile = String(discovery?.acquisition?.profile || discovery?.acquisitionProfile || '').trim().toUpperCase()
  if (
    profile === DISCOVERY_ACQUISITION_PROFILES.STANDARD
    || profile === DISCOVERY_ACQUISITION_PROFILES.ENHANCED
  ) return profile
  return DISCOVERY_ACQUISITION_PROFILES.STANDARD
}

const getDiscoveryAcquisitionLabel = (profile) => {
  if (profile === DISCOVERY_ACQUISITION_PROFILES.STANDARD) return 'Standard Acquisition'
  if (profile === DISCOVERY_ACQUISITION_PROFILES.ENHANCED) return 'Enhanced Acquisition'
  return formatRuntimeTokenLabel(profile)
}

const getDiscoveryState = (renderer) => {
  const discovery = getDiscoveryProjection(renderer)
  const explicitStatus = String(discovery?.state?.status ?? discovery?.status ?? '').trim()
  if (explicitStatus) return formatRuntimeTokenLabel(explicitStatus)
  if (hasRuntimeValue(discovery?.scopedViews) || hasRuntimeValue(discovery?.scoped_views)) return 'Evidence Ready'
  if (hasRuntimeValue(discovery)) return 'Input Captured'
  return 'Evidence Not Ready'
}

const getDiscoveryScopedViews = (discovery) => {
  const scopedViews = discovery?.scopedViews ?? discovery?.scoped_views ?? {}
  return scopedViews && typeof scopedViews === 'object' && !Array.isArray(scopedViews)
    ? scopedViews
    : {}
}

const getSectionScopedEvidenceView = ({ discovery, section }) => {
  const scopedViews = getDiscoveryScopedViews(discovery)
  const runtimePathTail = String(section?.runtimePath || '').split('.').filter(Boolean).pop()
  const candidates = [
    section?.sectionKey,
    section?.key,
    section?.runtimePath,
    runtimePathTail,
    runtimePathTail?.replace(/_/g, '-'),
  ]
    .map((value) => String(value || '').trim())
    .filter(Boolean)

  for (const candidate of candidates) {
    if (Object.prototype.hasOwnProperty.call(scopedViews, candidate)) {
      return scopedViews[candidate]
    }
  }

  return null
}

const formatProjectionSummary = (value) => {
  if (!hasRuntimeValue(value)) return ''
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? '' : 's'} projected`
  if (typeof value === 'object') {
    return 'Structured evidence projection is available.'
  }
  return String(value)
}

const getSectionDisplayStatus = (section, { lockedInspection = false } = {}) => {
  const stateStatus = String(section?.state?.status ?? '').trim()
  if (lockedInspection) return 'LOCKED'
  if (stateStatus) return stateStatus
  return ''
}

const getSectionNavigationStatus = (section, options = {}) => {
  const stateStatus = getSectionDisplayStatus(section, options)
  if (stateStatus) return formatRuntimeTokenLabel(stateStatus)
  const hasInput = hasRuntimeValue(section?.value)
  const hasGenerated = hasRuntimeValue(section?.generated?.content ?? section?.generated)
  return hasGenerated ? 'Generated' : hasInput ? 'Input Captured' : 'Input Required'
}

const getSectionDisplayLabel = (section, fallback = 'Runtime field') => {
  const rawLabel = String(
    section?.shortLabel
    || section?.label
    || section?.sectionKey
    || section?.key
    || fallback,
  ).trim()

  return normalizeIntelligenceHubDisplayText(rawLabel.replace(/^Section\s+/i, '').trim()) || fallback
}

const getSectionPlaceholder = (section) => {
  const explicitPlaceholder = String(section?.placeholder ?? '').trim()
  const control = String(section?.control ?? 'TEXT').trim().toUpperCase()
  const dataType = String(section?.dataType ?? '').trim().toUpperCase()
  const label = getSectionDisplayLabel(section, 'this section').toLowerCase()
    || 'this section'
  const isStructuredField = control === 'JSON' || dataType === 'OBJECT' || dataType === 'ARRAY'
  const isGenericPlaceholder = /^enter\s+.+\.\.\.$/i.test(explicitPlaceholder)

  if (explicitPlaceholder && (!isStructuredField || !isGenericPlaceholder)) return explicitPlaceholder

  if (dataType === 'ARRAY') {
    return 'Add one relevant point per line for this section.'
  }

  if (control === 'JSON' || dataType === 'OBJECT') {
    if (label === 'executive summary') {
      return 'Summarise the customer situation, priority, and recommended value narrative focus.'
    }

    return `Add a concise ${label} note for this value narrative.`
  }

  return `Add ${label} details here.`
}

const stringifyDraftValue = (value) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const keys = Object.keys(value)
    if (keys.length === 1 && typeof value.summary === 'string') {
      return value.summary
    }
  }

  return stringifyValue(value)
}

const parseDraftValue = (section, draftValue) => {
  const control = String(section?.control ?? 'TEXT').trim().toUpperCase()
  const dataType = String(section?.dataType ?? '').trim().toUpperCase()
  const textValue = String(draftValue ?? '')

  if (control === 'CHECKBOX' || dataType === 'BOOLEAN') {
    return textValue === 'true'
  }

  if (control === 'NUMBER' || dataType === 'NUMBER') {
    const normalizedValue = textValue.trim()
    if (!normalizedValue) return null
    const numericValue = Number(normalizedValue)
    if (!Number.isFinite(numericValue)) {
      throw new Error('Enter a valid number before saving.')
    }
    return numericValue
  }

  if (control === 'JSON' || dataType === 'OBJECT' || dataType === 'ARRAY') {
    const normalizedValue = textValue.trim()
    if (!normalizedValue) return null
    try {
      return JSON.parse(normalizedValue)
    } catch {
      if (normalizedValue.startsWith('{') || normalizedValue.startsWith('[')) {
        throw new Error('Enter valid JSON before saving.')
      }

      if (dataType === 'ARRAY') {
        return normalizedValue
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
      }

      return { summary: normalizedValue }
    }
  }

  return textValue
}

const getSectionValidationError = (section) => {
  const message = (Array.isArray(section?.validationMessages) ? section.validationMessages : [])
    .find((item) => String(item?.severity ?? '').toUpperCase() === 'ERROR')
  return message?.message ?? ''
}

const getSectionHelperText = (section) => {
  const validationMessages = Array.isArray(section?.validationMessages)
    ? section.validationMessages
    : []
  if (validationMessages.length > 0) {
    return validationMessages.map((message) => message.message).filter(Boolean).join(' ')
  }
  return section?.helpText ?? ''
}

const getAllowedValueLabel = (section, value) => {
  const labels = section?.allowedValueLabels ?? {}
  return labels?.[value] ?? value
}

const getSectionControlId = (section) => {
  const rawId = String(section?.key ?? section?.runtimePath ?? 'runtime-field')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  return `runtime-field-${rawId || 'section'}`
}

const getSectionDomId = (section, index = 0) => {
  const rawId = String(section?.key ?? section?.sectionKey ?? `section-${index + 1}`)
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  return `runtime-section-${rawId || index + 1}`
}

function RuntimeValueControl({
  disabled = false,
  editable = false,
  onChange,
  section,
  value,
}) {
  const control = String(section?.control ?? 'TEXT').trim().toUpperCase()
  const label = getSectionDisplayLabel(section)
  const error = getSectionValidationError(section)
  const helperText = getSectionHelperText(section)
  const isReadOnly = !editable || disabled
  const commonProps = {
    id: getSectionControlId(section),
    label,
    value,
    placeholder: getSectionPlaceholder(section),
    required: Boolean(section?.required),
    error,
    helperText,
    fullWidth: true,
    readOnly: isReadOnly,
    onChange,
  }

  if (control === 'TEXTAREA') {
    return (
      <Textarea
        {...commonProps}
        rows={5}
        resize="vertical"
      />
    )
  }

  if (control === 'NUMBER') {
    return (
      <Input
        {...commonProps}
        type="number"
      />
    )
  }

  if (control === 'CHECKBOX') {
    return (
      <label className="runtime-workspace__checkbox">
        <input
          type="checkbox"
          checked={value === 'true'}
          disabled={isReadOnly}
          onChange={(event) => onChange?.({ target: { value: String(event.target.checked) } })}
          aria-label={label}
        />
        <span>{label}</span>
      </label>
    )
  }

  if (control === 'SELECT') {
    const allowedValues = Array.isArray(section?.allowedValues) ? section.allowedValues : []
    return (
      <label className="runtime-workspace__select-field">
        <span>{label}</span>
        <select value={value} disabled={isReadOnly} onChange={onChange}>
          <option value="">{section?.placeholder || 'Select value'}</option>
          {allowedValues.map((allowedValue) => (
            <option key={allowedValue} value={allowedValue}>
              {getAllowedValueLabel(section, allowedValue)}
            </option>
          ))}
        </select>
      </label>
    )
  }

  if (control === 'JSON') {
    return (
      <label className="runtime-workspace__json-field">
        <span>{label}</span>
        <textarea
          value={value}
          placeholder={commonProps.placeholder}
          readOnly={isReadOnly}
          rows={6}
          onChange={onChange}
          aria-label={label}
        />
      </label>
    )
  }

  return (
    <Input
      {...commonProps}
      type="text"
    />
  )
}

const isSectionHistoryReference = (value) => Boolean(value
  && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === 7
  && value.version === 'runtime-section-history.v1'
  && /^rsv2:[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value.stateVersion)
  && /^sha256:[a-f0-9]{64}$/.test(value.sourceHash)
  && Number.isSafeInteger(value.index) && value.index >= -1 && value.index < 10000
  && /^[a-f0-9]{64}$/.test(value.hash)
  && typeof value.hasGenerated === 'boolean' && typeof value.hasAccepted === 'boolean')

function ReferencedSectionComparison({ context, reference, revisionIndex }) {
  const { currentData, isLoading, isFetching, error } = useGetRuntimeStateSectionSummaryQuery({
    runtimeInstanceId: context?.runtimeInstanceId,
    customerId: context?.customerId,
    tenantId: context?.tenantId,
    sectionKey: context?.sectionKey,
    historyRevision: revisionIndex,
    sessionRevision: context?.sessionRevision,
    stateVersion: context?.control?.stateVersion,
  }, { skip: !context || revisionIndex > 99 })
  const payload = currentData?.data?.data ?? currentData?.data ?? currentData
  const control = payload?.control
  const sameControl = context && [control?.id, control?.runtimeInstanceKey].includes(context.runtimeInstanceId)
    && control?.customerId === context.customerId && control?.tenantId === context.tenantId
    && ['id', 'runtimeInstanceKey', 'customerId', 'tenantId', 'packageId', 'packageKey', 'packageVersion', 'stateVersion']
    .every(key => typeof control?.[key] === 'string' && control[key] === context.control?.[key])
  const sameReference = isSectionHistoryReference(payload?.history?.reference)
    && Object.keys(reference).every(key => payload.history.reference[key] === reference[key])
  const revision = sameControl && sameReference
    && payload?.section?.sectionKey === context.sectionKey
    && payload.section.stateVersion === context.control.stateVersion
    && payload.history.revisionIndex === revisionIndex
    && payload.history.revision && typeof payload.history.revision === 'object'
    && !Array.isArray(payload.history.revision)
    && Object.hasOwn(payload.history.revision, 'generated') === reference.hasGenerated
    && Object.hasOwn(payload.history.revision, 'accepted') === reference.hasAccepted
    ? payload.history.revision : null
  const unavailable = error || (!isLoading && !isFetching && !revision)
  const rows = [
    { title: 'Previous Generated', value: revision?.generated, stringify: stringifyGeneratedContent },
    { title: 'Previous Accepted Truth', value: revision?.accepted, stringify: stringifyAcceptedContent },
  ]
  return rows.map(row => {
    const text = isLoading || isFetching
      ? 'Loading previous revision…'
      : unavailable
        ? 'Previous revision is unavailable. Close and reopen Compare to retry.'
        : row.stringify(row.value) || 'This revision has no recorded content for this comparison.'
    return (
      <section className="runtime-workspace__section-panel runtime-workspace__compare-panel runtime-workspace__compare-panel--history" key={row.title} aria-label={row.title}>
        <h3>{row.title}</h3>
        <SectionDetailGroupList groups={buildCompareValueGroups(text, row.title)} ariaLabel={`${row.title} comparison details`} />
      </section>
    )
  })
}

function RuntimeSection({
  hasWriteMarker,
  reviewSaveNotice,
  upload,
  originalUploadPending,
  onCheckSectionUpload,
  acceptingRuntimePath = '',
  disabled = false,
  discovery = null,
  executingActionKey = '',
  feedback = null,
  generationActions = {},
  id,
  lockedInspection = false,
  onExecuteSectionAction,
  onAcceptSection,
  onClearSectionEvidence,
  onPrevious,
  onReviewAllSectionEvidence,
  onReviewSectionEvidence,
  onSave,
  onSaveAndNext,
  onSaveAndPrevious,
  onNext,
  onUploadSectionEvidence,
  reviewingSectionEvidenceObjectId = '',
  section,
  historyReadContext = null,
  showRuntimePath = false,
  clearingSectionEvidencePath = '',
  uploadingSectionEvidencePath = '',
}) {
  const validationMessages = Array.isArray(section?.validationMessages)
    ? section.validationMessages
    : []
  const currentValue = stringifyDraftValue(section?.value)
  const [draftValue, setDraftValue] = useState(currentValue)
  const [localError, setLocalError] = useState('')
  const [showCompare, setShowCompare] = useState(false)
  const [activeSectionContentTab, setActiveSectionContentTab] = useState(0)
  const [sectionDocumentSources, setSectionDocumentSources] = useState([])
  const [sectionDocumentUploadError, setSectionDocumentUploadError] = useState('')
  const [sectionDocumentUploadPreparing, setSectionDocumentUploadPreparing] = useState(false)
  const [showSectionEvidenceClearWarning, setShowSectionEvidenceClearWarning] = useState(false)
  const sectionDocumentUploadPreparingRef = useRef(false)
  const sectionDocumentInputRef = useRef(null)
  const editable = Boolean(section?.editable)
  const isDirty = draftValue !== currentValue
  const isSaving = Boolean(disabled)
  const canWriteContext = editable && !reviewSaveNotice && Boolean(section.runtimePath?.trim() && hasWriteMarker && onSave)
  const canSave = canWriteContext && isDirty && !isSaving
  const blockedDraft = isDirty && !canWriteContext
  const canSaveAndNavigateBackward = Boolean(onSaveAndPrevious || (onSave && onPrevious))
  const canSaveAndNavigateForward = Boolean(onSaveAndNext || (onSave && onNext))
  const canNavigateBackward = (canSave ? canSaveAndNavigateBackward : Boolean(onPrevious)) && !isSaving && !executingActionKey && !blockedDraft
  const canNavigateForward = (canSave ? canSaveAndNavigateForward : Boolean(onNext)) && !isSaving && !executingActionKey && !blockedDraft
  const generatedContent = stringifyGeneratedContent(section?.generated)
  const acceptedContent = stringifyAcceptedContent(section?.accepted)
  const intelligence = getSectionIntelligence(section)
  const confidenceState = intelligence.confidence?.level || 'NONE'
  const dependencyState = intelligence.dependency?.state || 'NO_SECTION_DEPENDENCIES'
  const readinessState = intelligence.readiness?.state || 'DRAFT_INPUT_NEEDED'
  const compareState = intelligence.compare?.state || 'NO_GENERATED_CONTENT'
  const displayProjection = intelligence.displayProjection || {}
  const suggestedProjection = displayProjection.suggestedFromDiscovery || {}
  const generatedInsightProjection = displayProjection.generatedInsight || {}
  const supportingEvidenceProjection = displayProjection.supportingEvidence || {}
  const boundariesProjection = displayProjection.boundaries || {}
  const confidenceProjection = displayProjection.confidence || {}
  const suggestedBullets = getProjectionItems(suggestedProjection.bullets)
  const generatedInsightSections = getProjectionItems(generatedInsightProjection.sections)
  const supportingEvidenceItems = getProjectionItems(supportingEvidenceProjection.items)
  const boundaryItems = getProjectionItems(boundariesProjection.items)
  const confidenceSignals = getProjectionItems(confidenceProjection.signals)
  const truthEligibilityMessage = getTruthEligibilityMessage(intelligence.truthEligibility)
  const scopedEvidenceView = getSectionScopedEvidenceView({ discovery, section })
  const sectionEvidence = section?.sectionEvidence && typeof section.sectionEvidence === 'object'
    ? section.sectionEvidence
    : {}
  const sectionEvidenceDocuments = Array.isArray(sectionEvidence.documents) ? sectionEvidence.documents : []
  const sectionEvidenceObjects = Array.isArray(sectionEvidence.evidenceObjects) ? sectionEvidence.evidenceObjects : []
  const sectionEvidenceStatus = sectionEvidence.status || 'EMPTY'
  const sectionUploads = useWorkbenchDocuments(upload, 'section', section.sectionKey || section.key, editable && !lockedInspection && !isSaving)
  const isUploadingSectionEvidence = uploadingSectionEvidencePath === section?.runtimePath
  const isClearingSectionEvidence = clearingSectionEvidencePath === section?.runtimePath
  const isReviewingAllSectionEvidence = reviewingSectionEvidenceObjectId === `all:${section?.runtimePath}`
  const sectionEvidenceHasPersisted = sectionEvidenceDocuments.length > 0
    || sectionEvidenceObjects.length > 0
    || Number(sectionEvidence.documentCount || 0) > 0
    || Number(sectionEvidence.evidenceObjectCount || 0) > 0
  const scopedEvidenceSummary = scopedEvidenceView?.summary
    || formatProjectionSummary(scopedEvidenceView)
  const acceptedIsCurrent = isAcceptedGeneratedCurrent({
    accepted: section?.accepted,
    generated: section?.generated,
  })
  const isAcceptingSection = acceptingRuntimePath === section?.runtimePath
  const revisions = Array.isArray(section?.revisions) ? section.revisions : []
  const acceptedRevisions = Array.isArray(section?.acceptedRevisions)
    ? section.acceptedRevisions
    : Array.isArray(section?.accepted?.revisions)
      ? section.accepted.revisions
      : []
  const latestGeneratedRevision = getLatestRevisionValue(revisions, 'generated')
  const latestAcceptedRevision = getLatestRevisionValue(acceptedRevisions, 'accepted')
    || getLatestRevisionValue(revisions, 'accepted')
  const referencedRevisionIndex = revisions.findLastIndex(revision => hasRuntimeValue(revision?.generated)
    || hasRuntimeValue(revision?.accepted)
    || (isSectionHistoryReference(revision?.historyReference)
      && (revision.historyReference.hasGenerated || revision.historyReference.hasAccepted)))
  const historyReference = referencedRevisionIndex >= 0 && isSectionHistoryReference(revisions[referencedRevisionIndex].historyReference)
    ? revisions[referencedRevisionIndex].historyReference : null
  const previousGeneratedContent = stringifyGeneratedContent(latestGeneratedRevision?.generated)
  const previousAcceptedContent = stringifyAcceptedContent(latestAcceptedRevision?.accepted)
  const hasGenerationBaseline = hasRuntimeValue(latestGeneratedRevision?.generated)
  const canCompare = Boolean(generatedContent || acceptedContent || previousGeneratedContent || previousAcceptedContent || historyReference)
  const generateAction = generationActions[SECTION_ACTION_KEYS.GENERATE_SECTION] || null
  const regenerateAction = generationActions[SECTION_ACTION_KEYS.REGENERATE_SECTION] || null
  const generateLabel = getRuntimeActionLabel(generateAction, 'Generate')
  const regenerateLabel = getRuntimeActionLabel(regenerateAction, 'Regenerate')
  const unsavedContextReason = canSave
    ? 'Save context changes before generating or accepting truth.'
    : ''
  const generateDisabledReason = unsavedContextReason || getSectionActionDisabledReason({
    action: generateAction,
    actionKey: SECTION_ACTION_KEYS.GENERATE_SECTION,
    editable,
    executingActionKey,
    generatedContent,
    hasGenerationBaseline,
    section,
  })
  const regenerateDisabledReason = unsavedContextReason || getSectionActionDisabledReason({
    action: regenerateAction,
    actionKey: SECTION_ACTION_KEYS.REGENERATE_SECTION,
    editable,
    executingActionKey,
    generatedContent,
    hasGenerationBaseline,
    section,
  })
  const generateReasonId = `${section.key}-generate-section-reason`
  const regenerateReasonId = `${section.key}-regenerate-section-reason`
  const acceptReasonId = `${section.key}-accept-section-reason`
  const saveWarningId = `${section.key}-validation-warning`
  const unsavedContextReasonId = `${section.key}-context-save-reason`
  const acceptDisabledReason = unsavedContextReason || getAcceptSectionDisabledReason({
    acceptedIsCurrent,
    editable,
    executingActionKey,
    generatedContent,
    isAcceptingSection,
    isSaving,
    section,
  })
  const resolvedFeedback = localError
    ? { variant: 'error', message: localError }
    : feedback
  const showGenerateAction = Boolean(generateAction)
  const showRegenerateAction = Boolean(regenerateAction)
  const showCompareAction = canCompare
  const showAcceptAction = Boolean(onAcceptSection)
  const showPreviousAction = canNavigateBackward
  const showNextAction = canNavigateForward
  const previousActionTitle = canSave
    ? 'Save unsaved additional context and return to the previous guided section.'
    : 'Return to the previous guided section.'
  const nextActionTitle = canSave
    ? 'Save unsaved additional context and continue to the next guided section.'
    : generatedContent || acceptedContent
      ? 'Continue to the next guided section. Generated or accepted truth is already persisted.'
      : 'Continue to the next guided section without marking this section complete.'
  const sectionDisplayLabel = getSectionDisplayLabel(section, `Guided item ${section?.key ?? ''}`.trim())
  const sectionDisplayStatus = getSectionDisplayStatus(section, { lockedInspection })
  const suggestedRows = buildProjectionDetailRows(suggestedBullets)
  const supportingEvidenceRows = buildProjectionDetailRows(supportingEvidenceItems)
  const boundaryRows = buildProjectionDetailRows(boundaryItems)
  const confidenceRows = [
    {
      id: 'confidence-state',
      title: 'Confidence',
      meta: confidenceSignals.length > 0
        ? 'Projected from section evidence and generation controls.'
        : 'No confidence signals are projected yet.',
      badgeLabel: confidenceProjection.label || formatRuntimeTokenLabel(confidenceState),
      badgeVariant: getTokenStatusVariant(confidenceState),
    },
    ...confidenceSignals.map((signal, index) => ({
      id: `confidence-signal-${index}-${signal}`,
      title: signal,
      meta: 'Confidence signal',
    })),
  ]
  const governedIntelligenceRows = [
    ...confidenceRows,
    {
      id: 'dependency-state',
      title: 'Dependencies',
      meta: getDependencySummary(intelligence.dependency),
      badgeLabel: formatRuntimeTokenLabel(dependencyState),
      badgeVariant: getTokenStatusVariant(dependencyState),
    },
    {
      id: 'truth-readiness-state',
      title: 'Truth Readiness',
      meta: getTruthReadinessSummary(intelligence.readiness),
      badgeLabel: formatRuntimeTokenLabel(readinessState),
      badgeVariant: getTokenStatusVariant(readinessState),
    },
    {
      id: 'compare-state',
      title: 'Compare',
      meta: intelligence.compare?.summary || formatRuntimeTokenLabel(compareState),
      badgeLabel: formatRuntimeTokenLabel(compareState),
      badgeVariant: getTokenStatusVariant(compareState),
    },
  ]
  const compareRows = [
    {
      id: 'generated-section',
      title: 'Generated Section',
      meta: generatedContent || 'Awaiting generation',
    },
    {
      id: 'accepted-truth',
      title: 'Accepted Truth',
      meta: acceptedContent || 'No accepted governed truth has been projected for this section.',
    },
    {
      id: 'previous-generated',
      title: 'Previous Generated',
      meta: previousGeneratedContent || 'No previous generated revision',
    },
    {
      id: 'previous-accepted-truth',
      title: 'Previous Accepted Truth',
      meta: previousAcceptedContent || 'No previous accepted truth revision',
    },
  ]
  const compareGroups = compareRows.map((row) => ({
    ...row,
    groups: buildCompareValueGroups(row.meta, row.title),
  }))
  const suggestedDetailGroups = suggestedRows.length > 0
    ? [
      {
        id: 'suggested-evidence-themes',
        title: 'Evidence Themes',
        icon: MdSource,
        iconVariant: 'evidence',
        badgeLabel: `${suggestedRows.length} item${suggestedRows.length === 1 ? '' : 's'}`,
        badgeVariant: 'primary',
        rows: suggestedRows,
      },
    ]
    : EMPTY_ARRAY
  const generatedInsightGroups = [
    ...generatedInsightSections.map((generatedSection, index) => {
      const generatedRows = buildProjectionDetailRows(generatedSection.bullets)
      const body = String(generatedSection.body || '').trim()
      const rows = [
        ...(body ? [{
          id: `generated-section-${index}-summary`,
          title: 'Summary',
          meta: body,
        }] : []),
        ...generatedRows,
      ]

      return {
        id: `generated-section-${index}-${generatedSection.heading || 'generated-insight'}`,
        title: generatedSection.heading || 'Generated Theme',
        icon: MdBolt,
        iconVariant: 'generated',
        badgeLabel: '',
        badgeVariant: 'primary',
        rows,
      }
    }),
    ...(supportingEvidenceRows.length > 0 ? [{
      id: 'supporting-evidence',
      title: supportingEvidenceProjection.title || 'Supporting Evidence',
      icon: MdFactCheck,
      iconVariant: 'evidence',
      badgeLabel: `${supportingEvidenceRows.length} item${supportingEvidenceRows.length === 1 ? '' : 's'}`,
      badgeVariant: 'success',
      rows: supportingEvidenceRows,
    }] : []),
    ...(boundaryRows.length > 0 ? [{
      id: 'generation-boundaries',
      title: boundariesProjection.title || 'Boundaries / Not Assumed',
      icon: MdOutlineWarningAmber,
      iconVariant: 'boundary',
      badgeLabel: `${boundaryRows.length} item${boundaryRows.length === 1 ? '' : 's'}`,
      badgeVariant: 'warning',
      rows: boundaryRows,
    }] : []),
  ].filter((group) => Array.isArray(group.rows) && group.rows.length > 0)
  const acceptedTruthGroups = [
    {
      id: 'accepted-truth-current',
      title: 'Accepted Truth',
      icon: MdFactCheck,
      iconVariant: 'truth',
      badgeLabel: formatRuntimeTokenLabel(section?.state?.status || (acceptedContent ? 'ACCEPTED' : 'DRAFT')),
      badgeVariant: getTokenStatusVariant(section?.state?.status || (acceptedContent ? 'ACCEPTED' : 'DRAFT')),
      content: <AcceptedTruthContent value={acceptedContent} />,
    },
  ]

  const handleChange = (event) => {
    setLocalError('')
    setDraftValue(event.target.value)
  }

  const parseCurrentDraftValue = () => {
    if (!canSave) return

    try {
      return parseDraftValue(section, draftValue)
    } catch (parseError) {
      setLocalError(parseError.message)
      return undefined
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const value = parseCurrentDraftValue()
    if (value === undefined) return

    await onSave?.({ section, value })
  }

  const handleDiscardContextChanges = () => {
    setLocalError('')
    setDraftValue(currentValue)
  }

  const handleNext = async () => {
    if (canSave) {
      const value = parseCurrentDraftValue()
      if (value === undefined) return

      if (onSaveAndNext) {
        await onSaveAndNext({ section, value })
        return
      }

      if (onSave && onNext) {
        const saved = await onSave({ section, value })
        if (saved) await onNext({ section })
        return
      }

      setLocalError('Save this section before continuing.')
      return
    }

    if (onNext) {
      await onNext({ section })
      return
    }

    setLocalError('Next section navigation is unavailable.')
  }

  const handlePrevious = async () => {
    if (canSave) {
      const value = parseCurrentDraftValue()
      if (value === undefined) return

      if (onSaveAndPrevious) {
        await onSaveAndPrevious({ section, value })
        return
      }

      if (onSave && onPrevious) {
        const saved = await onSave({ section, value })
        if (saved) await onPrevious({ section })
        return
      }

      setLocalError('Save this section before returning to the previous section.')
      return
    }

    if (onPrevious) {
      await onPrevious({ section })
      return
    }

    setLocalError('Previous section navigation is unavailable.')
  }

  const handleAcceptTruth = async () => {
    const accepted = await onAcceptSection?.({ section })
    if (accepted) {
      setActiveSectionContentTab(2)
    }
  }

  const handleSectionEvidenceFilesChange = async (event) => {
    if (originalUploadPending || sectionDocumentUploadPreparingRef.current) return
    const files = Array.from(event.target.files || [])
    setSectionDocumentUploadError('')
    setSectionDocumentSources([])

    if (files.length === 0) return

    sectionDocumentUploadPreparingRef.current = true
    setSectionDocumentUploadPreparing(true)

    try {
      const documentSources = await sectionUploads.prepare(files)
      setSectionDocumentSources(documentSources)
    } catch (uploadError) {
      setSectionDocumentSources([])
      setSectionDocumentUploadError(uploadError?.message || 'One or more section documents could not be prepared.')
    } finally {
      sectionDocumentUploadPreparingRef.current = false
      setSectionDocumentUploadPreparing(false)
    }
  }

  const handleClearSectionEvidenceFiles = () => {
    setSectionDocumentSources([])
    setSectionDocumentUploadError('')
    if (sectionDocumentInputRef.current) {
      sectionDocumentInputRef.current.value = ''
    }
  }

  const handleSectionEvidenceUpload = async () => {
    if (sectionDocumentUploadPreparingRef.current || sectionDocumentUploadPreparing) {
      setSectionDocumentUploadError('Wait for selected documents to finish preparing.')
      return
    }
    if (originalUploadPending || sectionDocumentUploadError || sectionDocumentSources.length === 0) return

    sectionDocumentUploadPreparingRef.current = true
    setSectionDocumentUploadPreparing(true)
    let uploaded
    try {
      uploaded = await sectionUploads.submit(sectionDocumentSources, (documentSources, transfer) => onUploadSectionEvidence?.({ section, documentSources, transfer }))
    } catch (error) {
      setSectionDocumentUploadError(error.message)
    } finally {
      sectionDocumentUploadPreparingRef.current = false
      setSectionDocumentUploadPreparing(false)
    }
    if (uploaded) {
      setSectionDocumentSources([])
      setSectionDocumentUploadError('')
      if (sectionDocumentInputRef.current) {
        sectionDocumentInputRef.current.value = ''
      }
    }
  }

  const handleClearPersistedSectionEvidence = async () => {
    const cleared = await onClearSectionEvidence?.({ section })
    if (cleared) {
      setShowSectionEvidenceClearWarning(false)
    }
  }

  const suggestedFromIntelligencePanel = (
    <section
      className="runtime-workspace__section-panel runtime-workspace__insight-card"
      aria-label={`Suggested from ${INTELLIGENCE_HUB_LABEL}`}
      tabIndex={0}
    >
      <div className="runtime-workspace__insight-header">
        <div>
          <h3>Suggested From {INTELLIGENCE_HUB_LABEL}</h3>
          <p className="runtime-workspace__insight-lede">
            {suggestedProjection.summary || scopedEvidenceSummary || `No ${INTELLIGENCE_HUB_EVIDENCE_LABEL} is projected for this section yet.`}
          </p>
        </div>
      </div>
      {suggestedBullets.length > 0 || suggestedProjection.summary ? (
        <>
          {suggestedDetailGroups.length > 0 ? (
            <SectionDetailGroupList groups={suggestedDetailGroups} ariaLabel="Evidence themes" />
          ) : null}
          {suggestedProjection.evidenceScope ? (
            <p className="runtime-workspace__insight-note">
              <span>{suggestedProjection.evidenceScope}</span>
            </p>
          ) : null}
        </>
      ) : hasRuntimeValue(scopedEvidenceView) ? (
        null
      ) : (
        <p className="runtime-workspace__insight-note">
          <span>No section-scoped intelligence is available yet.</span>
        </p>
      )}
    </section>
  )

  const additionalContextPanel = (
    <section className="runtime-workspace__section-panel" aria-label="Your Additional Context">
      <h3>Your Additional Context</h3>
      <RuntimeValueControl
        section={section}
        value={draftValue}
        editable={canWriteContext}
        disabled={isSaving}
        onChange={handleChange}
      />
      {!canWriteContext && (
        <p role="status">{reviewSaveNotice || (editable
          ? 'Save unavailable. Refresh to check the section and its current version.'
          : 'Save unavailable for this read-only section.')}</p>
      )}
      {canWriteContext ? (
        <div className="runtime-workspace__context-save-bar">
          <p id={unsavedContextReasonId}>
            {canSave || isSaving
              ? 'Save context changes before generating or accepting truth.'
              : 'No unsaved context changes.'}
          </p>
          <ButtonGroup
            align="start"
            stackOnMobile
            fullWidthOnMobile
            className="runtime-workspace__context-save-actions"
            aria-label={`${sectionDisplayLabel} context changes`}
          >
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!canSave}
              aria-describedby={canSave ? saveWarningId : undefined}
              leftIcon={<MdSave aria-hidden="true" />}
            >
              {isSaving ? 'Saving' : 'Save Changes'}
            </Button>
            {canSave || isSaving ? (
            <Button
              type="button"
              variant="warning"
              size="sm"
              disabled={isSaving}
              leftIcon={<MdClose aria-hidden="true" />}
              onClick={handleDiscardContextChanges}
            >
              Discard
            </Button>
            ) : null}
          </ButtonGroup>
        </div>
      ) : null}
    </section>
  )

  const sectionEvidenceUploadDisabledReason = !editable
    ? section?.readonlyReason || 'Current role or permissions do not allow section evidence extraction.'
    : isSaving
      ? 'Wait for the section save to finish before extracting evidence.'
      : isUploadingSectionEvidence
        ? 'Section evidence extraction is already running.'
        : sectionDocumentUploadPreparing
          ? 'Wait for selected documents to finish preparing.'
          : sectionDocumentUploadError
            ? sectionDocumentUploadError
            : ''
  const showSectionEvidenceUploadButton = sectionDocumentSources.length > 0
    && !originalUploadPending
    && !sectionDocumentUploadError
    && !sectionDocumentUploadPreparing
    && editable
    && !isSaving
  const sectionEvidenceUploadReasonId = `${section.key}-section-evidence-upload-reason`
  const sectionEvidenceReviewSummary = sectionEvidenceObjects.length > 0
    ? `${sectionEvidenceObjects.length} evidence object${sectionEvidenceObjects.length === 1 ? '' : 's'}: ${
      Number(sectionEvidence.acceptedEvidenceObjectCount || 0)
    } accepted, ${
      Number(sectionEvidence.pendingEvidenceObjectCount || 0)
    } pending, ${
      Number(sectionEvidence.rejectedEvidenceObjectCount || 0)
    } rejected`
    : ''
  const reviewAllSectionEvidenceDisabledReason = !editable
    ? section?.readonlyReason || 'Current role or permissions do not allow section evidence review.'
    : isSaving
      ? 'Wait for the section save to finish before accepting evidence.'
      : isUploadingSectionEvidence
        ? 'Wait for section evidence extraction to finish before accepting evidence.'
        : isClearingSectionEvidence
          ? 'Wait for section evidence cleanup to finish before accepting evidence.'
          : reviewingSectionEvidenceObjectId
            ? 'Wait for the section evidence review to finish before accepting more evidence.'
            : ''
  const canReviewAllSectionEvidence = editable
    && !isSaving
    && !isUploadingSectionEvidence
    && !isClearingSectionEvidence
    && !reviewingSectionEvidenceObjectId
  const reviewAllSectionEvidenceReasonId = `${section.key}-section-evidence-review-all-reason`
  const clearSectionEvidenceDisabledReason = !editable
    ? section?.readonlyReason || 'Current role or permissions do not allow section evidence cleanup.'
    : isSaving
      ? 'Wait for the section save to finish before clearing evidence.'
      : isUploadingSectionEvidence
        ? 'Wait for section evidence extraction to finish before clearing evidence.'
      : isClearingSectionEvidence
        ? 'Section evidence cleanup is already running.'
        : isReviewingAllSectionEvidence
          ? 'Section evidence bulk review is already running.'
        : reviewingSectionEvidenceObjectId
          ? 'Wait for the section evidence review to finish before clearing evidence.'
          : ''
  const canClearSectionEvidence = sectionEvidenceHasPersisted
    && editable
    && !isSaving
    && !isUploadingSectionEvidence
    && !isClearingSectionEvidence
    && !isReviewingAllSectionEvidence
    && !reviewingSectionEvidenceObjectId
  const clearSectionEvidenceTitleId = `${section.key}-section-evidence-clear-title`
  const clearSectionEvidenceCopyId = `${section.key}-section-evidence-clear-copy`
  const sectionEvidencePanel = (
    <section className="runtime-workspace__section-panel" aria-label="Section evidence">
      <div className="runtime-workspace__section-evidence-heading">
        <div>
          <h3>Section Evidence</h3>
          <p className="runtime-workspace__section-note">
            <span>{`${sectionEvidence.documentCount || 0} document${Number(sectionEvidence.documentCount || 0) === 1 ? '' : 's'} / ${sectionEvidence.evidenceObjectCount || 0} evidence object${Number(sectionEvidence.evidenceObjectCount || 0) === 1 ? '' : 's'}`}</span>
          </p>
        </div>
        <div className="runtime-workspace__section-evidence-heading-actions">
          <Badge variant={getTokenStatusVariant(sectionEvidenceStatus)} size="sm" pill outline>
            {formatRuntimeTokenLabel(sectionEvidenceStatus)}
          </Badge>
          {sectionEvidenceHasPersisted ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={!canClearSectionEvidence}
              loading={isClearingSectionEvidence}
              aria-describedby={clearSectionEvidenceDisabledReason ? `${section.key}-section-evidence-clear-reason` : undefined}
              leftIcon={<MdDelete aria-hidden="true" />}
              onClick={() => setShowSectionEvidenceClearWarning(true)}
            >
              Clear Section Evidence
            </Button>
          ) : null}
        </div>
      </div>
      {clearSectionEvidenceDisabledReason && sectionEvidenceHasPersisted ? (
        <p
          id={`${section.key}-section-evidence-clear-reason`}
          className="runtime-workspace__action-disabled-reason"
        >
          {clearSectionEvidenceDisabledReason}
        </p>
      ) : null}

      <div className="runtime-workspace__document-upload">
        <div className="runtime-workspace__document-upload-field">
          <div className="runtime-workspace__document-upload-label-row">
            <span id={`${section.key}-section-documents-label`} className="runtime-workspace__document-upload-label">
              Supporting Files
            </span>
            <DocumentStorageTooltip id={`${section.key}-section-documents-storage-note`} />
          </div>
          <input
            ref={sectionDocumentInputRef}
            id={`${section.key}-section-documents`}
            type="file"
            className="runtime-workspace__document-upload-input sr-only"
            accept={documentAccept(upload.policy)}
            multiple
            disabled={originalUploadPending || !upload.policy || !editable || isSaving || sectionDocumentSources.length > 0 || sectionDocumentUploadPreparing || isUploadingSectionEvidence}
            aria-labelledby={`${section.key}-section-documents-label`}
            aria-describedby={`${section.key}-section-documents-helper`}
            onChange={handleSectionEvidenceFilesChange}
          />
          {sectionDocumentSources.length > 0 ? (
            <Button
              type="button"
              variant="warning"
              size="sm"
              className="runtime-workspace__document-upload-cancel"
              disabled={originalUploadPending || isUploadingSectionEvidence}
              leftIcon={<MdClose aria-hidden="true" />}
              onClick={handleClearSectionEvidenceFiles}
            >
              Cancel
            </Button>
          ) : (
            <label
              htmlFor={`${section.key}-section-documents`}
              className={`btn btn--outline btn--sm runtime-workspace__document-upload-button${
                !editable || isSaving || sectionDocumentUploadPreparing || isUploadingSectionEvidence
                  ? ' runtime-workspace__document-upload-button--disabled'
                  : ''
              }`}
              aria-disabled={!editable || isSaving || sectionDocumentUploadPreparing || isUploadingSectionEvidence}
            >
              <MdUploadFile aria-hidden="true" />
              Select Files
            </label>
          )}
          {originalUploadPending ? <Button type="button" size="sm" variant="outline" disabled={isUploadingSectionEvidence}
            onClick={async () => { if (await onCheckSectionUpload(section)) handleClearSectionEvidenceFiles() }}>Check original extraction</Button> : null}
          {showSectionEvidenceUploadButton ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isUploadingSectionEvidence}
              loading={isUploadingSectionEvidence}
              aria-describedby={sectionEvidenceUploadDisabledReason ? sectionEvidenceUploadReasonId : undefined}
              leftIcon={<MdUploadFile aria-hidden="true" />}
              onClick={handleSectionEvidenceUpload}
            >
              Extract Evidence
            </Button>
          ) : null}
        </div>
        <span className="input-helper" id={`${section.key}-section-documents-helper`}>
          {DOCUMENT_EXTRACTION_HELPER_TEXT} {uploadLimitsLabel(upload.policy)}
        </span>
        {editable && !upload.policy ? <DocumentUploadPolicyRetry read={upload.policyRead} /> : null}
        {sectionDocumentUploadPreparing ? (
          <Status variant="info" size="sm" showIcon>Preparing selected documents</Status>
        ) : null}
        {sectionDocumentUploadError ? (
          <Status variant="error" size="sm" showIcon>{sectionDocumentUploadError}</Status>
        ) : null}
        <SelectedDocumentUploadList
          ariaLabel="Selected section supporting files"
          documents={sectionDocumentSources}
        />
        {sectionEvidenceUploadDisabledReason && showSectionEvidenceUploadButton ? (
          <p
            id={sectionEvidenceUploadReasonId}
            className="runtime-workspace__action-disabled-reason"
          >
            {sectionEvidenceUploadDisabledReason}
          </p>
        ) : null}
      </div>

      {sectionEvidenceDocuments.length > 0 ? (
        <ul className="runtime-workspace__plain-list runtime-workspace__document-upload-list" aria-label="Persisted section supporting files">
          {sectionEvidenceDocuments.map((document) => (
            <li key={document.sectionDocumentId || `${document.fileName}-${document.uploadedAt}`}>
              <strong>{document.fileName || 'Supporting file'}</strong>
              <span>{[
                document.status ? formatRuntimeTokenLabel(document.status) : '',
                document.sizeBytes ? formatDocumentSize(document.sizeBytes) : '',
                document.evidenceObjectsGenerated ? `${document.evidenceObjectsGenerated} evidence object${Number(document.evidenceObjectsGenerated) === 1 ? '' : 's'}` : '',
              ].filter(Boolean).join(' / ')}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Status variant="neutral" size="sm" showIcon>No section files added</Status>
      )}

      {sectionEvidenceObjects.length > 0 ? (
        <div className="runtime-workspace__section-evidence-review">
          <div className="runtime-workspace__section-evidence-review-header">
            <p className="runtime-workspace__section-evidence-summary">
              {sectionEvidenceReviewSummary}
            </p>
            {Number(sectionEvidence.pendingEvidenceObjectCount || 0) > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canReviewAllSectionEvidence}
                loading={isReviewingAllSectionEvidence}
                aria-describedby={reviewAllSectionEvidenceDisabledReason ? reviewAllSectionEvidenceReasonId : undefined}
                leftIcon={<MdCheckCircle aria-hidden="true" />}
                onClick={() => onReviewAllSectionEvidence?.({ section })}
              >
                Accept All
              </Button>
            ) : null}
          </div>
          {reviewAllSectionEvidenceDisabledReason && Number(sectionEvidence.pendingEvidenceObjectCount || 0) > 0 ? (
            <p
              id={reviewAllSectionEvidenceReasonId}
              className="runtime-workspace__action-disabled-reason"
            >
              {reviewAllSectionEvidenceDisabledReason}
            </p>
          ) : null}
          <div
            className="runtime-workspace__section-evidence-scroll"
            role="region"
            aria-label="Section evidence objects review"
            tabIndex={0}
          >
            <ul className="runtime-workspace__plain-list runtime-workspace__plain-list--evidence-objects" aria-label="Section evidence objects">
              {sectionEvidenceObjects.map((evidenceObject) => {
                const evidenceObjectId = String(evidenceObject?.evidenceObjectId || '').trim()
                const reviewStatus = String(evidenceObject?.reviewStatus || 'PENDING').trim().toUpperCase()
                const reviewDisabled = !editable || isSaving || Boolean(reviewingSectionEvidenceObjectId)
                const reviewingThisObject = reviewingSectionEvidenceObjectId === evidenceObjectId
                const evidenceSnippet = String(
                  evidenceObject?.snippet
                    || evidenceObject?.evidenceSnippet
                    || '',
                ).trim()

                return (
                  <li key={evidenceObjectId || `${evidenceObject.sourceId}-${evidenceObject.category}`}>
                    <div className="runtime-workspace__evidence-object-heading">
                      <div>
                        <strong>{evidenceObject.category || evidenceObject.coverageArea || 'Section Evidence'}</strong>
                        <span>{[
                          evidenceObject.coverageArea,
                          evidenceObject.sourceFileName,
                        ].filter(Boolean).join(' / ')}</span>
                        {evidenceSnippet ? (
                          <p className="runtime-workspace__evidence-object-snippet">
                            {normalizeIntelligenceHubDisplayText(evidenceSnippet)}
                          </p>
                        ) : null}
                      </div>
                      <Badge variant={getTokenStatusVariant(reviewStatus)} size="sm" pill outline>
                        {formatRuntimeTokenLabel(reviewStatus)}
                      </Badge>
                    </div>
                    <div className="runtime-workspace__evidence-object-actions">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reviewDisabled || reviewStatus === 'ACCEPTED'}
                        loading={reviewingThisObject}
                        leftIcon={<MdCheckCircle aria-hidden="true" />}
                        onClick={() => onReviewSectionEvidence?.({
                          section,
                          evidenceObjectId,
                          reviewStatus: 'ACCEPTED',
                        })}
                      >
                        Accept
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={reviewDisabled || reviewStatus === 'REJECTED'}
                        loading={reviewingThisObject}
                        leftIcon={<MdClose aria-hidden="true" />}
                        onClick={() => onReviewSectionEvidence?.({
                          section,
                          evidenceObjectId,
                          reviewStatus: 'REJECTED',
                        })}
                      >
                        Reject
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      ) : null}
      <Dialog
        open={showSectionEvidenceClearWarning}
        onClose={() => {
          if (!isClearingSectionEvidence) setShowSectionEvidenceClearWarning(false)
        }}
        size="sm"
        closeOnBackdropClick={!isClearingSectionEvidence}
        closeOnEscape={!isClearingSectionEvidence}
        showCloseButton={!isClearingSectionEvidence}
        className="runtime-workspace__section-evidence-clear-dialog"
        role="alertdialog"
        aria-labelledby={clearSectionEvidenceTitleId}
        aria-describedby={clearSectionEvidenceCopyId}
      >
        <Dialog.Header>
          <h2 id={clearSectionEvidenceTitleId}>Clear section evidence?</h2>
        </Dialog.Header>
        <Dialog.Body>
          <div className="runtime-workspace__reset-warning-copy">
            <MdOutlineWarningAmber aria-hidden="true" />
            <div>
              <p id={clearSectionEvidenceCopyId}>
                This clears extracted supporting files and evidence objects for {sectionDisplayLabel}.
                Intelligence Hub evidence is unchanged. Accepted truth may need regeneration.
              </p>
            </div>
          </div>
        </Dialog.Body>
        <Dialog.Footer>
          <div className="runtime-workspace__reset-warning-actions">
            <Button
              type="button"
              variant="danger"
              size="sm"
              leftIcon={<MdDelete aria-hidden="true" />}
              disabled={!canClearSectionEvidence}
              loading={isClearingSectionEvidence}
              onClick={handleClearPersistedSectionEvidence}
            >
              Clear Evidence
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<MdClose aria-hidden="true" />}
              disabled={isClearingSectionEvidence}
              onClick={() => setShowSectionEvidenceClearWarning(false)}
            >
              Cancel
            </Button>
          </div>
        </Dialog.Footer>
      </Dialog>
    </section>
  )

  const generatedInsightPanel = (
    <section
      className="runtime-workspace__section-panel runtime-workspace__insight-card"
      aria-label="Generated content"
      tabIndex={0}
    >
      <div className="runtime-workspace__insight-header">
        <div>
          <h3>{generatedInsightProjection.title || 'Generated Insight'}</h3>
          <p className="runtime-workspace__insight-lede">
            {generatedInsightProjection.summary || generatedContent || 'Awaiting generation'}
          </p>
        </div>
      </div>
      {generatedInsightGroups.length > 0 ? (
        <SectionDetailGroupList groups={generatedInsightGroups} ariaLabel="Generated insight groups" />
      ) : null}
      {truthEligibilityMessage ? (
        <p className="runtime-workspace__insight-note">
          <span>{truthEligibilityMessage}</span>
        </p>
      ) : null}
    </section>
  )

  const acceptedTruthPanel = (
    <section className="runtime-workspace__section-panel" aria-label="Accepted truth" tabIndex={0}>
      <h3>Accepted Truth</h3>
      <SectionDetailGroupList groups={acceptedTruthGroups} ariaLabel="Accepted truth groups" />
    </section>
  )

  const stateAndReviewContent = (
    <div className="runtime-workspace__section-state-row" aria-label="State and review">
      <Status variant={getTokenStatusVariant(sectionDisplayStatus || 'DRAFT')} size="sm" showIcon>
        {formatRuntimeTokenLabel(sectionDisplayStatus || 'DRAFT')}
        {Number(section?.state?.revisionCount || 0) > 0
          ? `, ${section.state.revisionCount} revision${section.state.revisionCount === 1 ? '' : 's'}`
          : ''}
      </Status>
      <Status variant={getTokenStatusVariant(section?.review?.status)} size="sm" showIcon>
        {formatRuntimeTokenLabel(section?.review?.status || 'PENDING_REVIEW')}
      </Status>
    </div>
  )

  const governedIntelligenceContent = (
    <div className="runtime-workspace__section-intelligence" role="region" aria-label="Governed intelligence">
      <SectionDetailRows rows={governedIntelligenceRows} ariaLabel="Governed intelligence states" />
    </div>
  )

  const compareContent = showCompare ? (
    <div
      className="runtime-workspace__compare"
      role="region"
      aria-label="Section truth comparison"
      tabIndex={0}
    >
      {compareGroups.filter(group => !historyReference || !group.id.startsWith('previous-')).map((compareGroup) => (
        <section
          className={`runtime-workspace__section-panel runtime-workspace__compare-panel${
            compareGroup.id.startsWith('previous-') ? ' runtime-workspace__compare-panel--history' : ''
          }`}
          key={compareGroup.id}
          aria-label={compareGroup.title}
        >
          <h3>{compareGroup.title}</h3>
          <SectionDetailGroupList
            groups={compareGroup.groups}
            ariaLabel={`${compareGroup.title} comparison details`}
          />
        </section>
      ))}
      {historyReference ? <ReferencedSectionComparison key={JSON.stringify(historyReadContext)} context={historyReadContext} reference={historyReference} revisionIndex={referencedRevisionIndex} /> : null}
    </div>
  ) : null

  const tabbedSectionContent = (
    <div
      className="runtime-workspace__section-tabs-region"
      role="region"
      aria-label="Ownership zones"
    >
      <TabView
        activeTab={activeSectionContentTab}
        onTabChange={setActiveSectionContentTab}
        variant="default"
        size="sm"
        className="runtime-workspace__section-tabs"
        aria-label={`${sectionDisplayLabel} sections`}
      >
        <TabView.Tab label="Overview">
          <div className="runtime-workspace__section-tab-panel">
            <div className="runtime-workspace__section-panels runtime-workspace__section-panels--overview">
              {suggestedFromIntelligencePanel}
              {generatedInsightPanel}
            </div>
          </div>
        </TabView.Tab>
        <TabView.Tab label="Context">
          <div className="runtime-workspace__section-tab-panel">
            <div className="runtime-workspace__section-panels runtime-workspace__section-panels--context">
              {additionalContextPanel}
              {sectionEvidencePanel}
            </div>
          </div>
        </TabView.Tab>
        <TabView.Tab label="Truth">
          <div className="runtime-workspace__section-tab-panel">
            <div className="runtime-workspace__section-panels runtime-workspace__section-panels--truth">
              {acceptedTruthPanel}
            </div>
            {compareContent}
          </div>
        </TabView.Tab>
        <TabView.Tab label="Governance">
          <div className="runtime-workspace__section-tab-panel">
            {stateAndReviewContent}
            {governedIntelligenceContent}
          </div>
        </TabView.Tab>
      </TabView>
    </div>
  )

  return (
    <li id={id} className="runtime-workspace__section-item">
      <Card variant="default" className="runtime-workspace__section-card">
        <Card.Body className="runtime-workspace__section-body">
          <form className="runtime-workspace__section-form" onSubmit={handleSubmit}>
            <div className="runtime-workspace__section-heading">
              <div>
                <h2>{sectionDisplayLabel}</h2>
                {showRuntimePath ? (
                  <p>{section.runtimePath}</p>
                ) : null}
              </div>
              <div className="runtime-workspace__section-badges">
                {section.required ? (
                  <Badge variant="warning" size="sm" pill outline>Required</Badge>
                ) : null}
                <Badge variant={canWriteContext ? 'success' : 'neutral'} size="sm" pill outline>
                  {canWriteContext ? 'Editable' : lockedInspection ? 'Locked Inspection Mode' : 'Read only preview'}
                </Badge>
              </div>
            </div>
            {canSave && (
              <p id={saveWarningId} role="status" className="runtime-workspace__insight-note">
                Saving these changes clears the previous validation. Run validation again before submitting.
              </p>
            )}
            {tabbedSectionContent}
            {resolvedFeedback ? (
              <Status
                variant={resolvedFeedback.variant}
                size="sm"
                showIcon
              >
                {resolvedFeedback.message}
              </Status>
            ) : null}
            <div
              className="runtime-workspace__section-command-strip"
              role="group"
              aria-label={`${sectionDisplayLabel} actions`}
            >
              {showPreviousAction ? (
                <div className="runtime-workspace__section-command-cell runtime-workspace__section-command-cell--nav">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    iconOnly
                    leftIcon={<MdArrowBack aria-hidden="true" />}
                    aria-label="Previous"
                    title={previousActionTitle}
                    aria-describedby={canSave ? saveWarningId : undefined}
                    onClick={handlePrevious}
                  >
                    <span className="sr-only">Previous</span>
                  </Button>
                </div>
              ) : null}
              {showGenerateAction ? (
                <div className="runtime-workspace__section-command-cell">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={Boolean(generateDisabledReason)}
                    loading={executingActionKey === SECTION_ACTION_KEYS.GENERATE_SECTION}
                    aria-describedby={generateDisabledReason ? generateReasonId : undefined}
                    leftIcon={<MdBolt aria-hidden="true" />}
                    onClick={() => onExecuteSectionAction?.({ action: generateAction, section })}
                  >
                    {generateLabel}
                  </Button>
                  {generateDisabledReason ? (
                    <p id={generateReasonId} className="runtime-workspace__action-disabled-reason">
                      {generateDisabledReason}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {showRegenerateAction ? (
                <div className="runtime-workspace__section-command-cell">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={Boolean(regenerateDisabledReason)}
                    loading={executingActionKey === SECTION_ACTION_KEYS.REGENERATE_SECTION}
                    aria-describedby={regenerateDisabledReason ? regenerateReasonId : undefined}
                    leftIcon={<MdRefresh aria-hidden="true" />}
                    onClick={() => onExecuteSectionAction?.({ action: regenerateAction, section })}
                  >
                    {regenerateLabel}
                  </Button>
                  {regenerateDisabledReason ? (
                    <p id={regenerateReasonId} className="runtime-workspace__action-disabled-reason">
                      {regenerateDisabledReason}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {showCompareAction ? (
                <div className="runtime-workspace__section-command-cell">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    leftIcon={<MdCompareArrows aria-hidden="true" />}
                    onClick={() => {
                      setShowCompare((current) => !current)
                      setActiveSectionContentTab(2)
                    }}
                  >
                    Compare
                  </Button>
                </div>
              ) : null}
              {showAcceptAction ? (
                <div className="runtime-workspace__section-command-cell">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={Boolean(acceptDisabledReason)}
                    loading={isAcceptingSection}
                    aria-describedby={acceptDisabledReason ? acceptReasonId : undefined}
                    leftIcon={<MdCheckCircle aria-hidden="true" />}
                    onClick={handleAcceptTruth}
                  >
                    Accept Truth
                  </Button>
                  {acceptDisabledReason ? (
                    <p id={acceptReasonId} className="runtime-workspace__action-disabled-reason">
                      {acceptDisabledReason}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {showNextAction ? (
                <div className="runtime-workspace__section-command-cell runtime-workspace__section-command-cell--nav">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    iconOnly
                    leftIcon={<MdArrowForward aria-hidden="true" />}
                    aria-label="Next"
                    title={nextActionTitle}
                    aria-describedby={canSave ? saveWarningId : undefined}
                    onClick={handleNext}
                  >
                    <span className="sr-only">Next</span>
                  </Button>
                </div>
              ) : null}
            </div>
            {validationMessages.length > 0 ? (
              <ul className="runtime-workspace__validation-list" aria-label={`${sectionDisplayLabel} validation messages`}>
                {validationMessages.map((message, index) => (
                  <li key={`${message.validationKey ?? section.key}-${index}`}>
                    <Status
                      variant={String(message.severity ?? '').toUpperCase() === 'ERROR' ? 'error' : 'warning'}
                      size="sm"
                      showIcon
                    >
                      {message.message}
                    </Status>
                  </li>
                ))}
              </ul>
            ) : null}
          </form>
        </Card.Body>
      </Card>
    </li>
  )
}

function RuntimeActionButton({
  action,
  disabled = false,
  executing = false,
  onExecute,
}) {
  const enabled = Boolean(action?.enabled)
  const disabledReason = String(action?.disabledReason ?? '').trim()
  const actionKey = normalizeRuntimeActionToken(action?.governedAction || action?.actionKey || 'runtime-action')
  const actionLabel = getRuntimeActionLabel(action, actionKey)
  const disabledReasonId = disabledReason
    ? `runtime-action-disabled-${actionKey.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`
    : undefined
  const tooltipId = disabledReasonId ? `${disabledReasonId}-tooltip` : undefined
  const actionButton = (
    <Button
      type="button"
      variant={getActionButtonVariant(action)}
      size="sm"
      disabled={!enabled || disabled}
      loading={executing}
      aria-describedby={!enabled && disabledReason ? disabledReasonId : undefined}
      onClick={() => onExecute?.(action)}
      leftIcon={
        enabled ? (
          <MdBolt className="runtime-workspace__action-icon runtime-workspace__action-icon--execute" aria-hidden="true" />
        ) : (
          <MdInfoOutline className="runtime-workspace__action-icon runtime-workspace__action-icon--info" aria-hidden="true" />
        )
      }
    >
      {actionLabel}
    </Button>
  )

  return (
    <div className="runtime-workspace__action-item">
      {!enabled && disabledReason && disabledReasonId && tooltipId ? (
        <>
          <Tooltip
            id={tooltipId}
            content={disabledReason}
            position="top"
            className="runtime-workspace__action-tooltip"
          >
            <span
              className="runtime-workspace__action-tooltip-trigger"
              tabIndex={0}
              aria-label={`${actionLabel} unavailable. ${disabledReason}`}
            >
              {actionButton}
            </span>
          </Tooltip>
          <p
            id={disabledReasonId}
            className="runtime-workspace__action-disabled-reason runtime-workspace__action-disabled-reason--tooltip-only sr-only"
          >
            {disabledReason}
          </p>
        </>
      ) : (
        actionButton
      )}
    </div>
  )
}

function RuntimeProgressSummary({
  sectionsAvailable = false,
  readiness = null,
  sections = EMPTY_ARRAY,
  workspaceName = '',
  revisionNumber = null,
  reviewItemCount = null,
}) {
  const [assuranceOpen, setAssuranceOpen] = useState(false)
  const { ready: requiredCompleteCount, required: requiredTotal } = getReadySectionCounts(readiness)
  const hasRequiredTruth = requiredCompleteCount !== null
    && requiredTotal !== null
    && requiredTotal > 0
  const generatedCount = sectionsAvailable && sections.length > 0
    ? sections.filter((section) =>
        hasRuntimeValue(section?.generated?.content ?? section?.generated)
        || hasRuntimeStateSummaryAcceptedTruth(section),
      ).length
    : null
  const requiredPercent = hasRequiredTruth
    ? Math.round((requiredCompleteCount / requiredTotal) * 100)
    : null
  const requiredPercentLabel = hasRequiredTruth ? `${requiredPercent}%` : 'Unavailable'
  const completionLabel = hasRequiredTruth
    ? `${requiredCompleteCount} of ${requiredTotal} required sections have accepted truth ready`
    : 'Section readiness progress is unavailable'

  return (
    <div className="runtime-workspace__progress-summary" aria-label="Execution progress summary">
      <div className="runtime-workspace__assurance-summary">
        <button
          type="button"
          className="runtime-workspace__assurance-trigger"
          aria-haspopup="dialog"
          aria-expanded={assuranceOpen}
          onClick={() => setAssuranceOpen(true)}
        >
          <span className="runtime-workspace__assurance-mark" aria-hidden="true">?</span>
          <span className="runtime-workspace__assurance-label">
            <small>Intelligence Assurance</small>
            <strong>Unavailable</strong>
          </span>
        </button>
        <strong className="runtime-workspace__understanding-percent">{requiredPercentLabel}</strong>
      </div>
      {hasRequiredTruth ? (
        <ProgressBar
          ariaLabel={completionLabel}
          className="runtime-workspace__progress-meter"
          size="sm"
          value={requiredPercent}
        />
      ) : (
        <div className="runtime-workspace__progress-unavailable">
          <span>Section readiness progress unavailable</span>
        </div>
      )}
      <ul className="runtime-workspace__metric-list" aria-label="Execution workspace metrics">
        <li>
          <span>Ready</span>
          <strong className="runtime-workspace__metric-value runtime-workspace__metric-value--success">
            {hasRequiredTruth ? `${requiredCompleteCount}/${requiredTotal}` : 'Unavailable'}
          </strong>
        </li>
        <li>
          <span>Generated</span>
          <strong className="runtime-workspace__metric-value">
            {generatedCount !== null ? generatedCount : 'Unavailable'}
          </strong>
        </li>
        <li className="runtime-workspace__metric--warning">
          <span>Review items</span>
          <strong className="runtime-workspace__metric-value">{Number.isSafeInteger(reviewItemCount) && reviewItemCount >= 0 ? reviewItemCount : 'Unavailable'}</strong>
        </li>
      </ul>
      <Dialog
        open={assuranceOpen}
        onClose={() => setAssuranceOpen(false)}
        size="sm"
        aria-labelledby="runtime-workspace-assurance-title"
      >
        <Dialog.Header>
          <h2 id="runtime-workspace-assurance-title">Intelligence Assurance</h2>
        </Dialog.Header>
        <Dialog.Body>
          <p>
            An assurance level and its supporting measures are unavailable in the Execution Workspace summary
            {workspaceName ? ` for ${workspaceName}` : ''}
            {Number.isSafeInteger(revisionNumber) ? ` · R${revisionNumber}` : ''}.
          </p>
          <p>Section readiness progress describes workspace sections; it does not establish an assurance level.</p>
        </Dialog.Body>
        <Dialog.Footer>
          <Button type="button" variant="outline" size="sm" onClick={() => setAssuranceOpen(false)}>
            Close
          </Button>
        </Dialog.Footer>
      </Dialog>
    </div>
  )
}

function RuntimeSectionNavigation({
  activeKey = DISCOVERY_NAV_KEY,
  discoveryState = 'Evidence Not Ready',
  lockedInspection = false,
  onSelectDiscovery,
  onSelectOutcomeStudio,
  onSelectSection,
  outcomeStudioState = 'Not Ready',
  sections = EMPTY_ARRAY,
}) {
  const navItems = sections.map((section, index) => {
    const label = getSectionDisplayLabel(section, `Guided item ${index + 1}`)
    const status = getSectionNavigationStatus(section, { lockedInspection })
    const sectionKey = section?.sectionKey || section?.key || getSectionDomId(section, index)
    const displayNumber = index + 1
    return {
      displayNumber,
      isActive: activeKey === sectionKey,
      label,
      sectionKey,
      status,
      index,
    }
  })
  const renderNavigationItem = (item) => (
    <li key={`${item.sectionKey}-nav`}>
      <button
        type="button"
        className={[
          'runtime-workspace__section-nav-button',
          item.isActive && 'runtime-workspace__section-nav-button--active',
        ].filter(Boolean).join(' ')}
        aria-current={item.isActive ? 'step' : undefined}
        onClick={() => onSelectSection?.(item.index)}
      >
        <span>{item.displayNumber}</span>
        <strong title={item.label}>{item.label}</strong>
        <small>{item.status}</small>
      </button>
    </li>
  )

  return (
    <nav className="runtime-workspace__section-nav" aria-label="Guided section navigation">
      <div className="runtime-workspace__section-nav-scroll">
        <ol className="runtime-workspace__section-nav-list">
          <li>
            <button
              type="button"
              className={[
                'runtime-workspace__section-nav-button',
                activeKey === DISCOVERY_NAV_KEY && 'runtime-workspace__section-nav-button--active',
              ].filter(Boolean).join(' ')}
              aria-current={activeKey === DISCOVERY_NAV_KEY ? 'step' : undefined}
              onClick={onSelectDiscovery}
            >
              <span>0</span>
              <strong title={INTELLIGENCE_HUB_LABEL}>{INTELLIGENCE_HUB_LABEL}</strong>
              <small>{discoveryState}</small>
            </button>
          </li>
          {navItems.map(renderNavigationItem)}
          <li>
            <button
              type="button"
              className={[
                'runtime-workspace__section-nav-button',
                activeKey === OUTCOME_STUDIO_NAV_KEY && 'runtime-workspace__section-nav-button--active',
              ].filter(Boolean).join(' ')}
              aria-current={activeKey === OUTCOME_STUDIO_NAV_KEY ? 'step' : undefined}
              onClick={onSelectOutcomeStudio}
            >
              <span><MdAccountTree aria-hidden="true" /></span>
              <strong title={OUTCOME_STUDIO_LABEL}>{OUTCOME_STUDIO_LABEL}</strong>
              <small>{outcomeStudioState}</small>
            </button>
          </li>
        </ol>
      </div>
    </nav>
  )
}

const getOutputLabPayload = (response) => response?.data ?? response ?? null


const getTruthQualityPayload = (response) => response?.data ?? response ?? null

const getRuntimeStateGraphProjectionPayload = (response) => response?.data?.graph ?? response?.graph ?? null

const getRuntimeStateGraphManifestPayload = (response) => response?.data?.manifest ?? response?.manifest ?? null

const getRuntimeStateEvidencePagePayload = (response) => {
  const payload = response?.data?.data ?? response?.data ?? response ?? null
  return Array.isArray(payload?.evidenceObjects) ? payload : null
}

const getRuntimeStateBootstrapPayload = (response) => {
  const payload = response?.data?.data ?? response?.data ?? response ?? null
  const control = payload?.control
  const stateVersion = String(control?.stateVersion ?? payload?.stateVersion ?? '').trim()
  if (
    !payload
    || !control
    || typeof control !== 'object'
    || Array.isArray(control)
    || !String(control.id ?? '').trim()
    || !String(control.runtimeInstanceKey ?? '').trim()
    || !stateVersion
    || !Array.isArray(payload.sections)
  ) {
    return null
  }
  return payload
}

const normalizeRuntimeStateIdentity = (value) => String(value ?? '').trim().toLowerCase()

const normalizeRuntimeStateSectionKey = (value) => normalizeRuntimeStateIdentity(value)
  .replace(/_/g, '-')
  .replace(/[^a-z0-9-]+/g, '-')
  .replace(/-+/g, '-')
  .replace(/^-+|-+$/g, '')

const isRuntimeWorkspaceKey = (value, expectedKey) =>
  normalizeRuntimeStateSectionKey(value) === normalizeRuntimeStateSectionKey(expectedKey)

const getRuntimeStateSummary = (summary) => summary ?? {}

const composeRuntimeSections = ({ renderer, bootstrap }) => {
  if (!renderer || !bootstrap) return { sections: EMPTY_ARRAY, error: null }

  const rendererSections = Array.isArray(renderer.sections) ? renderer.sections : EMPTY_ARRAY
  if (renderer.sectionStateSource !== 'runtime_state_v2') {
    return { sections: rendererSections, error: null }
  }

  const runtimeInstance = renderer.runtimeInstance
  const control = bootstrap.control
  const rendererPackage = renderer.package ?? {}
  const identityPairs = [
    ['runtime id', runtimeInstance?.id, control?.id],
    ['runtime key', runtimeInstance?.runtimeInstanceKey, control?.runtimeInstanceKey],
    ['customer', runtimeInstance?.customerId, control?.customerId],
    ['tenant', runtimeInstance?.tenantId, control?.tenantId],
    ['package id', runtimeInstance?.packageId, control?.packageId],
    ['package key', rendererPackage.packageKey ?? runtimeInstance?.packageKey, control?.packageKey],
    ['package version', rendererPackage.frameworkVersion ?? runtimeInstance?.packageVersion, control?.packageVersion],
    ['state version', runtimeInstance?.stateVersion, control?.stateVersion ?? bootstrap.stateVersion],
  ]
  const mismatchedIdentity = identityPairs.find(([, rendererValue, bootstrapValue]) => {
    const left = normalizeRuntimeStateIdentity(rendererValue)
    const right = normalizeRuntimeStateIdentity(bootstrapValue)
    return !left || !right || left !== right
  })
  if (mismatchedIdentity) {
    return {
      sections: EMPTY_ARRAY,
      error: { message: `Runtime State V2 ${mismatchedIdentity[0]} does not match the renderer shell.` },
    }
  }

  const summaries = Array.isArray(bootstrap.sections) ? bootstrap.sections : EMPTY_ARRAY
  const rendererKeys = rendererSections.map((section) =>
    normalizeRuntimeStateSectionKey(section?.sectionKey || section?.key),
  )
  const summaryKeys = summaries.map((section) => normalizeRuntimeStateSectionKey(section?.sectionKey))
  const rendererKeySet = new Set(rendererKeys)
  const summaryKeySet = new Set(summaryKeys)
  const unexpectedSummaryKeys = summaryKeys.filter((key) => !rendererKeySet.has(key))
  const catalogueMismatch = rendererKeys.some((key) => !key)
    || summaryKeys.some((key) => !key)
    || rendererKeySet.size !== rendererKeys.length
    || summaryKeySet.size !== summaryKeys.length
    || unexpectedSummaryKeys.some((key) => !HIDDEN_RUNTIME_STATE_SECTION_KEYS.has(key))
    || rendererKeys.some((key) => !summaryKeySet.has(key))
  if (catalogueMismatch) {
    return {
      sections: EMPTY_ARRAY,
      error: { message: 'Runtime State V2 section catalogue does not match the renderer package.' },
    }
  }

  const summaryByKey = new Map(summaries.map((summary) => [
    normalizeRuntimeStateSectionKey(summary.sectionKey),
    summary,
  ]))
  return {
    error: null,
    sections: rendererSections.map((section) => {
      const sectionKey = normalizeRuntimeStateSectionKey(section?.sectionKey || section?.key)
      const summary = getRuntimeStateSummary(summaryByKey.get(sectionKey))
      return {
        key: section.key || sectionKey,
        sectionKey,
        runtimePath: section.runtimePath,
        label: section.label,
        shortLabel: section.shortLabel,
        control: section.control,
        dataType: section.dataType,
        allowedValues: section.allowedValues,
        allowedValueLabels: section.allowedValueLabels,
        required: section.required,
        helpText: section.helpText,
        placeholder: section.placeholder,
        editable: section.editable,
        visible: section.visible,
        readonlyReason: section.readonlyReason,
        allowedOperations: section.allowedOperations,
        requiredPermissions: section.requiredPermissions,
        source: section.source,
        displayOrder: section.displayOrder,
        sectionGroup: section.sectionGroup,
        presentationKey: section.presentationKey,
        collapsedByDefault: section.collapsedByDefault,
        validationKeys: section.validationKeys,
        value: '',
        generated: null,
        accepted: null,
        review: {},
        revisions: [],
        acceptedRevisions: [],
        dependencies: {},
        validationMessages: [],
        state: {
          status: summary.truthStatus || summary.stateStatus || 'DRAFT',
          revisionCount: 0,
          stateVersion: summary.stateVersion,
          sourceStateVersion: summary.sourceStateVersion,
          truthHash: summary.truthHash,
          contentHash: summary.contentHash,
          updatedAt: summary.updatedAt,
        },
        runtimeStateSummary: summary,
      }
    }),
  }
}

const getRuntimeStateSectionDetailPayload = (response, { sectionKey, stateVersion } = {}) => {
  const payload = response?.data?.data ?? response?.data ?? response ?? null
  const section = payload?.section
  const expectedSectionKey = String(sectionKey ?? '').trim().toLowerCase()
  const expectedStateVersion = String(stateVersion ?? '').trim()
  if (
    !section
    || typeof section !== 'object'
    || Array.isArray(section)
    || String(section.sectionKey ?? '').trim().toLowerCase() !== expectedSectionKey
    || String(section.stateVersion ?? '').trim() !== expectedStateVersion
    || !section.sectionDetail
    || typeof section.sectionDetail !== 'object'
    || Array.isArray(section.sectionDetail)
  ) {
    return null
  }
  return section
}

const hasRuntimeStateSectionVersionDrift = (response, { bootstrap, runtimeInstanceId, customerId, tenantId, sectionKey }) => {
  const payload = response?.data?.data ?? response?.data ?? response ?? null
  const control = payload?.control
  const sectionVersion = payload?.section?.stateVersion
  if (!control || typeof control !== 'object' || Array.isArray(control)
    || typeof sectionVersion !== 'string' || !sectionVersion.trim()
    || sectionVersion === bootstrap?.stateVersion || control.stateVersion !== sectionVersion
    || !getRuntimeStateSectionDetailPayload(response, { sectionKey, stateVersion: sectionVersion })
    || (payload.section.sourceStateVersion !== undefined && payload.section.sourceStateVersion !== sectionVersion)) return false
  const sameIdentity = ['id', 'runtimeInstanceKey', 'customerId', 'tenantId', 'packageId', 'packageKey', 'packageVersion', 'runtimeType', 'frameworkKey']
    .every(key => typeof control[key] === 'string' && control[key].trim()
      && control[key] === bootstrap?.control?.[key])
  return sameIdentity && [control.id, control.runtimeInstanceKey].includes(runtimeInstanceId)
    && control.customerId === customerId && control.tenantId === tenantId
}

const TRUTH_CERTIFICATION_VARIANTS = Object.freeze({
  STRATEGIC_TRUTH: 'success',
  CERTIFIED_TRUTH: 'success',
  EVIDENCE_SUPPORTED: 'warning',
  EVIDENCE_PRESENT: 'warning',
  UNCERTIFIED: 'error',
})

const UNKNOWN_TRUTH_CERTIFICATION_LEVELS = new Set()

const TRUTH_QUALITY_BAND_VARIANTS = Object.freeze({
  VERY_HIGH: 'success',
  HIGH: 'success',
  MEDIUM: 'warning',
  LOW: 'warning',
  NONE: 'error',
})

const TRUTH_CONTRADICTION_RISK_VARIANTS = Object.freeze({
  LOW: 'success',
  MEDIUM: 'warning',
  HIGH: 'error',
  BLOCKING: 'error',
})

const warnUnknownTruthCertificationLevel = (level) => {
  const normalizedLevel = normalizeRuntimeActionToken(level)
  if (
    !import.meta.env?.DEV
    || !normalizedLevel
    || TRUTH_CERTIFICATION_VARIANTS[normalizedLevel]
    || UNKNOWN_TRUTH_CERTIFICATION_LEVELS.has(normalizedLevel)
  ) {
    return
  }
  UNKNOWN_TRUTH_CERTIFICATION_LEVELS.add(normalizedLevel)
  console.warn(
    `Unknown Truth Quality certification level "${normalizedLevel}" received from the runtime API; using neutral status styling.`,
  )
}

const getTruthCertificationVariant = (level) => {
  const normalizedLevel = normalizeRuntimeActionToken(level)
  const variant = TRUTH_CERTIFICATION_VARIANTS[normalizedLevel]
  if (variant) return variant
  warnUnknownTruthCertificationLevel(normalizedLevel)
  return 'neutral'
}

const getTruthQualityBandVariant = (band) =>
  TRUTH_QUALITY_BAND_VARIANTS[normalizeRuntimeActionToken(band)] || 'neutral'

const getTruthContradictionRiskVariant = (risk) =>
  TRUTH_CONTRADICTION_RISK_VARIANTS[normalizeRuntimeActionToken(risk)] || 'neutral'

const formatTruthQualityScore = (value, suffix = '') => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return '--'
  return `${Math.round(numeric)}${suffix}`
}

const formatTruthQualitySourceDiversity = (sourceDiversity = {}) => {
  const sourceCount = Number(sourceDiversity.sourceRecordCount || 0)
  const sourceTypeCount = Number(sourceDiversity.sourceTypeCount || 0)
  const sourceLabel = `${sourceCount} source${sourceCount === 1 ? '' : 's'}`
  const typeLabel = `${sourceTypeCount} type${sourceTypeCount === 1 ? '' : 's'}`
  return `${formatRuntimeTokenLabel(sourceDiversity.band || 'UNKNOWN')} / ${sourceLabel} / ${typeLabel}`
}

const formatTruthQualityConfidence = (confidence = {}) => {
  const evidenceCount = Number(confidence.acceptedEvidenceCount || 0)
  const truthCount = Number(confidence.acceptedTruthCount || 0)
  return `${formatRuntimeTokenLabel(confidence.band || 'UNKNOWN')} / ${evidenceCount} evidence / ${truthCount} truth`
}

const buildTruthQualityRows = (truthQuality = {}) => {
  const quality = truthQuality?.quality || {}
  const coverage = quality.coverage || {}
  const confidence = quality.confidence || {}
  const sourceDiversity = quality.sourceDiversity || {}
  const contradictionRisk = quality.contradictionRisk || {}
  const graph = truthQuality?.graph || {}

  return [
    {
      id: 'truth-certification-level',
      title: 'Level',
      meta: truthQuality?.certification?.label || formatRuntimeTokenLabel(truthQuality?.certification?.level || 'UNCERTIFIED'),
      badgeLabel: truthQuality?.certification?.levelNumber !== undefined
        ? `L${truthQuality.certification.levelNumber}`
        : '',
      badgeVariant: getTruthCertificationVariant(truthQuality?.certification?.level),
    },
    {
      id: 'truth-certification-coverage',
      title: 'Coverage',
      meta: `${formatTruthQualityScore(coverage.score, '%')} / ${formatRuntimeTokenLabel(coverage.band || 'UNKNOWN')}`,
      badgeLabel: coverage.source ? formatRuntimeTokenLabel(coverage.source) : '',
      badgeVariant: getTruthQualityBandVariant(coverage.band),
    },
    {
      id: 'truth-certification-confidence',
      title: 'Confidence',
      meta: formatTruthQualityConfidence(confidence),
      badgeLabel: formatTruthQualityScore(confidence.score),
      badgeVariant: getTruthQualityBandVariant(confidence.band),
    },
    {
      id: 'truth-certification-source-diversity',
      title: 'Source Diversity',
      meta: formatTruthQualitySourceDiversity(sourceDiversity),
      badgeLabel: sourceDiversity.sourceTypes?.length
        ? `${sourceDiversity.sourceTypes.length} source classes`
        : '',
      badgeVariant: getTruthQualityBandVariant(sourceDiversity.band),
    },
    {
      id: 'truth-certification-contradictions',
      title: 'Contradictions',
      meta: `${formatRuntimeTokenLabel(contradictionRisk.level || 'UNKNOWN')} / ${
        Number(contradictionRisk.unresolvedCount || 0)
      } unresolved`,
      badgeLabel: `${Number(contradictionRisk.count || 0)} total`,
      badgeVariant: getTruthContradictionRiskVariant(contradictionRisk.level),
    },
    {
      id: 'truth-certification-graph',
      title: 'DIG Graph',
      meta: [
        graph.graphVersion ? `v${graph.graphVersion}` : '',
        formatRuntimeIdentifier(graph.graphHash),
      ].filter(Boolean).join(' / ') || 'Unavailable',
    },
  ]
}

function TruthCertificationPanel({
  error = null,
  loading = false,
  truthQuality = null,
  panel = false,
  rowsAriaLabel = 'Truth Quality metrics',
}) {
  const quality = truthQuality?.quality || {}
  const coverage = quality.coverage || {}
  const certification = truthQuality?.certification || {}
  const knownGaps = Array.isArray(quality.knownGaps) ? quality.knownGaps : EMPTY_ARRAY
  const certificationLabel = certification.label || formatRuntimeTokenLabel(certification.level || 'UNCERTIFIED')
  const certificationVariant = getTruthCertificationVariant(certification.level)
  const coverageVariant = getTruthQualityBandVariant(coverage.band)
  const resolvedClassName = [
    panel ? 'runtime-workspace__section-panel runtime-workspace__section-panel--truth-certification' : '',
    'runtime-workspace__truth-certification',
  ].filter(Boolean).join(' ')

  return (
    <section
      className={resolvedClassName}
      aria-label="Truth Quality"
      tabIndex={panel ? 0 : undefined}
    >
      <div className="runtime-workspace__output-lab-panel-heading">
        <h3>{panel ? 'Truth Quality' : 'Quality'}</h3>
        {truthQuality ? (
          <Status variant={certificationVariant} size="sm" showIcon>
            {certificationLabel}
          </Status>
        ) : null}
      </div>

      {loading ? (
        <div className="runtime-workspace__output-lab-state" role="status">
          <Spinner size="sm" aria-label="Loading Truth Quality" />
        </div>
      ) : null}

      {error ? (
        <Status variant="error" size="sm" showIcon>
          {stripRequestReference(error.message)}
        </Status>
      ) : null}

      {!loading && !error && !truthQuality ? (
        <Status variant="neutral" size="sm" showIcon>
          Truth Quality unavailable
        </Status>
      ) : null}

      {truthQuality ? (
        <>
          <ProgressBar
            label="Coverage"
            value={Number(coverage.score || 0)}
            valueLabel={formatTruthQualityScore(coverage.score, '%')}
            valueTone
            variant={coverageVariant === 'error' ? 'danger' : coverageVariant}
            size="sm"
            ariaLabel="Truth Quality coverage"
          />
          <SectionDetailRows
            ariaLabel={rowsAriaLabel}
            rows={buildTruthQualityRows(truthQuality)}
          />
          {knownGaps.length > 0 ? (
            <ul className="runtime-workspace__output-lab-message-list" aria-label="Truth Quality known gaps">
              {knownGaps.slice(0, 4).map((gap) => (
                <li key={gap.code || gap.message}>
                  <MdOutlineWarningAmber aria-hidden="true" />
                  <span>{gap.message || formatRuntimeTokenLabel(gap.code || 'Known gap')}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Status variant="success" size="sm" showIcon>No known quality gaps</Status>
          )}
        </>
      ) : null}
    </section>
  )
}

const getOutputLabAssetId = (asset = {}) =>
  String(asset.outputAssetId || asset.id || asset._id || '').trim()

const getOutputLabReadinessLabel = (outputLab, { loading = false, error = null } = {}) => {
  if (loading) return 'Loading'
  if (error) return 'Unavailable'
  const readiness = outputLab?.readiness || {}
  if (readiness.canGenerate === true) {
    return readiness.state ? formatRuntimeTokenLabel(readiness.state) : 'Ready'
  }
  return readiness.state ? formatRuntimeTokenLabel(readiness.state) : 'Not Ready'
}

function OutputLabSection({
  error = null,
  exportingAssetKey = '',
  generating = false,
  loading = false,
  onExportAsset,
  onGenerateOutput,
  outputLab = null,
  selectedOutputTypeKey = '',
  setSelectedOutputTypeKey,
  truthQuality = null,
  truthQualityError = null,
  truthQualityLoading = false,
}) {
  const [activeOutputLabTab, setActiveOutputLabTab] = useState(0)
  const definitions = Array.isArray(outputLab?.definitions) ? outputLab.definitions : EMPTY_ARRAY
  const readiness = outputLab?.readiness || {}
  const blockers = Array.isArray(readiness.blockers) ? readiness.blockers : EMPTY_ARRAY
  const warnings = Array.isArray(readiness.warnings) ? readiness.warnings : EMPTY_ARRAY
  const assets = Array.isArray(outputLab?.assets) ? outputLab.assets : EMPTY_ARRAY
  const requests = Array.isArray(outputLab?.requests) ? outputLab.requests : EMPTY_ARRAY
  const activeOutputTypeKey = selectedOutputTypeKey || definitions[0]?.outputTypeKey || ''
  const activeDefinition = definitions.find((definition) => definition.outputTypeKey === activeOutputTypeKey)
    || definitions[0]
    || null
  const canGenerate = readiness.canGenerate === true
  const generateDisabledReason = !activeDefinition
    ? 'No output definitions are available.'
    : !canGenerate
      ? blockers[0]?.message || readiness.summary || 'Output Lab generation is blocked.'
      : ''
  const readyVariant = canGenerate
    ? getTokenStatusVariant(readiness.state || 'READY')
    : 'error'
  const requestSummary = requests.length > 0
    ? `${requests.length} request${requests.length === 1 ? '' : 's'}`
    : 'No requests'
  const assetSummary = assets.length > 0
    ? `${assets.length} asset${assets.length === 1 ? '' : 's'}`
    : 'No assets'
  const readinessPanel = (
    <section
      className="runtime-workspace__section-panel runtime-workspace__section-panel--output-lab-readiness"
      aria-label="Output Lab readiness"
      tabIndex={0}
    >
      <div className="runtime-workspace__output-lab-panel-heading">
        <h3>Readiness</h3>
        <Status variant={readyVariant} size="sm" showIcon>
          {formatRuntimeTokenLabel(readiness.state || 'UNKNOWN')}
        </Status>
      </div>
      <SectionDetailRows
        ariaLabel="Output Lab readiness details"
        rows={[
          {
            id: 'accepted-truth',
            title: 'Accepted Truth',
            meta: `${readiness.acceptedTruthCount ?? 0}/${readiness.requiredTruthCount ?? 0}`,
          },
          {
            id: 'canonical-output',
            title: 'Canonical Output',
            meta: readiness.outputEligibility?.outputEligible ? 'Eligible' : 'Not eligible',
          },
          {
            id: 'lock-snapshot',
            title: 'Lock Snapshot',
            meta: formatRuntimeIdentifier(readiness.outputEligibility?.lockSnapshotId),
          },
          {
            id: 'replay-anchor',
            title: 'Replay Anchor',
            meta: formatRuntimeIdentifier(readiness.outputEligibility?.replayAnchorId),
          },
          {
            id: 'graph',
            title: 'Graph',
            meta: readiness.graph?.available ? 'Available' : 'Unavailable',
          },
        ]}
      />
      {blockers.length > 0 ? (
        <ul className="runtime-workspace__output-lab-message-list" aria-label="Output Lab blockers">
          {blockers.map((blocker) => (
            <li key={blocker.code || blocker.message}>
              <MdErrorOutline aria-hidden="true" />
              <span>{blocker.message}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {warnings.length > 0 ? (
        <ul className="runtime-workspace__output-lab-message-list" aria-label="Output Lab warnings">
          {warnings.map((warning) => (
            <li key={warning.code || warning.message}>
              <MdOutlineWarningAmber aria-hidden="true" />
              <span>{warning.message}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
  const compositionPanel = (
    <section
      className="runtime-workspace__section-panel runtime-workspace__section-panel--output-lab-composition"
      aria-label="Output composition"
      tabIndex={0}
    >
      <div className="runtime-workspace__output-lab-panel-heading">
        <h3>Composition</h3>
        <Badge variant="neutral" size="sm" pill outline>{requestSummary}</Badge>
      </div>
      <Select
        id="runtime-output-lab-output-type"
        label="Output Type"
        value={activeOutputTypeKey}
        disabled={generating || definitions.length === 0}
        options={definitions.map((definition) => ({
          value: definition.outputTypeKey,
          label: definition.label,
        }))}
        onChange={(event) => setSelectedOutputTypeKey(event.target.value)}
      />
      {activeDefinition ? (
        <p className="runtime-workspace__section-note">{activeDefinition.description}</p>
      ) : null}
      <ButtonGroup
        align="end"
        stackOnMobile
        fullWidthOnMobile
        className="runtime-workspace__output-lab-actions"
        aria-label="Output Lab composition actions"
      >
        <Button
          type="button"
          variant="primary"
          size="sm"
          leftIcon={<MdBolt aria-hidden="true" />}
          disabled={generating || Boolean(generateDisabledReason)}
          aria-describedby={generateDisabledReason ? 'runtime-output-lab-generate-reason' : undefined}
          onClick={() => onGenerateOutput?.(activeOutputTypeKey)}
        >
          {generating ? 'Generating' : 'Generate'}
        </Button>
      </ButtonGroup>
      {generateDisabledReason ? (
        <p id="runtime-output-lab-generate-reason" className="runtime-workspace__action-disabled-reason">
          {generateDisabledReason}
        </p>
      ) : null}
    </section>
  )
  const outputsPanel = (
    <section
      className="runtime-workspace__section-panel runtime-workspace__section-panel--output-lab-assets"
      aria-label="Generated outputs"
      tabIndex={0}
    >
      <div className="runtime-workspace__output-lab-panel-heading">
        <h3>Generated Outputs</h3>
        <Badge variant={assets.length > 0 ? 'success' : 'neutral'} size="sm" pill outline>{assetSummary}</Badge>
      </div>
      {assets.length > 0 ? (
        <ul className="runtime-workspace__plain-list runtime-workspace__output-lab-asset-list" aria-label="Generated output assets">
          {assets.map((asset, assetIndex) => {
            const assetId = getOutputLabAssetId(asset)
            const assetStatus = formatRuntimeTokenLabel(asset.status || 'UNKNOWN')
            const exportable = asset.exportable !== false && !asset.stale
            const assetKey = assetId || `${asset.outputTypeKey || 'output'}-${assetIndex}`
            return (
              <li key={assetKey} className="runtime-workspace__output-lab-asset">
                <div>
                  <strong>{asset.outputTypeLabel || formatRuntimeTokenLabel(asset.outputTypeKey)}</strong>
                  <span>{assetStatus}</span>
                </div>
                <ButtonGroup className="runtime-workspace__output-lab-export-actions">
                  {['MARKDOWN', 'JSON'].map((format) => {
                    const exportKey = `${assetId}:${format}`
                    return (
                      <Button
                        key={format}
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={<MdDownload aria-hidden="true" />}
                        disabled={!assetId || !exportable || exportingAssetKey === exportKey}
                        onClick={() => onExportAsset?.({ asset, format })}
                      >
                        {format === 'MARKDOWN' ? 'Markdown' : 'JSON'}
                      </Button>
                    )
                  })}
                </ButtonGroup>
              </li>
            )
          })}
        </ul>
      ) : (
        <Status variant="neutral" size="sm" showIcon>No generated outputs</Status>
      )}
    </section>
  )
  const truthCertificationPanel = (
    <TruthCertificationPanel
      error={truthQualityError}
      loading={truthQualityLoading}
      panel
      truthQuality={truthQuality}
    />
  )

  return (
    <Card variant="default" className="runtime-workspace__section-card runtime-workspace__output-lab">
      <Card.Body className="runtime-workspace__section-body">
        <div className="runtime-workspace__section-heading">
          <div>
            <h2>{OUTPUT_LAB_LABEL}</h2>
            <p className="runtime-workspace__section-note">
              {readiness.summary || 'Governed output validation for the current runtime.'}
            </p>
          </div>
          <div className="runtime-workspace__section-badges">
            <Badge variant={canGenerate ? 'success' : 'danger'} size="sm" pill outline>
              {getOutputLabReadinessLabel(outputLab, { loading, error })}
            </Badge>
          </div>
        </div>

        {loading ? (
          <div className="runtime-workspace__output-lab-state" role="status">
            <Spinner size="md" aria-label="Loading Output Lab" />
          </div>
        ) : null}

        {error ? (
          <Status variant="error" size="sm" showIcon>
            {stripRequestReference(error.message)}
          </Status>
        ) : null}

        <div
          className="runtime-workspace__section-tabs-region"
          role="region"
          aria-label="Output Lab workspace"
        >
          <TabView
            activeTab={activeOutputLabTab}
            onTabChange={setActiveOutputLabTab}
            variant="default"
            size="sm"
            className="runtime-workspace__section-tabs runtime-workspace__output-lab-tabs"
            aria-label="Output Lab sections"
          >
            <TabView.Tab label="Readiness">
              <div className="runtime-workspace__section-tab-panel">
                <div className="runtime-workspace__section-panels runtime-workspace__section-panels--output-lab">
                  {readinessPanel}
                </div>
              </div>
            </TabView.Tab>
            <TabView.Tab label="Composition">
              <div className="runtime-workspace__section-tab-panel">
                <div className="runtime-workspace__section-panels runtime-workspace__section-panels--output-lab">
                  {compositionPanel}
                </div>
              </div>
            </TabView.Tab>
            <TabView.Tab label="Truth Quality">
              <div className="runtime-workspace__section-tab-panel">
                <div className="runtime-workspace__section-panels runtime-workspace__section-panels--output-lab">
                  {truthCertificationPanel}
                </div>
              </div>
            </TabView.Tab>
            <TabView.Tab label="Outputs">
              <div className="runtime-workspace__section-tab-panel">
                <div className="runtime-workspace__section-panels runtime-workspace__section-panels--output-lab">
                  {outputsPanel}
                </div>
              </div>
            </TabView.Tab>
          </TabView>
        </div>
      </Card.Body>
    </Card>
  )
}


function DiscoverySection({
  upload,
  originalRequestPending,
  activity = EMPTY_ARRAY,
  customerId = '',
  discovery = null,
  discoveryState = 'Evidence Not Ready',
  disabled = false,
  evidenceDetail = null,
  evidenceDetailError = null,
  evidenceDetailLoading = false,
  feedback = null,
  discoveryActions = {},
  inspectionMode = false,
  mutationDisabledReason = '',
  executingActionKey = '',
  onAcceptDiscovery,
  onEvidencePageChange,
  onResetDiscovery,
  onReviewEvidenceObject,
  onRefreshEvidence,
  onToggleSources,
  reviewingEvidenceObjectId = '',
  runtimeInstanceId = '',
  saving = false,
  showSources = false,
  tenantId = '',
}) {
  const scopedViews = getDiscoveryScopedViews(discovery)
  const scopedViewKeys = Object.keys(scopedViews)
  const inputValues = discovery?.inputValues && typeof discovery.inputValues === 'object'
    ? discovery.inputValues
    : {}
  const initialWebsiteSources = normalizeWebsiteSourceDrafts(inputValues)
  const persistedAcquisitionProfile = getDiscoveryAcquisitionProfile(discovery)
  const serverDraftInputs = {
    companyWebsite: initialWebsiteSources.find(Boolean) || inputValues.companyWebsite || '',
    websiteSources: initialWebsiteSources,
    companyName: inputValues.companyName || '',
    marketRegion: inputValues.marketRegion || '',
    targetOffer: inputValues.targetOffer || '',
    notes: inputValues.notes || '',
  }
  const [draftInputs, setDraftInputs] = useState(serverDraftInputs)
  const [draftDocumentSources, setDraftDocumentSources] = useState([])
  const [documentUploadError, setDocumentUploadError] = useState('')
  const [documentUploadPreparing, setDocumentUploadPreparing] = useState(false)
  const [acquisitionProfile, setAcquisitionProfile] = useState(persistedAcquisitionProfile)
  const serverDraftSignature = JSON.stringify(serverDraftInputs)
  const previousServerBrief = useRef({ signature: serverDraftSignature, profile: persistedAcquisitionProfile })
  useEffect(() => {
    const previous = previousServerBrief.current
    setDraftInputs(current => JSON.stringify(current) === previous.signature ? JSON.parse(serverDraftSignature) : current)
    setAcquisitionProfile(current => current === previous.profile ? persistedAcquisitionProfile : current)
    previousServerBrief.current = { signature: serverDraftSignature, profile: persistedAcquisitionProfile }
  }, [serverDraftSignature, persistedAcquisitionProfile])
  const [showResetWarning, setShowResetWarning] = useState(false)
  const [activeIntelligenceHubTab, setActiveIntelligenceHubTab] = useState(INTELLIGENCE_HUB_TAB_INDEXES.OVERVIEW)
  const graphProjectionEnabled = Boolean(runtimeInstanceId && customerId && tenantId)
    && activeIntelligenceHubTab === INTELLIGENCE_HUB_TAB_INDEXES.COVERAGE
  const {
    data: runtimeGraphManifestResponse,
    isLoading: isLoadingRuntimeGraphManifest,
    isFetching: isFetchingRuntimeGraphManifest,
    error: runtimeGraphManifestQueryError,
  } = useGetRuntimeStateGraphManifestQuery(
    { runtimeInstanceId, customerId, tenantId },
    { skip: !graphProjectionEnabled },
  )
  const runtimeGraphManifest = getRuntimeStateGraphManifestPayload(runtimeGraphManifestResponse)
  const runtimeGraphManifestCurrent = runtimeGraphManifest?.status === 'CURRENT'
  const runtimeGraphManifestLoading = graphProjectionEnabled
    && (isLoadingRuntimeGraphManifest || isFetchingRuntimeGraphManifest)
  const runtimeGraphManifestError = runtimeGraphManifestQueryError
    ? normalizeError(runtimeGraphManifestQueryError)
    : null
  const runtimeGraphManifestReady = runtimeGraphManifestCurrent
    && !runtimeGraphManifestLoading
    && !runtimeGraphManifestError
  const {
    data: runtimeGraphResponse,
    isLoading: isLoadingRuntimeGraph,
    isFetching: isFetchingRuntimeGraph,
    error: runtimeGraphQueryError,
  } = useGetRuntimeStateGraphProjectionQuery(
    { runtimeInstanceId, customerId, tenantId },
    { skip: !graphProjectionEnabled || !runtimeGraphManifestReady },
  )
  const runtimeGraph = getRuntimeStateGraphProjectionPayload(runtimeGraphResponse)
  const runtimeGraphError = runtimeGraphManifestError || (runtimeGraphQueryError ? normalizeError(runtimeGraphQueryError) : null)
  const runtimeGraphLoading = graphProjectionEnabled && (
    runtimeGraphManifestLoading
    || (runtimeGraphManifestReady && (isLoadingRuntimeGraph || isFetchingRuntimeGraph))
  )
  const runtimeGraphUnavailable = graphProjectionEnabled
    && !runtimeGraphManifestLoading
    && !runtimeGraphManifestReady
    && !runtimeGraphManifestError
  const showRuntimeGraphPanel = graphProjectionEnabled
    && Boolean(runtimeGraph || runtimeGraphError || runtimeGraphLoading || runtimeGraphUnavailable)
  const documentUploadPreparingRef = useRef(false)
  const discoveryDocumentInputRef = useRef(null)
  const inputSummaryKeys = Array.isArray(discovery?.inputSummary?.keys) ? discovery.inputSummary.keys : []
  const evidenceSummaryKeys = Array.isArray(discovery?.evidenceSummary?.keys) ? discovery.evidenceSummary.keys : []
  const inputsSummary = formatDiscoveryInputsSummary({
    count: discovery?.inputSummary?.count,
    inputValues: discovery?.inputs ?? inputValues,
    keys: inputSummaryKeys,
  })
  const evidenceSummary = formatDiscoveryEvidenceSummary({
    count: discovery?.evidenceSummary?.count,
    evidence: discovery?.evidence,
    evidenceReady: discovery?.evidenceReady === true,
    keys: evidenceSummaryKeys,
  })
  const sourceRegistry = getDiscoverySourceRegistry({ discovery, evidenceDetail })
  const sourceRegistryById = buildSourceRegistryLookup(sourceRegistry)
  const sourceRegistryGroups = buildSourceRegistryGroups(sourceRegistry)
  const evidenceObjects = getDiscoveryEvidenceObjects({ discovery, evidenceDetail })
  const evidenceObjectSourceGroups = buildEvidenceObjectSourceGroups({ evidenceObjects, sourceRegistryById })
  const isInspectionMode = Boolean(inspectionMode)
  const rawSourceRegistrySummary = hasSourceRegistrySummary(discovery?.sourceRegistrySummary)
    ? discovery.sourceRegistrySummary
    : hasSourceRegistrySummary(evidenceDetail?.sourceRegistrySummary)
      ? evidenceDetail.sourceRegistrySummary
      : {}
  const sourceRegistrySummary = {
    count: Number.isFinite(Number(rawSourceRegistrySummary.count))
      ? Number(rawSourceRegistrySummary.count)
      : sourceRegistry.length,
    sourceTypes: Array.isArray(rawSourceRegistrySummary.sourceTypes)
      ? rawSourceRegistrySummary.sourceTypes
      : Array.from(new Set(sourceRegistry.map((source) => source.sourceType).filter(Boolean))),
  }
  const rawEvidenceObjectSummary = hasEvidenceObjectSummary(discovery?.evidenceObjectSummary)
    ? discovery.evidenceObjectSummary
    : hasEvidenceObjectSummary(evidenceDetail?.evidenceObjectSummary)
      ? evidenceDetail.evidenceObjectSummary
      : hasEvidenceObjectSummary(evidenceDetail?.evidence?.reviewSummary)
        ? evidenceDetail.evidence.reviewSummary
        : {}
  const evidenceObjectSummary = {
    evidenceObjectCount: Number.isFinite(Number(rawEvidenceObjectSummary.evidenceObjectCount))
      ? Number(rawEvidenceObjectSummary.evidenceObjectCount)
      : evidenceObjects.length,
    acceptedEvidenceCount: Number.isFinite(Number(rawEvidenceObjectSummary.acceptedEvidenceCount))
      ? Number(rawEvidenceObjectSummary.acceptedEvidenceCount)
      : evidenceObjects.filter((evidenceObject) => evidenceObject.reviewStatus === 'ACCEPTED').length,
    pendingReviewCount: Number.isFinite(Number(rawEvidenceObjectSummary.pendingReviewCount))
      ? Number(rawEvidenceObjectSummary.pendingReviewCount)
      : evidenceObjects.filter((evidenceObject) => evidenceObject.reviewStatus === 'PENDING').length,
    rejectedEvidenceCount: Number.isFinite(Number(rawEvidenceObjectSummary.rejectedEvidenceCount))
      ? Number(rawEvidenceObjectSummary.rejectedEvidenceCount)
      : evidenceObjects.filter((evidenceObject) => evidenceObject.reviewStatus === 'REJECTED').length,
  }
  const evidenceObjectSummaryText = formatDiscoveryEvidenceObjectSummary(evidenceObjectSummary)
  const sourceRegistrySummaryText = formatSourceRegistrySummary(sourceRegistrySummary)
  const discoveryHealth = hasDiscoveryHealthSummary(discovery?.discoveryHealth)
    ? discovery.discoveryHealth
    : hasDiscoveryHealthSummary(evidenceDetail?.discoveryHealth)
      ? evidenceDetail.discoveryHealth
      : {}
  const healthCoveragePercent = Number.isFinite(Number(discoveryHealth.coveragePercent))
    ? Number(discoveryHealth.coveragePercent)
    : null
  const healthMissingAreas = Array.isArray(discoveryHealth.missingAreas)
    ? discoveryHealth.missingAreas.map(formatRuntimeTokenLabel).filter(Boolean)
    : []
  const discoveryReadiness = discoveryHealth.readiness
    && typeof discoveryHealth.readiness === 'object'
    && !Array.isArray(discoveryHealth.readiness)
    ? discoveryHealth.readiness
    : null
  const discoveryReadinessState = String(discoveryReadiness?.state || '').trim().toUpperCase()
  const discoveryReadinessLabel = discoveryReadinessState
    ? formatRuntimeTokenLabel(discoveryReadinessState)
    : 'Not projected'
  const discoveryReadinessSummary = discoveryReadiness
    ? formatDiscoveryReadinessSummary(discoveryReadiness)
    : 'Discovery readiness is not projected for this runtime yet.'
  const discoveryReadinessCoverage = Number.isFinite(Number(discoveryReadiness?.coveragePercent))
    ? `${Number(discoveryReadiness.coveragePercent)}% coverage`
    : healthCoveragePercent !== null
      ? `${healthCoveragePercent}% coverage`
      : 'Coverage pending'
  const discoveryReadinessContradictionCount = getSummaryCount(discoveryReadiness, 'contradictionCount')
  const signalCandidateRows = Array.isArray(discoveryHealth.signalCandidates)
    ? discoveryHealth.signalCandidates
        .map((signal) => ({
          id: signal?.signalId || `${signal?.domain || 'signal'}-${signal?.signalStrength || 'UNKNOWN'}`,
          domain: formatRuntimeTokenLabel(signal?.domain || ''),
          summary: formatDiscoverySignalSummary(signal),
          signalStrength: signal?.signalStrength || 'UNKNOWN',
        }))
        .filter((signal) => signal.domain && signal.domain !== '--')
        .slice(0, 5)
    : []
  const selectedProfileGuidance = getAcquisitionProfileGuidance(acquisitionProfile)
  const acquisitionEffectiveness = getDiscoveryAcquisitionEffectiveness({ discovery, evidenceDetail })
  const acquisitionEffectivenessMetrics = acquisitionEffectiveness.metrics
    && typeof acquisitionEffectiveness.metrics === 'object'
    && !Array.isArray(acquisitionEffectiveness.metrics)
    ? acquisitionEffectiveness.metrics
    : {}
  const acquisitionEffectivenessMissingInputs = Array.isArray(acquisitionEffectiveness.missingRecommendedInputs)
    ? acquisitionEffectiveness.missingRecommendedInputs.map(formatRuntimeTokenLabel).filter(Boolean)
    : []
  const acquisitionEffectivenessMissingDomains = Array.isArray(acquisitionEffectiveness.missingDomains)
    ? acquisitionEffectiveness.missingDomains.map(formatRuntimeTokenLabel).filter(Boolean)
    : []
  const acquisitionEffectivenessCoverage = Number.isFinite(Number(acquisitionEffectivenessMetrics.coveragePercent))
    ? Number(acquisitionEffectivenessMetrics.coveragePercent)
    : healthCoveragePercent
  const acquisitionEffectivenessQuality = String(acquisitionEffectiveness.qualityLabel || '').trim()
  const acquisitionEffectivenessReadiness = String(acquisitionEffectivenessMetrics.readinessState || '').trim().toUpperCase()
  const acquisitionEffectivenessProfileLabel = acquisitionEffectiveness.label || getDiscoveryAcquisitionLabel(
    acquisitionEffectiveness.profile || persistedAcquisitionProfile,
  )
  const intelligenceGraph = runtimeGraph && typeof runtimeGraph === 'object' && !Array.isArray(runtimeGraph)
    ? runtimeGraph
    : {}
  const graphAvailable = intelligenceGraph.available === true
  const graphBuild = intelligenceGraph.build && typeof intelligenceGraph.build === 'object'
    ? intelligenceGraph.build
    : {}
  const graphHealth = intelligenceGraph.health && typeof intelligenceGraph.health === 'object'
    ? intelligenceGraph.health
    : {}
  const graphCoverage = intelligenceGraph.coverage && typeof intelligenceGraph.coverage === 'object'
    ? intelligenceGraph.coverage
    : {}
  const graphDependencies = intelligenceGraph.dependencies && typeof intelligenceGraph.dependencies === 'object'
    ? intelligenceGraph.dependencies
    : {}
  const graphQuality = intelligenceGraph.quality && typeof intelligenceGraph.quality === 'object'
    ? intelligenceGraph.quality
    : {
        orphanEvidenceCount: Number(graphHealth.orphanEvidenceCount || 0),
        lowQualityEvidenceCount: Number(graphHealth.lowQualityEvidenceCount || 0),
        unclassifiedEvidenceCount: Number(graphHealth.unclassifiedEvidenceCount || 0),
      }
  const graphMissingAreas = Array.isArray(intelligenceGraph.missingAreas)
    ? intelligenceGraph.missingAreas.map(formatRuntimeTokenLabel).filter(Boolean)
    : Array.isArray(graphCoverage.missingDomains)
      ? graphCoverage.missingDomains.map(formatRuntimeTokenLabel).filter(Boolean)
      : []
  const sourceCount = sourceRegistrySummary.count || Number(discovery?.lineageSummary?.sourceCount || 0)
  const builderMode = String(discovery?.lineageSummary?.builderMode || '').trim()
  const discoveryResetSummary = getDiscoveryResetSummary({ activity, discovery })
  const discoveryResetAtLabel = discoveryResetSummary?.resetAt
    ? formatActivityTime(discoveryResetSummary.resetAt) || formatDateOnly(discoveryResetSummary.resetAt)
    : ''
  const discoveryResetClearedText = discoveryResetSummary
    && Number.isFinite(Number(discoveryResetSummary.clearedSectionTruthCount))
    ? `${formatResetCount(discoveryResetSummary.clearedSectionTruthCount, 'section truth', 'section truths')} cleared.`
    : ''
  const acquisition = discovery?.acquisition && typeof discovery.acquisition === 'object'
    ? discovery.acquisition
    : null
  const coverage = acquisition?.coverage && typeof acquisition.coverage === 'object'
    ? acquisition.coverage
    : null
  const coverageScore = Number.isFinite(Number(coverage?.score)) ? Number(coverage.score) : null
  const hasPersistedEvidenceProfile = discovery?.evidenceReady === true
    || Number(discovery?.evidenceSummary?.count || 0) > 0
    || Boolean(discovery?.acceptedAt)
  const acquisitionLabel = hasPersistedEvidenceProfile
    ? getDiscoveryAcquisitionLabel(persistedAcquisitionProfile)
    : getDiscoveryAcquisitionLabel(acquisitionProfile)
  const lineageSources = Array.isArray(evidenceDetail?.lineage?.sources)
    ? evidenceDetail.lineage.sources
    : []
  const isAccepted = discovery?.accepted === true
  const needsRefresh = discovery?.needsRefresh === true
  const hasEvidence = discovery?.evidenceReady === true || Boolean(evidenceSummary)
  const buildActionKey = hasEvidence
    ? DISCOVERY_ACTION_KEYS.REFRESH_EVIDENCE_PACK
    : DISCOVERY_ACTION_KEYS.BUILD_EVIDENCE_PACK
  const buildAction = discoveryActions[buildActionKey]
    || discoveryActions[DISCOVERY_ACTION_KEYS.SAVE_DISCOVERY_INPUTS]
    || null
  const acceptAction = discoveryActions[DISCOVERY_ACTION_KEYS.ACCEPT_EVIDENCE] || null
  const buildButtonLabel = hasEvidence ? 'Refresh Evidence Pack' : 'Build Evidence Pack'
  const contextReadiness = buildDiscoveryContextReadiness(draftInputs)
  const documentBuildDisabledReason = documentUploadPreparing
    ? 'Wait for selected documents to finish preparing before refreshing evidence.'
    : documentUploadError
  const buildDisabledReason = mutationDisabledReason
    || documentBuildDisabledReason
    || contextReadiness.reason
    || (buildAction && !buildAction.enabled
      ? buildAction.disabledReason || `${INTELLIGENCE_HUB_EVIDENCE_LABEL} action is currently unavailable.`
      : '')
  const buildReasonId = 'discovery-build-disabled-reason'
  const sourcesReasonId = 'discovery-sources-disabled-reason'
  const sourcesDisabledReason = hasEvidence ? '' : 'Build an evidence pack before viewing sources.'
  const canAcceptDiscovery = discovery?.inputComplete === true
    && discovery?.evidenceReady === true
    && !isAccepted
    && !needsRefresh
    && !isInspectionMode
    && !disabled
    && !mutationDisabledReason
    && (!acceptAction || acceptAction.enabled)
  const acceptDisabledReason = mutationDisabledReason
    || (acceptAction && !acceptAction.enabled
      ? acceptAction.disabledReason || 'Evidence acceptance is currently unavailable.'
      : '')
  const acceptReasonId = 'discovery-accept-disabled-reason'
  const buildExecutingActionKey = normalizeRuntimeActionToken(buildAction?.governedAction || buildAction?.actionKey)
  const acceptExecutingActionKey = normalizeRuntimeActionToken(acceptAction?.governedAction || acceptAction?.actionKey)
  const isBuildExecuting = Boolean(buildExecutingActionKey && executingActionKey === buildExecutingActionKey)
  const contextUploads = useWorkbenchDocuments(upload, 'context', null,
    !disabled && !isInspectionMode && !mutationDisabledReason && (!buildAction || buildAction.enabled === true))
  const isAcceptExecuting = Boolean(acceptExecutingActionKey && executingActionKey === acceptExecutingActionKey)
  const showDiscoveryDocumentUploadButton = draftDocumentSources.length > 0
    && !documentUploadError
    && !documentUploadPreparing
    && !isInspectionMode
    && !disabled
    && !buildDisabledReason
  const evidenceReviewInFlight = Boolean(reviewingEvidenceObjectId)
  const hasPersistedDiscoveryStateToReset = hasEvidence
    || isAccepted
    || sourceCount > 0
    || inputSummaryKeys.length > 0
  const hasLocalDiscoveryDraftToClear = draftDocumentSources.length > 0
    || Object.values(draftInputs).some((value) => {
      if (Array.isArray(value)) return value.some((item) => String(item || '').trim())
      return String(value || '').trim()
    })
  const hasDiscoveryStateToReset = hasPersistedDiscoveryStateToReset || hasLocalDiscoveryDraftToClear
  const canResetDiscovery = hasDiscoveryStateToReset
    && !isInspectionMode
    && !disabled
    && !mutationDisabledReason
    && !saving
    && !documentUploadPreparing
    && !evidenceReviewInFlight
  const resetDisabledReason = mutationDisabledReason
    || (hasDiscoveryStateToReset ? '' : `There is no ${INTELLIGENCE_HUB_EVIDENCE_LABEL} or input to clear.`)
  const resetReasonId = 'discovery-reset-disabled-reason'

  const handleInputChange = (field) => (event) => {
    setDraftInputs((current) => ({
      ...current,
      [field]: event.target.value,
    }))
  }

  const handleWebsiteSourceChange = (index) => (event) => {
    const value = event.target.value
    setDraftInputs((current) => {
      const currentWebsiteSources = Array.isArray(current.websiteSources) && current.websiteSources.length > 0
        ? current.websiteSources
        : ['']
      const websiteSources = currentWebsiteSources.map((source, sourceIndex) =>
        sourceIndex === index ? value : source)
      const firstWebsiteSource = websiteSources.map((source) => String(source || '').trim()).find(Boolean) || ''
      return {
        ...current,
        companyWebsite: firstWebsiteSource,
        websiteSources,
      }
    })
  }

  const handleAddWebsiteSource = () => {
    setDraftInputs((current) => {
      const currentWebsiteSources = Array.isArray(current.websiteSources) && current.websiteSources.length > 0
        ? current.websiteSources
        : ['']
      if (currentWebsiteSources.length >= DISCOVERY_WEBSITE_SOURCE_MAX_COUNT) return current
      return {
        ...current,
        websiteSources: [...currentWebsiteSources, ''],
      }
    })
  }

  const handleRemoveWebsiteSource = (index) => () => {
    setDraftInputs((current) => {
      const currentWebsiteSources = Array.isArray(current.websiteSources) && current.websiteSources.length > 0
        ? current.websiteSources
        : ['']
      const websiteSources = currentWebsiteSources.filter((_source, sourceIndex) => sourceIndex !== index)
      const nextWebsiteSources = websiteSources.length > 0 ? websiteSources : ['']
      const firstWebsiteSource = nextWebsiteSources.map((source) => String(source || '').trim()).find(Boolean) || ''
      return {
        ...current,
        companyWebsite: firstWebsiteSource,
        websiteSources: nextWebsiteSources,
      }
    })
  }

  const handleAcquisitionProfileChange = (event) => {
    setAcquisitionProfile(event.target.value)
  }

  const handleDocumentUploadChange = async (event) => {
    const files = Array.from(event.target.files || [])
    if (documentUploadPreparingRef.current) return
    documentUploadPreparingRef.current = true
    setDocumentUploadPreparing(true)
    setDocumentUploadError('')

    try {
      if (files.length === 0) {
        setDraftDocumentSources([])
        return
      }

      const documentSources = await contextUploads.prepare(files)
      setDraftDocumentSources(documentSources)
    } catch (err) {
      setDraftDocumentSources([])
      setDocumentUploadError(err?.message || 'One or more documents could not be prepared for extraction.')
    } finally {
      documentUploadPreparingRef.current = false
      setDocumentUploadPreparing(false)
    }
  }

  const handleClearDiscoveryDocuments = () => {
    setDraftDocumentSources([])
    setDocumentUploadError('')
    if (discoveryDocumentInputRef.current) {
      discoveryDocumentInputRef.current.value = ''
    }
  }

  const handleRefreshEvidence = async (event) => {
    event.preventDefault()
    if (isInspectionMode) return false
    if (documentUploadPreparingRef.current || documentUploadPreparing) {
      setDocumentUploadError('Wait for selected documents to finish preparing before refreshing evidence.')
      return false
    }
    if (documentUploadError) return false
    if (!contextReadiness.complete) return false

    if (originalRequestPending) return false
    const submit = (documentSources, transfer) => onRefreshEvidence?.({ acquisitionProfile, documentSources, transfer, inputs: buildDiscoveryInputsPayload(draftInputs) })
    let refreshed
    if (draftDocumentSources.length) {
      documentUploadPreparingRef.current = true
      setDocumentUploadPreparing(true)
      try { refreshed = await contextUploads.submit(draftDocumentSources, submit) }
      catch (error) { setDocumentUploadError(error.message) }
      finally { documentUploadPreparingRef.current = false; setDocumentUploadPreparing(false) }
    } else refreshed = await submit(undefined)
    if (refreshed) {
      setDraftDocumentSources([])
      setDocumentUploadError('')
      if (discoveryDocumentInputRef.current) {
        discoveryDocumentInputRef.current.value = ''
      }
    }
  }

  const handleAcceptDiscovery = async () => {
    if (isInspectionMode) return
    await onAcceptDiscovery?.()
  }

  const clearLocalDiscoveryDraft = () => {
    setDraftInputs(buildEmptyDiscoveryDraftInputs())
    setDraftDocumentSources([])
    setDocumentUploadError('')
    setAcquisitionProfile(DISCOVERY_ACQUISITION_PROFILES.STANDARD)
    setShowResetWarning(false)
  }

  const handleClearDiscoveryClick = () => {
    if (isInspectionMode) return
    if (hasPersistedDiscoveryStateToReset) {
      setShowResetWarning(true)
      return
    }

    clearLocalDiscoveryDraft()
  }

  const handleResetDiscovery = async () => {
    if (isInspectionMode) return
    const reset = await onResetDiscovery?.()
    if (reset) {
      clearLocalDiscoveryDraft()
    }
  }

  const handleReviewEvidenceObject = (evidenceObject, reviewStatus) => async () => {
    if (isInspectionMode) return
    await onReviewEvidenceObject?.({
      evidenceObjectId: evidenceObject.evidenceObjectId,
      reviewStatus,
    })
  }

  const handleToggleSourcesClick = () => {
    setActiveIntelligenceHubTab(INTELLIGENCE_HUB_TAB_INDEXES.SOURCES)
    onToggleSources?.()
  }

  const recentSourceEntries = sourceRegistryGroups
    .flatMap((group) => group.entries.map((source) => ({
      groupKey: group.key,
      groupLabel: group.label,
      source,
    })))
    .slice(0, 3)
  const coverageAreaRows = Array.isArray(discoveryHealth.coverageAreas)
    ? discoveryHealth.coverageAreas
        .map((area) => {
          const evidenceCount = Number.isFinite(Number(area?.evidenceCount)) ? Number(area.evidenceCount) : 0
          const acceptedEvidenceCount = Number.isFinite(Number(area?.acceptedEvidenceCount))
            ? Number(area.acceptedEvidenceCount)
            : 0
          return {
            areaLabel: formatRuntimeTokenLabel(area?.area || ''),
            evidenceCount,
            acceptedEvidenceCount,
            progressValue: getCoverageAreaProgressValue({ acceptedEvidenceCount, evidenceCount }),
            progressText: getCoverageAreaProgressText({ acceptedEvidenceCount, evidenceCount }),
            state: area?.state,
            stateMeta: getCoverageAreaStateMeta(area?.state),
          }
        })
        .filter((area) => area.areaLabel && area.areaLabel !== '--')
    : []
  const hasAcceptedCoverage = coverageAreaRows.some((area) => area.acceptedEvidenceCount > 0)
  const graphCoverageDomainRows = Array.isArray(graphCoverage.domains)
    ? graphCoverage.domains
        .map((domain) => {
          const connectedEvidenceCount = Number.isFinite(Number(domain?.connectedEvidenceCount))
            ? Number(domain.connectedEvidenceCount)
            : 0
          const acceptedEvidenceCount = Number.isFinite(Number(domain?.acceptedEvidenceCount))
            ? Number(domain.acceptedEvidenceCount)
            : 0
          const pendingEvidenceCount = Number.isFinite(Number(domain?.pendingEvidenceCount))
            ? Number(domain.pendingEvidenceCount)
            : 0
          const lowQualityEvidenceCount = Number.isFinite(Number(domain?.lowQualityEvidenceCount))
            ? Number(domain.lowQualityEvidenceCount)
            : 0
          const rejectedEvidenceCount = Number.isFinite(Number(domain?.rejectedEvidenceCount))
            ? Number(domain.rejectedEvidenceCount)
            : 0
          const evidenceCount = acceptedEvidenceCount + pendingEvidenceCount + lowQualityEvidenceCount + rejectedEvidenceCount
          const progressValue = evidenceCount > 0
            ? Math.max(0, Math.min(100, Math.round((connectedEvidenceCount / evidenceCount) * 100)))
            : 0
          return {
            areaLabel: formatRuntimeTokenLabel(domain?.domain || ''),
            connectedEvidenceCount,
            evidenceCount,
            progressValue,
            progressText: evidenceCount > 0
              ? `${connectedEvidenceCount} connected of ${evidenceCount} evidence object${evidenceCount === 1 ? '' : 's'}`
              : 'No connected evidence objects',
            state: domain?.state,
            stateMeta: getCoverageAreaStateMeta(domain?.state),
          }
        })
        .filter((domain) => domain.areaLabel && domain.areaLabel !== '--')
    : []
  const intelligenceLastUpdatedAt = discoveryHealth.lastAcquisitionDate || discovery?.acceptedAt || discovery?.updatedAt || ''
  const intelligenceLastUpdatedParts = formatDateTimeParts(intelligenceLastUpdatedAt)
  const intelligenceLastUpdatedLabel = intelligenceLastUpdatedAt
    ? formatActivityTime(intelligenceLastUpdatedAt) || formatDateOnly(intelligenceLastUpdatedAt)
    : ''
  const coverageMetricValue = healthCoveragePercent !== null
    ? `${healthCoveragePercent}%`
    : coverageScore !== null
      ? `${coverageScore}%`
      : 'Not projected'
  const coverageMetricSummary = healthCoveragePercent !== null
    ? 'Overall coverage.'
    : 'Coverage pending.'
  const sourceLineageValue = sourceCount > 0 ? String(sourceCount) : '0'
  const sourceMetricSummary = sourceCount > 0
    ? `${sourceCount} source${sourceCount === 1 ? '' : 's'} recorded.`
    : 'No sources yet.'
  const evidenceMetricSummary = evidenceObjectSummary.evidenceObjectCount > 0
    ? `${evidenceObjectSummary.evidenceObjectCount} total extracted.`
    : 'No evidence yet.'
  const acceptedEvidenceMetricSummary = evidenceObjectSummary.acceptedEvidenceCount > 0
    ? `${evidenceObjectSummary.acceptedEvidenceCount} accepted by user.`
    : 'Awaiting review.'
  const sourceLineageMetricSummary = sourceCount > 0
    ? `${sourceCount} source path${sourceCount === 1 ? '' : 's'}.`
    : 'No source paths yet.'
  const evidenceAcceptanceSummaryRows = [
    {
      id: 'accepted-evidence',
      icon: MdFactCheck,
      label: 'Evidence',
      value: evidenceObjectSummary.acceptedEvidenceCount,
      detail: 'Accepted objects',
    },
    {
      id: 'source-lineage',
      icon: MdSource,
      label: 'Sources',
      value: sourceCount,
      detail: 'Contributing',
    },
    ...(scopedViewKeys.length > 0
      ? [{
        id: 'scoped-views',
        icon: MdAccountTree,
        label: 'Section views',
        value: scopedViewKeys.length,
        detail: 'Projected',
      }]
      : []),
    ...(intelligenceLastUpdatedLabel
      ? [{
        id: 'last-updated',
        icon: MdOutlineHistory,
        label: 'Updated',
        value: intelligenceLastUpdatedParts?.dateLabel || intelligenceLastUpdatedLabel,
        detail: intelligenceLastUpdatedParts?.timeLabel || 'Latest intelligence refresh',
      }]
      : []),
  ]
  const evidencePackRows = [
    {
      id: 'evidence-acquisition',
      icon: MdDonutLarge,
      title: acquisitionLabel,
      meta: coverageScore !== null ? `Coverage ${coverageScore}%` : 'Coverage is not projected yet.',
      badgeLabel: coverageScore !== null ? `${coverageScore}%` : '',
      badgeVariant: coverageScore !== null ? 'info' : 'neutral',
    },
    {
      id: 'evidence-objects',
      icon: MdInventory2,
      title: hasEvidence
        ? `${evidenceObjectSummary.evidenceObjectCount} evidence object${evidenceObjectSummary.evidenceObjectCount === 1 ? '' : 's'}`
        : `No ${INTELLIGENCE_HUB_LABEL} evidence objects`,
      meta: hasEvidence
        ? evidenceObjectSummaryText || evidenceSummary || `${INTELLIGENCE_HUB_EVIDENCE_LABEL} is ready for governed downstream use.`
        : `No ${INTELLIGENCE_HUB_LABEL} evidence pack is projected for this runtime yet.`,
      badgeLabel: hasEvidence ? `${evidenceObjectSummary.acceptedEvidenceCount} accepted` : 'Pending',
      badgeVariant: hasEvidence ? 'success' : 'warning',
    },
    {
      id: 'evidence-source-lineage',
      icon: MdSource,
      title: sourceCount > 0
        ? `${sourceCount} source${sourceCount === 1 ? '' : 's'} recorded`
        : 'No source lineage',
      meta: sourceCount > 0
        ? builderMode
          ? `Recorded via ${formatRuntimeTokenLabel(builderMode)}.`
          : 'Source lineage is recorded for this runtime.'
        : 'No source lineage is recorded for this runtime yet.',
      badgeLabel: builderMode ? formatRuntimeTokenLabel(builderMode) : '',
      badgeVariant: sourceCount > 0 ? 'info' : 'neutral',
    },
  ]
  const evidenceReviewRows = [
    {
      id: 'evidence-review-summary',
      icon: MdFactCheck,
      title: evidenceObjectSummaryText || 'No reviewable evidence objects',
      meta: evidenceObjectSummaryText
        ? 'Review state is projected from governed evidence objects.'
        : 'No reviewable evidence objects are projected for this runtime yet.',
      badgeLabel: evidenceObjectSummary.pendingReviewCount > 0
        ? `${evidenceObjectSummary.pendingReviewCount} pending`
        : evidenceObjectSummary.acceptedEvidenceCount > 0
          ? `${evidenceObjectSummary.acceptedEvidenceCount} accepted`
          : '',
      badgeVariant: evidenceObjectSummary.pendingReviewCount > 0 ? 'warning' : 'success',
    },
  ]
  const coverageHealthRows = [
    {
      id: 'coverage-health-score',
      icon: MdDonutLarge,
      title: healthCoveragePercent !== null
        ? `Coverage ${healthCoveragePercent}%`
        : `${INTELLIGENCE_HUB_LABEL} health is not projected`,
      meta: healthCoveragePercent !== null
        ? `${formatRuntimeTokenLabel(discoveryHealth.confidence || 'UNKNOWN')} confidence.`
        : `${INTELLIGENCE_HUB_LABEL} health is not projected for this runtime yet.`,
      badgeLabel: healthCoveragePercent !== null ? `${healthCoveragePercent}%` : '',
      badgeVariant: healthCoveragePercent !== null ? 'info' : 'neutral',
    },
    {
      id: 'coverage-health-missing',
      icon: healthMissingAreas.length > 0 ? MdOutlineWarningAmber : MdCheckCircle,
      iconVariant: healthMissingAreas.length > 0 ? 'warning' : 'success',
      title: healthMissingAreas.length > 0 ? 'Missing areas' : 'No missing areas',
      meta: healthMissingAreas.length > 0
        ? healthMissingAreas.join(', ')
        : 'No missing areas are currently projected.',
      badgeLabel: healthMissingAreas.length > 0 ? `${healthMissingAreas.length} missing` : 'Clear',
      badgeVariant: healthMissingAreas.length > 0 ? 'warning' : 'success',
    },
  ]
  const acquisitionQualityRows = [
    {
      id: 'acquisition-quality-profile',
      icon: MdBolt,
      title: `${acquisitionEffectivenessProfileLabel} effectiveness`,
      meta: acquisitionEffectivenessQuality
        ? `${acquisitionEffectivenessQuality} acquisition quality.`
        : 'Acquisition quality is measured after evidence is built.',
      badgeLabel: acquisitionEffectivenessQuality || 'Pending',
      badgeVariant: acquisitionEffectivenessQuality === 'Strong' || acquisitionEffectivenessQuality === 'Good'
        ? 'success'
        : acquisitionEffectivenessQuality === 'Developing'
          ? 'info'
          : acquisitionEffectivenessQuality === 'Limited'
            ? 'warning'
            : 'neutral',
    },
    {
      id: 'acquisition-quality-metrics',
      icon: MdFactCheck,
      title: acquisitionEffectivenessCoverage !== null && acquisitionEffectivenessCoverage !== undefined
        ? `Coverage ${acquisitionEffectivenessCoverage}%`
        : 'Coverage not projected',
      meta: `${getSummaryCount(acquisitionEffectivenessMetrics, 'sourceCount')} sources / ${
        getSummaryCount(acquisitionEffectivenessMetrics, 'evidenceObjectCount')
      } evidence objects / ${formatRuntimeTokenLabel(acquisitionEffectivenessMetrics.confidence || 'UNKNOWN')} confidence.`,
      badgeLabel: acquisitionEffectivenessReadiness
        ? formatRuntimeTokenLabel(acquisitionEffectivenessReadiness)
        : '',
      badgeVariant: getTokenStatusVariant(acquisitionEffectivenessReadiness),
    },
    {
      id: 'acquisition-quality-missing-inputs',
      icon: acquisitionEffectivenessMissingInputs.length > 0 ? MdOutlineWarningAmber : MdCheckCircle,
      iconVariant: acquisitionEffectivenessMissingInputs.length > 0 ? 'warning' : 'success',
      title: acquisitionEffectivenessMissingInputs.length > 0
        ? 'Recommended next input'
        : 'Recommended inputs covered',
      meta: acquisitionEffectivenessMissingInputs.length > 0
        ? formatInputRecommendationList(acquisitionEffectivenessMissingInputs, 5)
        : 'No recommended input gap is projected for this evidence pack.',
      badgeLabel: acquisitionEffectivenessMissingInputs.length > 0
        ? `${acquisitionEffectivenessMissingInputs.length} missing`
        : 'Clear',
      badgeVariant: acquisitionEffectivenessMissingInputs.length > 0 ? 'warning' : 'success',
    },
    ...(acquisitionEffectivenessMissingDomains.length > 0
      ? [{
        id: 'acquisition-quality-missing-domains',
        icon: MdOutlineWarningAmber,
        iconVariant: 'warning',
        title: 'Missing domains',
        meta: formatInputRecommendationList(acquisitionEffectivenessMissingDomains, 5),
        badgeLabel: `${acquisitionEffectivenessMissingDomains.length} missing`,
        badgeVariant: 'warning',
      }]
      : []),
  ]
  const graphHealthRows = [
    {
      id: 'graph-health-state',
      icon: graphAvailable && graphHealth.state === 'HEALTHY' ? MdCheckCircle : MdOutlineWarningAmber,
      iconVariant: graphAvailable && graphHealth.state === 'HEALTHY' ? 'success' : 'warning',
      title: graphAvailable ? `Graph ${formatRuntimeTokenLabel(graphHealth.state || 'UNKNOWN')}` : 'Graph not built yet',
      meta: graphAvailable
        ? `${Number(graphBuild.nodeCount || 0)} nodes / ${Number(graphBuild.edgeCount || 0)} relationships.`
        : 'The Intelligence Graph has not been projected for this runtime yet.',
      badgeLabel: graphAvailable ? formatRuntimeTokenLabel(graphBuild.status || 'UNKNOWN') : 'Unavailable',
      badgeVariant: graphAvailable ? (graphHealth.state === 'HEALTHY' ? 'success' : 'warning') : 'neutral',
    },
    {
      id: 'graph-health-quality',
      icon: MdFactCheck,
      title: 'Evidence Quality',
      meta: graphAvailable
        ? `${Number(graphQuality.orphanEvidenceCount || 0)} orphan, ${
          Number(graphQuality.lowQualityEvidenceCount || 0)
        } low quality, ${Number(graphQuality.unclassifiedEvidenceCount || 0)} unclassified.`
        : 'Evidence quality states will appear after the graph is rebuilt.',
      badgeLabel: graphAvailable ? `${Number(graphHealth.acceptedEvidenceCount || 0)} accepted` : '',
      badgeVariant: graphAvailable ? 'info' : 'neutral',
    },
    {
      id: 'graph-health-coverage',
      icon: MdDonutLarge,
      title: graphAvailable ? `Domain coverage ${Number(graphCoverage.coveragePercent || 0)}%` : 'Domain coverage unavailable',
      meta: graphAvailable
        ? `${Number(graphCoverage.coveredDomainCount || 0)} of ${Number(graphCoverage.totalDomainCount || 0)} domains connected.`
        : 'Evidence Domain Coverage is not projected yet.',
      badgeLabel: graphAvailable ? `${Number(graphCoverage.coveragePercent || 0)}%` : '',
      badgeVariant: graphAvailable ? 'info' : 'neutral',
    },
  ]
  const graphDependencyRows = [
    {
      id: 'graph-section-dependencies',
      icon: MdAccountTree,
      title: graphAvailable
        ? `${Number(graphDependencies.sectionDependencyCount || 0)} section dependenc${
          Number(graphDependencies.sectionDependencyCount || 0) === 1 ? 'y' : 'ies'
        }`
        : 'Dependencies unavailable',
      meta: graphAvailable
        ? Number(graphDependencies.missingDependencyTruthCount || 0) > 0
          ? `${Number(graphDependencies.missingDependencyTruthCount || 0)} dependencies are missing accepted truth.`
          : 'No missing dependency truth is projected.'
        : 'Section dependency relationships will appear after the graph is rebuilt.',
      badgeLabel: graphAvailable && Number(graphDependencies.missingDependencyTruthCount || 0) > 0
        ? `${Number(graphDependencies.missingDependencyTruthCount || 0)} missing`
        : graphAvailable
          ? 'Clear'
          : '',
      badgeVariant: graphAvailable
        ? Number(graphDependencies.missingDependencyTruthCount || 0) > 0 ? 'warning' : 'success'
        : 'neutral',
    },
  ]
  const graphMissingAreaRows = [
    {
      id: 'graph-missing-areas',
      icon: graphMissingAreas.length > 0 ? MdOutlineWarningAmber : MdCheckCircle,
      iconVariant: graphMissingAreas.length > 0 ? 'warning' : 'success',
      title: graphAvailable
        ? graphMissingAreas.length > 0
          ? 'Missing domains'
          : 'No missing domains'
        : 'Missing domains unavailable',
      meta: graphAvailable
        ? graphMissingAreas.length > 0
          ? graphMissingAreas.join(', ')
          : 'All graph coverage domains are currently connected.'
        : 'Missing domain analysis will appear after the graph is rebuilt.',
      badgeLabel: graphAvailable
        ? graphMissingAreas.length > 0
          ? `${graphMissingAreas.length} missing`
          : 'Clear'
        : '',
      badgeVariant: graphMissingAreas.length > 0 ? 'warning' : 'success',
    },
  ]
  const scopedEvidenceRows = [
    {
      id: 'scoped-evidence-views',
      icon: MdAccountTree,
      title: scopedViewKeys.length > 0
        ? `${scopedViewKeys.length} section-scoped evidence view${scopedViewKeys.length === 1 ? '' : 's'}`
        : 'No scoped evidence views',
      meta: scopedViewKeys.length > 0
        ? 'Projected for guided sections.'
        : 'Section-scoped evidence will appear here when the backend projects it.',
      badgeLabel: scopedViewKeys.length > 0 ? `${scopedViewKeys.length} projected` : '',
      badgeVariant: scopedViewKeys.length > 0 ? 'info' : 'neutral',
    },
  ]
  const acceptanceRows = [
    {
      id: 'intelligence-acceptance',
      icon: isAccepted ? MdCheckCircle : MdOutlineWarningAmber,
      iconVariant: isAccepted ? 'success' : 'warning',
      title: isAccepted ? `${INTELLIGENCE_HUB_LABEL} accepted` : `${INTELLIGENCE_HUB_LABEL} not accepted`,
      meta: isAccepted
        ? discovery?.acceptedAt
          ? `Accepted on ${formatDateOnly(discovery.acceptedAt)}.`
          : 'Accepted for governed downstream generation.'
        : `${INTELLIGENCE_HUB_LABEL} has not been accepted for governed downstream generation.`,
      badgeLabel: isAccepted ? 'Accepted' : 'Pending',
      badgeVariant: isAccepted ? 'success' : 'warning',
    },
  ]
  const resetHistoryRows = discoveryResetSummary
    ? [
        {
          id: 'reset-history-last-reset',
          icon: MdOutlineHistory,
          title: `Last reset${discoveryResetAtLabel ? ` ${discoveryResetAtLabel}` : ''}`,
          meta: discoveryResetSummary.resetBy ? `Reset by ${discoveryResetSummary.resetBy}.` : 'Reset actor was not projected.',
          badgeLabel: 'Audit',
          badgeVariant: 'info',
        },
        {
          id: 'reset-history-previous-evidence',
          icon: MdInventory2,
          title: 'Previous evidence state',
          meta: formatDiscoveryResetPreviousEvidence(discoveryResetSummary.previousEvidenceSummary),
        },
        ...(discoveryResetClearedText
          ? [{
            id: 'reset-history-cleared-state',
            icon: MdDelete,
            iconVariant: 'warning',
            title: 'Cleared state',
            meta: discoveryResetClearedText,
            badgeLabel: 'Reset',
            badgeVariant: 'warning',
          }]
          : []),
      ]
    : EMPTY_ARRAY

  return (
    <Card variant="default" className="runtime-workspace__section-card">
      <Card.Body className="runtime-workspace__section-body">
        <form className="runtime-workspace__section-form" onSubmit={handleRefreshEvidence}>
          <div className="runtime-workspace__section-heading">
            <div>
              <h2>{INTELLIGENCE_HUB_LABEL}</h2>
              <p>Section 0 evidence layer for downstream guided execution.</p>
            </div>
            <div className="runtime-workspace__section-badges">
              <Badge variant="info" size="sm" pill outline>Section 0</Badge>
              {isInspectionMode ? (
                <Badge variant="success" size="sm" pill outline>Locked Inspection Mode</Badge>
              ) : null}
              <Badge variant="neutral" size="sm" pill outline>{discoveryState}</Badge>
            </div>
          </div>
          {isInspectionMode ? (
            <Status variant="success" size="sm" showIcon>
              Locked runtime truth is frozen for inspection. Create a revision before changing discovery evidence or section truth.
            </Status>
          ) : null}
          <TabView
            activeTab={activeIntelligenceHubTab}
            onTabChange={setActiveIntelligenceHubTab}
            variant="default"
            size="sm"
            className="runtime-workspace__intelligence-tabs"
            aria-label={`${INTELLIGENCE_HUB_LABEL} sections`}
          >
            <TabView.Tab label="Overview">
              <div className="runtime-workspace__intelligence-tab-panel">
                <div className="runtime-workspace__intelligence-overview-grid">
                  <section
                    className="runtime-workspace__section-panel runtime-workspace__intelligence-metric"
                    aria-label="Acquisition sources"
                  >
                    <div className="runtime-workspace__intelligence-metric-copy">
                      <h3>{renderStackedMetricHeading('Acquisition Sources')}</h3>
                      <p className="runtime-workspace__intelligence-metric-value">{sourceCount}</p>
                      <p className="runtime-workspace__section-note">{sourceMetricSummary}</p>
                    </div>
                    <span className="runtime-workspace__intelligence-metric-icon" aria-hidden="true">
                      <MdSource />
                    </span>
                  </section>
                  <section
                    className="runtime-workspace__section-panel runtime-workspace__intelligence-metric"
                    aria-label="Evidence objects"
                  >
                    <div className="runtime-workspace__intelligence-metric-copy">
                      <h3>{renderStackedMetricHeading('Evidence Objects')}</h3>
                      <p className="runtime-workspace__intelligence-metric-value">
                        {evidenceObjectSummary.evidenceObjectCount}
                      </p>
                      <p className="runtime-workspace__section-note">{evidenceMetricSummary}</p>
                    </div>
                    <span className="runtime-workspace__intelligence-metric-icon" aria-hidden="true">
                      <MdInventory2 />
                    </span>
                  </section>
                  <section
                    className="runtime-workspace__section-panel runtime-workspace__intelligence-metric"
                    aria-label="Accepted evidence"
                  >
                    <div className="runtime-workspace__intelligence-metric-copy">
                      <h3>{renderStackedMetricHeading('Accepted Evidence')}</h3>
                      <p className="runtime-workspace__intelligence-metric-value">
                        {evidenceObjectSummary.acceptedEvidenceCount}
                      </p>
                      <p className="runtime-workspace__section-note">{acceptedEvidenceMetricSummary}</p>
                    </div>
                    <span className="runtime-workspace__intelligence-metric-icon" aria-hidden="true">
                      <MdFactCheck />
                    </span>
                  </section>
                  <section
                    className="runtime-workspace__section-panel runtime-workspace__intelligence-metric"
                    aria-label="Coverage score"
                  >
                    <div className="runtime-workspace__intelligence-metric-copy">
                      <h3>{renderStackedMetricHeading('Coverage Score')}</h3>
                      <p className="runtime-workspace__intelligence-metric-value">{coverageMetricValue}</p>
                      <p className="runtime-workspace__section-note">{coverageMetricSummary}</p>
                    </div>
                    <span className="runtime-workspace__intelligence-metric-icon" aria-hidden="true">
                      <MdDonutLarge />
                    </span>
                  </section>
                  <section
                    className="runtime-workspace__section-panel runtime-workspace__intelligence-metric"
                    aria-label="Source lineage"
                  >
                    <div className="runtime-workspace__intelligence-metric-copy">
                      <h3>{renderStackedMetricHeading('Lineage Paths')}</h3>
                      <p className="runtime-workspace__intelligence-metric-value">{sourceLineageValue}</p>
                      <p className="runtime-workspace__section-note">{sourceLineageMetricSummary}</p>
                    </div>
                    <span className="runtime-workspace__intelligence-metric-icon" aria-hidden="true">
                      <MdAccountTree />
                    </span>
                  </section>
                </div>
                <div className="runtime-workspace__section-panels runtime-workspace__intelligence-overview-panels">
                  <section className="runtime-workspace__section-panel" aria-label="Recent sources">
                    <h3>Recent Sources</h3>
                    {recentSourceEntries.length > 0 ? (
                      <ul className="runtime-workspace__intelligence-source-list">
                        {recentSourceEntries.map(({ groupKey, groupLabel, source }) => {
                          const SourceIcon = getSourceRegistryGroupIcon(groupKey)
                          return (
                            <li key={source.sourceId || source.fieldKey || source.lineageRef}>
                              <span
                                className={`runtime-workspace__intelligence-source-icon runtime-workspace__intelligence-source-icon--${groupKey}`}
                                aria-hidden="true"
                              >
                                <SourceIcon />
                              </span>
                              <span className="runtime-workspace__intelligence-source-copy">
                                <strong>{formatSourceRegistryEntryTitle(source)}</strong>
                                <span>{[groupLabel, formatSourceRegistryEntryMeta(source)].filter(Boolean).join(' / ')}</span>
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <p>{sourceRegistrySummaryText || 'No recent source registry entries are projected yet.'}</p>
                    )}
                  </section>
                  <section className="runtime-workspace__section-panel" aria-label="Accepted coverage heatmap">
                    <h3>Accepted Coverage Heatmap</h3>
                    <p className="runtime-workspace__accepted-coverage-summary">
                      {evidenceObjectSummary.pendingReviewCount > 0
                        ? `${evidenceObjectSummary.pendingReviewCount} extracted evidence object${evidenceObjectSummary.pendingReviewCount === 1 ? '' : 's'} ${evidenceObjectSummary.pendingReviewCount === 1 ? 'is' : 'are'} pending review. Review and accept evidence to reveal the accepted coverage heatmap.`
                        : 'Shows accepted evidence coverage only. New extracted evidence appears here after review.'}
                    </p>
                    {coverageAreaRows.length > 0 && hasAcceptedCoverage ? (
                      <CoverageHeatGrid
                        ariaLabel="Accepted coverage heat grid"
                        className="runtime-workspace__coverage-heat-grid"
                        rows={coverageAreaRows}
                      />
                    ) : coverageAreaRows.length > 0 ? null : (
                      <>
                        <p>
                          {healthCoveragePercent !== null
                            ? `Coverage ${healthCoveragePercent}% / ${formatRuntimeTokenLabel(discoveryHealth.confidence || 'UNKNOWN')} confidence.`
                            : `${INTELLIGENCE_HUB_LABEL} health is not projected for this runtime yet.`}
                        </p>
                        <p className="runtime-workspace__section-note">
                          {healthMissingAreas.length > 0
                            ? `Missing areas: ${healthMissingAreas.slice(0, 5).join(', ')}${healthMissingAreas.length > 5 ? `, +${healthMissingAreas.length - 5} more` : ''}.`
                            : 'No missing areas are currently projected.'}
                        </p>
                      </>
                    )}
                  </section>
                  <section
                    className="runtime-workspace__section-panel runtime-workspace__evidence-acceptance-summary"
                    aria-label="Evidence acceptance summary"
                  >
                    <div className="runtime-workspace__evidence-acceptance-summary-header">
                      <div>
                        <h3>Evidence Acceptance Summary</h3>
                        <p className="runtime-workspace__evidence-acceptance-summary-lede">
                          {isAccepted
                            ? 'Accepted evidence is ready for downstream generation.'
                            : `${INTELLIGENCE_HUB_LABEL} evidence is not accepted for downstream generation.`}
                        </p>
                      </div>
                      <Badge
                        variant={isAccepted ? 'success' : 'warning'}
                        size="sm"
                        pill
                        outline
                        icon={isAccepted ? <MdCheckCircle aria-hidden="true" /> : <MdOutlineWarningAmber aria-hidden="true" />}
                      >
                        {isAccepted ? 'Accepted' : 'Pending'}
                      </Badge>
                    </div>
                    <dl className="runtime-workspace__evidence-acceptance-summary-list">
                      {evidenceAcceptanceSummaryRows.map((row) => {
                        const RowIcon = row.icon
                        return (
                          <div className="runtime-workspace__evidence-acceptance-summary-row" key={row.id}>
                            <dt>
                              <span className="runtime-workspace__evidence-acceptance-summary-icon" aria-hidden="true">
                                <RowIcon />
                              </span>
                              <span>
                                <span className="runtime-workspace__evidence-acceptance-summary-label">{row.label}</span>
                                <span className="runtime-workspace__evidence-acceptance-summary-detail">{row.detail}</span>
                              </span>
                            </dt>
                            <dd>{row.value}</dd>
                          </div>
                        )
                      })}
                    </dl>
                  </section>
                </div>
              </div>
            </TabView.Tab>
            <TabView.Tab label="Context">
              <div className="runtime-workspace__section-tab-panel">
                <div className="runtime-workspace__section-panels runtime-workspace__section-panels--intelligence-context">
                  <section
                    className="runtime-workspace__section-panel runtime-workspace__section-panel--discovery-context"
                    aria-label="Runtime-wide context"
                  >
                    <div className="runtime-workspace__inputs-heading">
                      <h3>Runtime-Wide Context</h3>
                      {inputsSummary ? <p>{inputsSummary}</p> : (
                        <p>{INTELLIGENCE_HUB_INPUTS_LABEL} are captured for governed downstream use.</p>
                      )}
                    </div>
                    <div className="runtime-workspace__input-groups">
                      <div className="runtime-workspace__input-group">
                        <div className="runtime-workspace__input-group-heading">
                          <h4>Acquisition</h4>
                        </div>
                        <Select
                          id="runtime-discovery-acquisition-profile"
                          label="Acquisition Profile"
                          value={acquisitionProfile}
                          onChange={handleAcquisitionProfileChange}
                          options={DISCOVERY_ACQUISITION_PROFILE_OPTIONS}
                          disabled={disabled || isInspectionMode}
                        />
                        <section className="runtime-workspace__profile-guidance" aria-label="Acquisition profile guidance">
                          <p>{selectedProfileGuidance.summary}</p>
                          <dl className="runtime-workspace__compact-definition-list">
                            <div>
                              <dt>Minimum recommended</dt>
                              <dd>{formatInputRecommendationList(selectedProfileGuidance.minimumRecommendedInputs)}</dd>
                            </div>
                            <div>
                              <dt>Additional useful</dt>
                              <dd>{formatInputRecommendationList(selectedProfileGuidance.additionalUsefulInputs)}</dd>
                            </div>
                          </dl>
                        </section>
                        <section className="runtime-workspace__acquisition-readiness" aria-label="Acquisition readiness">
                          <div className="runtime-workspace__acquisition-readiness-heading">
                            <h5>Required before extraction</h5>
                            <Badge
                              variant={contextReadiness.complete ? 'success' : 'warning'}
                              size="sm"
                              pill
                              outline
                            >
                              {contextReadiness.complete ? 'Ready' : 'Incomplete'}
                            </Badge>
                          </div>
                          <ul className="runtime-workspace__acquisition-readiness-list">
                            {contextReadiness.rows.map((row) => {
                              const RowIcon = row.complete ? MdCheckCircle : MdErrorOutline
                              return (
                                <li
                                  key={row.key}
                                  className={`runtime-workspace__acquisition-readiness-item${
                                    row.complete ? ' runtime-workspace__acquisition-readiness-item--complete' : ''
                                  }`}
                                >
                                  <RowIcon aria-hidden="true" />
                                  <span>{row.label}</span>
                                </li>
                              )
                            })}
                          </ul>
                          {!contextReadiness.complete ? (
                            <Status variant="warning" size="sm" showIcon>
                              {contextReadiness.reason}
                            </Status>
                          ) : (
                            <p>Evidence extraction is ready to run with the current context.</p>
                          )}
                        </section>
                      </div>
                      <div
                        className="runtime-workspace__input-group runtime-workspace__website-sources"
                        role="group"
                        aria-labelledby="runtime-discovery-website-sources-label"
                      >
                        <div className="runtime-workspace__input-group-heading runtime-workspace__website-sources-heading">
                          <h4 id="runtime-discovery-website-sources-label">Website Sources</h4>
                          {!isInspectionMode ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="runtime-workspace__website-source-control"
                              leftIcon={<MdAdd aria-hidden="true" />}
                              disabled={disabled || (draftInputs.websiteSources || []).length >= DISCOVERY_WEBSITE_SOURCE_MAX_COUNT}
                              onClick={handleAddWebsiteSource}
                            >
                              Add URL
                            </Button>
                          ) : null}
                        </div>
                        <div className="runtime-workspace__website-source-list">
                          {(draftInputs.websiteSources || ['']).map((websiteSource, index) => (
                            <div className="runtime-workspace__website-source-row" key={`website-source-${index}`}>
                              <Input
                                id={`runtime-discovery-website-source-${index}`}
                                label={`Website Source ${index + 1}`}
                                value={websiteSource}
                                onChange={handleWebsiteSourceChange(index)}
                                disabled={disabled || isInspectionMode}
                                helperText={index === 0 ? 'Enter the full URL including https://.' : ''}
                              />
                              {!isInspectionMode ? (
                                <Button
                                  type="button"
                                  variant="danger"
                                  size="sm"
                                  className="runtime-workspace__website-source-control"
                                  leftIcon={<MdDelete aria-hidden="true" />}
                                  disabled={disabled || (draftInputs.websiteSources || []).length <= 1}
                                  aria-label={`Remove website source ${index + 1}`}
                                  onClick={handleRemoveWebsiteSource(index)}
                                >
                                  Remove
                                </Button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>
                  <div className="runtime-workspace__intelligence-context-column">
                    <section
                      className="runtime-workspace__section-panel runtime-workspace__section-panel--discovery-business"
                      aria-label="Runtime business context"
                    >
                      <div className="runtime-workspace__inputs-heading">
                        <h3>Business Context</h3>
                      </div>
                      <div className="runtime-workspace__input-field-grid">
                        <Input
                          id="runtime-discovery-company-name"
                          label="Company Name"
                          value={draftInputs.companyName}
                          onChange={handleInputChange('companyName')}
                          disabled={disabled || isInspectionMode}
                        />
                        <Input
                          id="runtime-discovery-market-region"
                          label="Market / Region"
                          value={draftInputs.marketRegion}
                          onChange={handleInputChange('marketRegion')}
                          disabled={disabled || isInspectionMode}
                        />
                        <Input
                          id="runtime-discovery-target-offer"
                          label="Target Product or Offer"
                          value={draftInputs.targetOffer}
                          onChange={handleInputChange('targetOffer')}
                          disabled={disabled || isInspectionMode}
                          className="runtime-workspace__input-field--wide"
                        />
                        <Textarea
                          id="runtime-discovery-notes"
                          label="Optional Notes"
                          value={draftInputs.notes}
                          onChange={handleInputChange('notes')}
                          disabled={disabled || isInspectionMode}
                          rows={4}
                          className="runtime-workspace__input-field--wide"
                        />
                      </div>
                    </section>
                    <section
                      className="runtime-workspace__section-panel runtime-workspace__section-panel--discovery-documents"
                      aria-label={`${INTELLIGENCE_HUB_LABEL} document context`}
                    >
                      <div className="runtime-workspace__section-evidence-heading">
                        <div>
                          <h3>Source Documents</h3>
                          <p className="runtime-workspace__section-note">
                            <span>{`${sourceCount} source${sourceCount === 1 ? '' : 's'} / ${evidenceObjectSummary.evidenceObjectCount} evidence object${evidenceObjectSummary.evidenceObjectCount === 1 ? '' : 's'}`}</span>
                          </p>
                        </div>
                        <Badge variant={hasEvidence ? 'success' : 'neutral'} size="sm" pill outline>
                          {hasEvidence ? 'Evidence Ready' : 'Not Ready'}
                        </Badge>
                      </div>
                      <div className="runtime-workspace__document-upload">
                        <div className="runtime-workspace__document-upload-field">
                          <div className="runtime-workspace__document-upload-label-row">
                            <span id="runtime-discovery-documents-label" className="runtime-workspace__document-upload-label">
                              Document Sources
                            </span>
                            <DocumentStorageTooltip id="runtime-discovery-documents-storage-note" />
                          </div>
                          {isInspectionMode ? (
                            <Status variant="neutral" size="sm" showIcon>
                              Source documents are frozen for locked runtime inspection.
                            </Status>
                          ) : (
                            <>
                              <input
                                ref={discoveryDocumentInputRef}
                                id="runtime-discovery-documents"
                                type="file"
                                className="runtime-workspace__document-upload-input sr-only"
                                accept={documentAccept(upload.policy)}
                                multiple
                                onChange={handleDocumentUploadChange}
                                disabled={!upload.policy || disabled || saving || draftDocumentSources.length > 0 || documentUploadPreparing}
                                aria-labelledby="runtime-discovery-documents-label"
                                aria-describedby="runtime-discovery-documents-helper"
                              />
                              {draftDocumentSources.length > 0 ? (
                                <Button
                                  type="button"
                                  variant="warning"
                                  size="sm"
                                  className="runtime-workspace__document-upload-cancel"
                                  disabled={saving || isBuildExecuting}
                                  leftIcon={<MdClose aria-hidden="true" />}
                                  onClick={handleClearDiscoveryDocuments}
                                >
                                  Cancel
                                </Button>
                              ) : (
                                <label
                                  htmlFor="runtime-discovery-documents"
                                  className={`btn btn--outline btn--sm runtime-workspace__document-upload-button${
                                    disabled || saving || documentUploadPreparing
                                      ? ' runtime-workspace__document-upload-button--disabled'
                                      : ''
                                  }`}
                                  aria-disabled={disabled || saving || documentUploadPreparing}
                                >
                                  <MdUploadFile aria-hidden="true" />
                                  Select Files
                                </label>
                              )}
                              {showDiscoveryDocumentUploadButton ? (
                                <Button
                                  type="submit"
                                  variant="primary"
                                  size="sm"
                                  disabled={saving || isBuildExecuting}
                                  loading={saving || isBuildExecuting}
                                  aria-label={`Extract ${INTELLIGENCE_HUB_LABEL} document evidence`}
                                  leftIcon={<MdUploadFile aria-hidden="true" />}
                                >
                                  Extract Evidence
                                </Button>
                              ) : null}
                            </>
                          )}
                          <span className="input-helper" id="runtime-discovery-documents-helper">
                            {DOCUMENT_EXTRACTION_HELPER_TEXT} {uploadLimitsLabel(upload.policy)}
                          </span>
                          {!isInspectionMode && !upload.policy ? <DocumentUploadPolicyRetry read={upload.policyRead} /> : null}
                        </div>
                        {documentUploadPreparing ? (
                          <Status variant="info" size="sm" showIcon>Preparing selected documents</Status>
                        ) : null}
                        {documentUploadError ? (
                          <Status variant="error" size="sm" showIcon>{documentUploadError}</Status>
                        ) : null}
                        <SelectedDocumentUploadList
                          ariaLabel={`Selected ${INTELLIGENCE_HUB_LABEL} documents`}
                          documents={draftDocumentSources}
                        />
                      </div>
                      <Status variant={draftDocumentSources.length > 0 ? 'success' : 'neutral'} size="sm" showIcon>
                        {isInspectionMode
                          ? 'Locked runtime inspection uses the frozen evidence snapshot.'
                          : draftDocumentSources.length > 0
                          ? `${draftDocumentSources.length} selected document${draftDocumentSources.length === 1 ? '' : 's'} staged for extraction`
                          : `Select documents and build ${INTELLIGENCE_HUB_EVIDENCE_LABEL} from the action bar.`}
                      </Status>
                    </section>
                  </div>
                </div>
              </div>
            </TabView.Tab>
            <TabView.Tab label="Sources">
              <div className="runtime-workspace__section-panels runtime-workspace__section-panels--sources">
                <section
                  className="runtime-workspace__section-panel"
                  aria-label="Source registry"
                  tabIndex={0}
                >
                  <h3>Source Registry</h3>
                  <p>
                    {sourceRegistrySummaryText || 'No source registry entries are projected for this runtime yet.'}
                  </p>
                  {sourceRegistryGroups.length > 0 ? (
                    <SourceRegistryGroupList groups={sourceRegistryGroups} />
                  ) : null}
                </section>
                {showSources ? (
                  <section
                    className="runtime-workspace__section-panel runtime-workspace__section-panel--evidence-sources"
                    aria-label="Evidence sources"
                    tabIndex={0}
                  >
                    <h3>Evidence Sources</h3>
                    {evidenceDetailLoading ? (
                      <Status variant="info" size="sm" showIcon>Loading sources</Status>
                    ) : evidenceDetailError ? (
                      <Status variant="error" size="sm" showIcon>{evidenceDetailError.message}</Status>
                    ) : sourceRegistry.length > 0
                      || evidenceObjects.length > 0
                      || lineageSources.length > 0
                      || evidenceDetail?.source === 'runtime_state_v2.evidence_page' ? (
                      <div className="runtime-workspace__evidence-detail-grid">
                        <div>
                          <h4>Source Registry</h4>
                          {sourceRegistry.length > 0 ? (
                            <SourceRegistryGroupList groups={sourceRegistryGroups} />
                          ) : (
                            <p>No source registry entries are available for this evidence pack.</p>
                          )}
                        </div>
                        <div>
                          <h4>Evidence Objects</h4>
                          {evidenceObjects.length > 0 ? (
                            <div className="runtime-workspace__evidence-object-groups">
                              {evidenceObjectSourceGroups.map((sourceGroup) => (
                                <section
                                  key={sourceGroup.key}
                                  className={`runtime-workspace__evidence-object-group runtime-workspace__evidence-object-group--${sourceGroup.key}`}
                                  aria-label={`${sourceGroup.label} evidence objects`}
                                >
                                  <div className="runtime-workspace__evidence-object-group-header">
                                    <span className="runtime-workspace__evidence-source-chip">
                                      {sourceGroup.label}
                                    </span>
                                    <span>
                                      {`${sourceGroup.evidenceObjects.length} finding${sourceGroup.evidenceObjects.length === 1 ? '' : 's'}`}
                                    </span>
                                  </div>
                                  <ul className="runtime-workspace__plain-list runtime-workspace__plain-list--evidence-objects">
                                    {sourceGroup.evidenceObjects.map((evidenceObject) => {
                                      const reviewStatus = String(evidenceObject.reviewStatus || 'PENDING').trim().toUpperCase()
                                      const isReviewing = reviewingEvidenceObjectId === evidenceObject.evidenceObjectId
                                      const actionLabel = getEvidenceObjectActionLabel(evidenceObject)
                                      const sourceLabel = formatEvidenceObjectSourceLabel({
                                        evidenceObject,
                                        sourceRegistryById,
                                      })
                                      const canReviewEvidenceObject = Boolean(evidenceObject.evidenceObjectId)
                                        && !isInspectionMode
                                        && !disabled
                                        && !mutationDisabledReason
                                        && !evidenceReviewInFlight

                                      return (
                                        <li
                                          key={evidenceObject.evidenceObjectId || evidenceObject.lineageRef}
                                          className="runtime-workspace__evidence-object"
                                        >
                                          <div className="runtime-workspace__evidence-object-heading">
                                            <strong>{getEvidenceObjectDisplayTitle(evidenceObject)}</strong>
                                            <Badge variant={getReviewStatusVariant(reviewStatus)} size="sm" pill outline>
                                              {formatRuntimeTokenLabel(reviewStatus)}
                                            </Badge>
                                          </div>
                                          <span>
                                            {getEvidenceObjectDisplayText(evidenceObject)
                                              || 'No extracted fact text is available.'}
                                          </span>
                                          <span className="runtime-workspace__section-note">
                                            {[evidenceObject.coverageArea, sourceLabel].filter(Boolean).join(' / ')}
                                          </span>
                                          {!isInspectionMode ? (
                                            <div className="runtime-workspace__evidence-object-actions">
                                              <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                leftIcon={<MdCheckCircle aria-hidden="true" />}
                                                disabled={!canReviewEvidenceObject || reviewStatus === 'ACCEPTED'}
                                                loading={isReviewing && reviewStatus !== 'ACCEPTED'}
                                                aria-label={`Accept evidence object ${actionLabel}`}
                                                onClick={handleReviewEvidenceObject(evidenceObject, 'ACCEPTED')}
                                              >
                                                Accept
                                              </Button>
                                              <Button
                                                type="button"
                                                variant="danger"
                                                size="sm"
                                                leftIcon={<MdErrorOutline aria-hidden="true" />}
                                                disabled={!canReviewEvidenceObject || reviewStatus === 'REJECTED'}
                                                loading={isReviewing && reviewStatus !== 'REJECTED'}
                                                aria-label={`Reject evidence object ${actionLabel}`}
                                                onClick={handleReviewEvidenceObject(evidenceObject, 'REJECTED')}
                                              >
                                                Reject
                                              </Button>
                                            </div>
                                          ) : null}
                                        </li>
                                      )
                                    })}
                                  </ul>
                                </section>
                              ))}
                            </div>
                          ) : (
                            <p>No reviewable evidence objects are available for this evidence pack.</p>
                          )}
                          {evidenceDetail?.source === 'runtime_state_v2.evidence_page'
                            && Number(evidenceDetail.totalPages) > 1 ? (
                            <div className="runtime-workspace__evidence-pagination" aria-label="Evidence pages">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={evidenceDetailLoading || Number(evidenceDetail.page) <= 1}
                                onClick={() => onEvidencePageChange?.(Number(evidenceDetail.page) - 1)}
                              >
                                Previous page
                              </Button>
                              <span>
                                {`Page ${Number(evidenceDetail.page) || 1} of ${Number(evidenceDetail.totalPages) || 1}`}
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={evidenceDetailLoading || Number(evidenceDetail.page) >= Number(evidenceDetail.totalPages)}
                                onClick={() => onEvidencePageChange?.(Number(evidenceDetail.page) + 1)}
                              >
                                Next page
                              </Button>
                            </div>
                          ) : null}
                        </div>
                        {lineageSources.length > 0 ? (
                          <div>
                            <h4>Lineage</h4>
                            <ul className="runtime-workspace__plain-list">
                              {lineageSources.map((source) => (
                                <li key={source.sourceId || source.fieldKey || source.valueHash}>
                                  <strong>{formatLineageSourceTitle(source)}</strong>
                                  <span>{[source.type, source.status, source.fileName, source.url].filter(Boolean).join(' / ')}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <p>No source or evidence detail is available for this evidence pack.</p>
                    )}
                  </section>
                ) : null}
              </div>
            </TabView.Tab>
            <TabView.Tab label="Evidence">
              <div className="runtime-workspace__section-panels">
                <section className="runtime-workspace__section-panel" aria-label="Evidence pack">
                  <h3>Evidence Pack</h3>
                  <IntelligenceDetailRows rows={evidencePackRows} />
                </section>
                <section className="runtime-workspace__section-panel" aria-label="Evidence review">
                  <h3>Evidence Review</h3>
                  <IntelligenceDetailRows rows={evidenceReviewRows} />
                </section>
              </div>
            </TabView.Tab>
            <TabView.Tab label="Coverage">
              <div className="runtime-workspace__section-panels runtime-workspace__coverage-tab-layout">
                <section
                  className="runtime-workspace__section-panel runtime-workspace__coverage-tab-panel runtime-workspace__coverage-tab-panel--domain"
                  aria-label="Evidence domain coverage"
                >
                  <h3>Evidence Domain Coverage</h3>
                  {graphCoverageDomainRows.length > 0 ? (
                    <CoverageHeatGrid
                      ariaLabel="Evidence domain coverage heat grid"
                      className="runtime-workspace__coverage-heat-grid"
                      rows={graphCoverageDomainRows.map((area) => ({
                        ...area,
                        stateDescription: area.stateMeta.description,
                        stateLabel: area.stateMeta.label,
                      }))}
                      statusLabel="graph coverage"
                    />
                  ) : (
                    <p>
                      {graphAvailable
                        ? 'No Evidence Domain Coverage rows are projected for this runtime yet.'
                        : 'Evidence Domain Coverage will appear after the Intelligence Graph is rebuilt.'}
                    </p>
                  )}
                </section>
                <section className="runtime-workspace__coverage-diagnostics" aria-label="Coverage diagnostics">
                  <div className="runtime-workspace__coverage-diagnostics-header">
                    <h3>Coverage Diagnostics</h3>
                    <Badge variant={getTokenStatusVariant(discoveryReadinessState)} size="sm" pill outline>
                      {discoveryReadinessLabel}
                    </Badge>
                  </div>
                  <div className="runtime-workspace__coverage-diagnostics-grid">
                    <section
                      className="runtime-workspace__coverage-diagnostic runtime-workspace__coverage-diagnostic--health"
                      aria-label={`${INTELLIGENCE_HUB_LABEL} health`}
                    >
                      <h3>{INTELLIGENCE_HUB_LABEL} Health</h3>
                      <IntelligenceDetailRows rows={coverageHealthRows} />
                    </section>
                    <section
                      className="runtime-workspace__coverage-diagnostic runtime-workspace__coverage-diagnostic--acquisition"
                      aria-label="Acquisition quality"
                    >
                      <h3>Acquisition Quality</h3>
                      <IntelligenceDetailRows rows={acquisitionQualityRows} />
                      {acquisitionEffectiveness.recommendedNextInput ? (
                        <p className="runtime-workspace__section-note">
                          Recommended next input: {acquisitionEffectiveness.recommendedNextInput}
                        </p>
                      ) : null}
                    </section>
                    <section
                      className="runtime-workspace__coverage-diagnostic runtime-workspace__coverage-diagnostic--readiness"
                      aria-label="Discovery readiness"
                    >
                      <div className="runtime-workspace__evidence-acceptance-summary-header">
                        <div>
                          <h3>Discovery Readiness</h3>
                          <p className="runtime-workspace__evidence-acceptance-summary-lede">
                            {discoveryReadinessSummary}
                          </p>
                        </div>
                        <Badge
                          variant={getTokenStatusVariant(discoveryReadinessState)}
                          size="sm"
                          pill
                          outline
                          icon={discoveryReadinessState === 'READY'
                            ? <MdCheckCircle aria-hidden="true" />
                            : <MdOutlineWarningAmber aria-hidden="true" />}
                        >
                          {discoveryReadinessLabel}
                        </Badge>
                      </div>
                      <ul className="runtime-workspace__projection-list runtime-workspace__projection-list--compact">
                        <li>{discoveryReadinessCoverage}</li>
                        <li>
                          {getSummaryCount(discoveryReadiness, 'acceptedEvidenceCount')} accepted / {getSummaryCount(discoveryReadiness, 'pendingReviewCount')} pending evidence objects
                        </li>
                        <li>
                          {discoveryReadinessContradictionCount === 0
                            ? 'No contradiction candidates projected'
                            : `${discoveryReadinessContradictionCount} contradiction candidate${discoveryReadinessContradictionCount === 1 ? '' : 's'} projected`}
                        </li>
                      </ul>
                      <DiscoveryContradictionReview key={runtimeInstanceId} runtimeInstanceId={runtimeInstanceId} />
                    </section>
                    <section
                      className="runtime-workspace__coverage-diagnostic runtime-workspace__coverage-diagnostic--signals"
                      aria-label="Signal candidates"
                    >
                      <h3>Signal Candidates</h3>
                      {signalCandidateRows.length > 0 ? (
                        <ul className="runtime-workspace__plain-list runtime-workspace__coverage-signal-list">
                          {signalCandidateRows.map((signal) => (
                            <li key={signal.id}>
                              <strong>{signal.domain}</strong>
                              <span>{signal.summary}</span>
                              <Badge variant={getTokenStatusVariant(signal.signalStrength)} size="sm" pill outline>
                                {formatRuntimeTokenLabel(signal.signalStrength)}
                              </Badge>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p>No signal candidates are projected for this runtime yet.</p>
                      )}
                    </section>
                  </div>
                </section>
                <div className="runtime-workspace__coverage-graph-layout">
                  {showRuntimeGraphPanel ? (
                    <Suspense
                      fallback={(
                        <section
                          className="runtime-workspace__section-panel runtime-workspace__coverage-tab-panel runtime-workspace__coverage-tab-panel--graph"
                          role="region"
                          aria-label="Runtime intelligence graph"
                        >
                          <h3>Runtime Intelligence Graph</h3>
                          <p>Loading graph projection...</p>
                        </section>
                      )}
                    >
                      <RuntimeGraphPanel
                        className="runtime-workspace__section-panel runtime-workspace__graph-panel runtime-workspace__coverage-tab-panel runtime-workspace__coverage-tab-panel--graph"
                        error={runtimeGraphError}
                        graph={runtimeGraph}
                        loading={runtimeGraphLoading}
                      />
                    </Suspense>
                  ) : null}
                  <section
                    className="runtime-workspace__section-panel runtime-workspace__coverage-tab-panel runtime-workspace__coverage-tab-panel--graph-health"
                    aria-label="Intelligence graph health"
                  >
                    <h3>Intelligence Graph Health</h3>
                    <IntelligenceDetailRows rows={graphHealthRows} />
                  </section>
                </div>
              </div>
            </TabView.Tab>
            <TabView.Tab label="Governance">
              <div className="runtime-workspace__section-panels">
                <section className="runtime-workspace__section-panel" aria-label="Intelligence graph dependencies">
                  <h3>Dependencies</h3>
                  <IntelligenceDetailRows rows={graphDependencyRows} />
                </section>
                <section className="runtime-workspace__section-panel" aria-label="Intelligence graph missing areas">
                  <h3>Missing Areas</h3>
                  <IntelligenceDetailRows rows={graphMissingAreaRows} />
                </section>
                <section className="runtime-workspace__section-panel" aria-label="Scoped evidence views">
                  <h3>Scoped Evidence Views</h3>
                  <IntelligenceDetailRows rows={scopedEvidenceRows} />
                </section>
                <section className="runtime-workspace__section-panel" aria-label={`${INTELLIGENCE_HUB_LABEL} acceptance`}>
                  <h3>Acceptance</h3>
                  <IntelligenceDetailRows rows={acceptanceRows} />
                </section>
                {discoveryResetSummary ? (
                  <section className="runtime-workspace__section-panel" aria-label={`${INTELLIGENCE_HUB_LABEL} reset history`}>
                    <h3>Reset History</h3>
                    <IntelligenceDetailRows rows={resetHistoryRows} />
                  </section>
                ) : null}
              </div>
            </TabView.Tab>
          </TabView>
          {feedback?.message ? (
            <Status
              variant={feedback.variant === 'error' ? 'error' : feedback.variant === 'success' ? 'success' : 'info'}
              size="sm"
              showIcon
              className="runtime-workspace__section-feedback"
            >
              {feedback.message}
            </Status>
          ) : null}
          <ButtonGroup
            align="end"
            stackOnMobile
            fullWidthOnMobile
            className="runtime-workspace__section-actions"
            aria-label={`${INTELLIGENCE_HUB_LABEL} actions`}
          >
            {!isInspectionMode ? (
              <Button
                type="submit"
                variant="primary"
                size="sm"
                leftIcon={<MdRefresh aria-hidden="true" />}
                disabled={disabled || Boolean(buildDisabledReason)}
                loading={saving || isBuildExecuting || documentUploadPreparing}
                aria-label={buildButtonLabel}
                aria-describedby={buildDisabledReason ? buildReasonId : undefined}
              >
                {buildButtonLabel}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<MdInfoOutline aria-hidden="true" />}
              disabled={!hasEvidence}
              aria-describedby={sourcesDisabledReason ? sourcesReasonId : undefined}
              onClick={handleToggleSourcesClick}
            >
              {showSources ? 'Hide Sources' : 'View Sources'}
            </Button>
            {!isInspectionMode ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<MdCheckCircle aria-hidden="true" />}
                  disabled={!canAcceptDiscovery}
                  loading={saving || isAcceptExecuting}
                  aria-describedby={acceptDisabledReason ? acceptReasonId : undefined}
                  onClick={handleAcceptDiscovery}
                >
                  Accept Evidence
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  leftIcon={<MdDelete aria-hidden="true" />}
                  disabled={!canResetDiscovery}
                  loading={saving && showResetWarning}
                  aria-describedby={resetDisabledReason ? resetReasonId : undefined}
                  onClick={handleClearDiscoveryClick}
                >
                  Clear {INTELLIGENCE_HUB_LABEL}
                </Button>
              </>
            ) : null}
          </ButtonGroup>
          <Dialog
            open={showResetWarning}
            onClose={() => {
              if (!saving) setShowResetWarning(false)
            }}
            size="md"
            closeOnBackdropClick={!saving}
            closeOnEscape={!saving}
            showCloseButton={!saving}
            className="runtime-workspace__reset-dialog"
            role="alertdialog"
            aria-labelledby="discovery-reset-warning-title"
            aria-describedby="discovery-reset-warning-copy"
          >
            <Dialog.Header>
              <h2 id="discovery-reset-warning-title">Clear all {INTELLIGENCE_HUB_LABEL} evidence and accepted truths?</h2>
            </Dialog.Header>
            <Dialog.Body>
              <div className="runtime-workspace__reset-warning-copy">
                <MdOutlineWarningAmber aria-hidden="true" />
                <div>
                  <p id="discovery-reset-warning-copy">
                    This clears {INTELLIGENCE_HUB_INPUTS_LABEL}, document registry, evidence objects,
                    accepted evidence, generated section intelligence, and accepted section truth
                    for this runtime. The audit log will record who cleared it.
                  </p>
                </div>
              </div>
            </Dialog.Body>
            <Dialog.Footer>
              <div className="runtime-workspace__reset-warning-actions">
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  leftIcon={<MdDelete aria-hidden="true" />}
                  disabled={!canResetDiscovery}
                  loading={saving}
                  onClick={handleResetDiscovery}
                >
                  Clear All
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<MdClose aria-hidden="true" />}
                  disabled={saving}
                  onClick={() => setShowResetWarning(false)}
                >
                  Cancel
                </Button>
              </div>
            </Dialog.Footer>
          </Dialog>
          {buildDisabledReason ? (
            <p id={buildReasonId} className="runtime-workspace__action-disabled-reason">
              {buildDisabledReason}
            </p>
          ) : null}
          {sourcesDisabledReason ? (
            <p id={sourcesReasonId} className="runtime-workspace__action-disabled-reason">
              {sourcesDisabledReason}
            </p>
          ) : null}
          {acceptDisabledReason ? (
            <p id={acceptReasonId} className="runtime-workspace__action-disabled-reason">
              {acceptDisabledReason}
            </p>
          ) : null}
          {resetDisabledReason ? (
            <p id={resetReasonId} className="runtime-workspace__action-disabled-reason">
              {resetDisabledReason}
            </p>
          ) : null}
        </form>
      </Card.Body>
    </Card>
  )
}

function RuntimeWorkspace() {
  const navigate = useNavigate()
  const location = useLocation()
  const isWorkbench = location.pathname.endsWith('/workbench')
  const { runtimeInstanceId = '' } = useParams()
  const { addToast } = useToaster()
  const { customerId, tenantId } = useTenantContext()
  const [findRuns] = useLazyGetAcquisitionRunsQuery()
  const [getRun] = useLazyGetAcquisitionRunQuery()
  const acquisitionScopeKey = JSON.stringify([runtimeInstanceId, customerId, tenantId, getSessionRevision()])
  const acquisitionTrackerRef = useRef(null)
  const [, renderAcquisitionTransport] = useState(0)
  const acquisitionMountedRef = useRef(true)
  if (acquisitionTrackerRef.current?.key !== acquisitionScopeKey) {
    acquisitionTrackerRef.current = Object.assign(
      createAcquisitionRequestTracker({ runtimeInstanceId, customerId, tenantId }, getSessionRevision()),
      { key: acquisitionScopeKey },
    )
  }
  useEffect(() => {
    acquisitionMountedRef.current = true
    const unsubscribe = subscribeToSession(() => {
      acquisitionTrackerRef.current = null
      renderAcquisitionTransport(value => value + 1)
    })
    return () => { acquisitionMountedRef.current = false; unsubscribe() }
  }, [])
  const runtimeStateScopeReady = Boolean(customerId && tenantId)
  const [activeWorkspaceKey, setActiveWorkspaceKey] = useState(
    () => String(location.state?.runtimeWorkspace?.activeWorkspaceKey || DISCOVERY_NAV_KEY),
  )
  const {
    data: runtimeStateBootstrapResponse,
    isLoading: isLoadingRuntimeStateBootstrap,
    isFetching: isFetchingRuntimeStateBootstrap,
    error: runtimeStateBootstrapQueryError,
    refetch: refetchRuntimeStateBootstrap,
  } = useGetRuntimeStateBootstrapQuery(
    { runtimeInstanceId, customerId, tenantId },
    { skip: !runtimeInstanceId || !runtimeStateScopeReady },
  )
  const runtimeStateBootstrap = getRuntimeStateBootstrapPayload(runtimeStateBootstrapResponse)
  const runtimeStateBootstrapReady = Boolean(runtimeStateBootstrap)
  const runtimeStateBootstrapError = runtimeStateBootstrapQueryError
    ? normalizeError(runtimeStateBootstrapQueryError)
    : runtimeStateBootstrapResponse
      && !isLoadingRuntimeStateBootstrap
      && !isFetchingRuntimeStateBootstrap
      && !runtimeStateBootstrapReady
      ? { message: 'Runtime State V2 bootstrap response is invalid.' }
      : null
  const normalizedActiveWorkspaceKey = normalizeRuntimeStateSectionKey(activeWorkspaceKey)
  const runtimeStateSectionKeyByNormalizedKey = new Map(
    (runtimeStateBootstrap?.sections ?? [])
      .map((section) => [
        normalizeRuntimeStateSectionKey(section?.sectionKey),
        String(section?.sectionKey ?? '').trim(),
      ])
      .filter(([normalizedKey, sectionKey]) => normalizedKey && sectionKey),
  )
  const selectedRuntimeStateSectionKey = !isWorkbench || isRuntimeWorkspaceKey(normalizedActiveWorkspaceKey, DISCOVERY_NAV_KEY)
    || isRuntimeWorkspaceKey(normalizedActiveWorkspaceKey, OUTPUT_LAB_NAV_KEY)
    || !runtimeStateSectionKeyByNormalizedKey.has(normalizedActiveWorkspaceKey)
    ? ''
    : runtimeStateSectionKeyByNormalizedKey.get(normalizedActiveWorkspaceKey)
  const {
    data: runtimeStateSectionResponse,
    isLoading: isLoadingRuntimeStateSection,
    isFetching: isFetchingRuntimeStateSection,
    error: runtimeStateSectionQueryError,
    refetch: refetchRuntimeStateSection,
  } = useGetRuntimeStateSectionSummaryQuery(
    {
      runtimeInstanceId,
      sectionKey: selectedRuntimeStateSectionKey,
      customerId,
      tenantId,
    },
    {
      skip: !isWorkbench
        || !runtimeInstanceId
        || !runtimeStateScopeReady
        || !runtimeStateBootstrapReady
        || !selectedRuntimeStateSectionKey,
    },
  )
  const runtimeStateSection = selectedRuntimeStateSectionKey
    ? getRuntimeStateSectionDetailPayload(runtimeStateSectionResponse, {
        sectionKey: selectedRuntimeStateSectionKey,
        stateVersion: runtimeStateBootstrap?.stateVersion,
      })
    : null
  const runtimeStateSectionError = runtimeStateSectionQueryError
    ? normalizeError(runtimeStateSectionQueryError)
    : selectedRuntimeStateSectionKey
      && runtimeStateSectionResponse
      && !isLoadingRuntimeStateSection
      && !isFetchingRuntimeStateSection
      && !runtimeStateSection
      ? { message: 'Runtime State V2 selected-section response is invalid.' }
      : null
  const {
    data: rendererResponse,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetRuntimeRendererQuery(
    { runtimeInstanceId, customerId, tenantId },
    { skip: !runtimeInstanceId || !runtimeStateScopeReady || !runtimeStateBootstrapReady },
  )
  const workspaceReadKey = JSON.stringify([getSessionRevision(), customerId, tenantId, runtimeInstanceId, selectedRuntimeStateSectionKey])
  const workspaceReadFrameRef = useRef({ key: workspaceReadKey })
  if (workspaceReadFrameRef.current.key !== workspaceReadKey) workspaceReadFrameRef.current = { key: workspaceReadKey }
  const workspaceReadFrame = workspaceReadFrameRef.current
  const workspaceReadAttemptsRef = useRef(new Set())
  const workspaceReadFlightRef = useRef(null)
  const [workspaceReadRecovery, setWorkspaceReadRecovery] = useState(null)
  const currentReadRecovery = workspaceReadRecovery?.frame === workspaceReadFrame ? workspaceReadRecovery : null
  useEffect(() => {
    if (workspaceReadFlightRef.current?.frame !== workspaceReadFrame) workspaceReadFlightRef.current = null
    setWorkspaceReadRecovery(previous => previous?.frame === workspaceReadFrame ? previous : null)
  }, [workspaceReadFrame])
  const refreshWorkspaceReads = useCallback(async () => {
    if (workspaceReadFlightRef.current?.frame === workspaceReadFrame) return
    const ticket = { key: workspaceReadKey, frame: workspaceReadFrame, session: getSessionRevision() }
    workspaceReadFlightRef.current = ticket
    const owns = () => acquisitionMountedRef.current && workspaceReadFrameRef.current === ticket.frame
      && getSessionRevision() === ticket.session && workspaceReadFlightRef.current === ticket
    setWorkspaceReadRecovery({ key: ticket.key, frame: ticket.frame, pending: true, error: null })
    const readers = [refetchRuntimeStateBootstrap]
    if (runtimeStateBootstrapReady) {
      readers.push(refetch)
      if (isWorkbench && selectedRuntimeStateSectionKey) readers.push(refetchRuntimeStateSection)
    }
    const results = await Promise.allSettled(readers.map(reader => Promise.resolve().then(() => {
      if (typeof reader !== 'function') throw new Error('The workspace read is unavailable. Refresh again when it is available.')
      return reader()
    })))
    if (!owns()) return
    const failed = results.find(result => result.status === 'rejected' || result.value?.error || result.value?.data === undefined)
    const failure = failed
      ? failed.status === 'rejected' ? failed.reason : failed.value?.error || { message: 'The workspace reads could not be refreshed.' }
      : null
    setWorkspaceReadRecovery({ key: ticket.key, frame: ticket.frame, pending: false, error: failure ? normalizeError(failure) : null })
    workspaceReadFlightRef.current = null
  }, [workspaceReadKey, workspaceReadFrame, runtimeStateBootstrapReady, isWorkbench, selectedRuntimeStateSectionKey,
    refetchRuntimeStateBootstrap, refetch, refetchRuntimeStateSection])
  useEffect(() => {
    if (!isWorkbench || !runtimeStateScopeReady || !selectedRuntimeStateSectionKey || !runtimeStateBootstrap
      || isLoadingRuntimeStateBootstrap || isFetchingRuntimeStateBootstrap || isLoadingRuntimeStateSection
      || isFetchingRuntimeStateSection || isLoading || isFetching || runtimeStateBootstrapQueryError
      || runtimeStateSectionQueryError || error || workspaceReadAttemptsRef.current.has(workspaceReadKey)
      || !hasRuntimeStateSectionVersionDrift(runtimeStateSectionResponse, { bootstrap: runtimeStateBootstrap,
        runtimeInstanceId, customerId, tenantId, sectionKey: selectedRuntimeStateSectionKey })) return
    workspaceReadAttemptsRef.current.add(workspaceReadKey)
    void refreshWorkspaceReads()
  }, [isWorkbench, runtimeStateScopeReady, selectedRuntimeStateSectionKey, runtimeStateBootstrap,
    isLoadingRuntimeStateBootstrap, isFetchingRuntimeStateBootstrap, isLoadingRuntimeStateSection,
    isFetchingRuntimeStateSection, isLoading, isFetching, runtimeStateBootstrapQueryError,
    runtimeStateSectionQueryError, error, workspaceReadKey, runtimeStateSectionResponse,
    runtimeInstanceId, customerId, tenantId, refreshWorkspaceReads])
  // Output Lab data remains available to the internal compatibility surface.
  // Outcome Studio uses its own /outcome-studio API chain and must not depend
  // on this query, its assets, or its readiness result.
  const {
    data: outputLabResponse,
    isLoading: isLoadingOutputLab,
    isFetching: isFetchingOutputLab,
    error: outputLabQueryError,
    refetch: refetchOutputLab,
  } = useGetRuntimeOutputLabQuery(
    { runtimeInstanceId },
    { skip: !isWorkbench || !runtimeInstanceId || !isRuntimeWorkspaceKey(activeWorkspaceKey, OUTPUT_LAB_NAV_KEY) },
  )
  const {
    data: truthQualityResponse,
    isLoading: isLoadingTruthQuality,
    isFetching: isFetchingTruthQuality,
    error: truthQualityQueryError,
  } = useGetRuntimeTruthQualityQuery(
    { runtimeInstanceId },
    { skip: !isWorkbench || !runtimeInstanceId || !isRuntimeWorkspaceKey(activeWorkspaceKey, OUTPUT_LAB_NAV_KEY) },
  )
  const [mutateRuntimeState] = useMutateRuntimeStateMutation()
  const [createRuntimeOutputRequest, { isLoading: isCreatingOutputRequest }] = useCreateRuntimeOutputRequestMutation()
  const [createRuntimeRevision, { isLoading: isCreatingRuntimeRevision }] = useCreateRuntimeRevisionMutation()
  const [generateRuntimeOutputRequest, { isLoading: isGeneratingOutputRequest }] = useGenerateRuntimeOutputRequestMutation()
  const [exportRuntimeOutputAsset] = useLazyExportRuntimeOutputAssetQuery()
  const [acceptRuntimeDiscovery] = useAcceptRuntimeDiscoveryMutation()
  const [acceptRuntimeSection] = useAcceptRuntimeSectionMutation()
  const [clearRuntimeSectionEvidence] = useClearRuntimeSectionEvidenceMutation()
  const [resetRuntimeDiscovery] = useResetRuntimeDiscoveryMutation()
  const [reviewRuntimeDiscoveryEvidence] = useReviewRuntimeDiscoveryEvidenceMutation()
  const [reviewAllRuntimeSectionEvidence] = useReviewAllRuntimeSectionEvidenceMutation()
  const [reviewRuntimeSectionEvidence] = useReviewRuntimeSectionEvidenceMutation()
  const [updateRuntimeSectionEvidence] = useUpdateRuntimeSectionEvidenceMutation()
  const [updateRuntimeDiscoveryInputs] = useUpdateRuntimeDiscoveryInputsMutation()
  const [executeRuntimeAction] = useExecuteRuntimeActionMutation()
  const [savingRuntimePath, setSavingRuntimePath] = useState('')
  const [acceptingRuntimePath, setAcceptingRuntimePath] = useState('')
  const [savingDiscovery, setSavingDiscovery] = useState(false)
  const [runtimeStateEvidencePage, setRuntimeStateEvidencePage] = useState(1)
  const [reviewingEvidenceObjectId, setReviewingEvidenceObjectId] = useState('')
  const [reviewingSectionEvidenceObjectId, setReviewingSectionEvidenceObjectId] = useState('')
  const [clearingSectionEvidencePath, setClearingSectionEvidencePath] = useState('')
  const [uploadingSectionEvidencePath, setUploadingSectionEvidencePath] = useState('')
  const [executingActionKey, setExecutingActionKey] = useState('')
  const [discoveryFeedback, setDiscoveryFeedback] = useState(null)
  useEffect(() => {
    setSavingDiscovery(false)
    setExecutingActionKey('')
    setDiscoveryFeedback(null)
  }, [acquisitionScopeKey])
  const [showEvidenceSources, setShowEvidenceSources] = useState(false)
  const [showWarningDetails, setShowWarningDetails] = useState(false)
  const [showAllSignals, setShowAllSignals] = useState(false)
  const [showAllActivity, setShowAllActivity] = useState(false)
  const [sectionFeedbackByPath, setSectionFeedbackByPath] = useState({})
  const [selectedOutputTypeKey, setSelectedOutputTypeKey] = useState('')
  const [exportingOutputAssetKey, setExportingOutputAssetKey] = useState('')
  const [pendingRuntimeAction, setPendingRuntimeAction] = useState(null)
  const [revisionDialogOpen, setRevisionDialogOpen] = useState(false)
  const [revisionReason, setRevisionReason] = useState('')
  const hasAutoSelectedInitialSection = useRef(false)
  const reviewingEvidenceObjectIdRef = useRef('')
  const reviewingSectionEvidenceObjectIdRef = useRef('')
  const coherentSectionsRef = useRef({ runtimeInstanceId: '', sections: EMPTY_ARRAY })

  const renderer = getRendererPayload(rendererResponse)
  const outputLab = getOutputLabPayload(outputLabResponse)
  const outputLabError = outputLabQueryError ? normalizeError(outputLabQueryError) : null
  const truthQuality = getTruthQualityPayload(truthQualityResponse)
  const truthQualityError = truthQualityQueryError ? normalizeError(truthQualityQueryError) : null
  const truthQualityLoading = isLoadingTruthQuality || isFetchingTruthQuality
  const outputLabDefinitions = Array.isArray(outputLab?.definitions) ? outputLab.definitions : EMPTY_ARRAY
  const runtimeInstance = renderer?.runtimeInstance ?? {}
  const runtimeStateRefreshInFlight = isFetchingRuntimeStateBootstrap
    || isFetching
    || isFetchingRuntimeStateSection
  const runtimeStateComposition = composeRuntimeSections({
    renderer,
    bootstrap: runtimeStateBootstrap,
  })
  const rendererSections = runtimeStateComposition.sections
  const composedSections = runtimeStateSection
    ? rendererSections.map((section) => {
        const sectionKey = normalizeRuntimeStateSectionKey(section?.sectionKey || section?.key)
        const runtimeStateSectionKey = normalizeRuntimeStateSectionKey(runtimeStateSection.sectionKey)
        if (sectionKey !== runtimeStateSectionKey) return section
        return {
          ...section,
          ...runtimeStateSection.sectionDetail,
          value: runtimeStateSection.sectionDetail.input,
          key: section.key,
          sectionKey: section.sectionKey || section.key,
          runtimePath: section.runtimePath,
        }
      })
    : rendererSections
  if (coherentSectionsRef.current.runtimeInstanceId !== runtimeInstanceId) {
    coherentSectionsRef.current = { runtimeInstanceId, sections: EMPTY_ARRAY }
  }
  const sectionProjectionCoherent = !selectedRuntimeStateSectionKey || Boolean(runtimeStateSection)
  const currentProjectionCoherent = !runtimeStateComposition.error
    && sectionProjectionCoherent
    && composedSections.length > 0
  if (currentProjectionCoherent) {
    coherentSectionsRef.current = { runtimeInstanceId, sections: composedSections }
  }
  const sections = runtimeStateRefreshInFlight
    && !currentProjectionCoherent
    && coherentSectionsRef.current.sections.length > 0
    ? coherentSectionsRef.current.sections
    : composedSections
  const actions = Array.isArray(renderer?.actions) ? renderer.actions : EMPTY_ARRAY
  const sectionActionByKey = actions.reduce((acc, action) => {
    const actionKey = getRuntimeActionKey(action)
    if (SECTION_ACTION_KEY_SET.has(actionKey)) {
      acc[actionKey] = action
    }
    return acc
  }, {})
  const discoveryActionByKey = actions.reduce((acc, action) => {
    const actionKey = getRuntimeActionKey(action)
    if (DISCOVERY_ACTION_KEY_SET.has(actionKey)) {
      acc[actionKey] = action
    }
    return acc
  }, {})
  const sidePanelActions = actions.filter((action) =>
    getRuntimeActionKey(action) !== 'SAVE'
    && !SECTION_ACTION_KEY_SET.has(getRuntimeActionKey(action))
    && !DISCOVERY_ACTION_KEY_SET.has(getRuntimeActionKey(action)),
  )
  const homeLifecycleActions = sidePanelActions.filter(action => [
    'RUN_VALIDATION', 'MARK_READY', 'SUBMIT_FOR_REVIEW', 'APPROVE', 'PUBLISH', 'LOCK_RECORD',
  ].includes(getRuntimeActionKey(action)))
  const signals = Array.isArray(renderer?.signals) ? renderer.signals : EMPTY_ARRAY
  const signalItems = signals.filter((signal) => getSignalSummary(signal))
  const visibleSignalItems = showAllSignals
    ? signalItems
    : signalItems.slice(0, SIGNAL_PREVIEW_LIMIT)
  const activity = Array.isArray(renderer?.activity) ? renderer.activity : EMPTY_ARRAY
  const activityEvents = activity.filter((event) => getActivitySummary(event))
  const activityDisplayEvents = buildActivityDisplayEvents(activityEvents)
  const visibleActivityEvents = showAllActivity
    ? activityDisplayEvents
    : activityDisplayEvents.slice(0, ACTIVITY_PREVIEW_LIMIT)
  const discovery = getDiscoveryProjection(renderer)
  const discoveryState = getDiscoveryState(renderer)
  const lifecycleStage = normalizeRuntimeActionToken(renderer?.lifecycle?.stage)
  const isRuntimeLifecycleImmutable = IMMUTABLE_RUNTIME_LIFECYCLE_STAGES.has(lifecycleStage)
  const isRuntimeLockedForInspection = Boolean(
    renderer?.lock?.locked
    || runtimeInstance?.lockedAt
    || normalizeRuntimeActionToken(renderer?.lock?.state) === 'LOCKED'
    || normalizeRuntimeActionToken(renderer?.lifecycle?.runtimeStatus || runtimeInstance?.status) === 'LOCKED'
    || lifecycleStage === 'LOCKED',
  )
  const inReview = lifecycleStage === 'IN_REVIEW'
    || normalizeRuntimeActionToken(renderer?.readiness?.state) === 'IN_REVIEW'
    || [renderer?.lifecycle?.executionStatus, runtimeInstance?.executionStatus]
      .some(status => normalizeRuntimeActionToken(status) === 'WAITING_APPROVAL')
    || (renderer?.readiness?.submittedForReview === true && !isRuntimeLifecycleImmutable && !isRuntimeLockedForInspection)
  const reopenAction = sidePanelActions.find(action => action.enabled && getRuntimeActionKey(action) === 'RETURN_TO_DRAFT')
  const reviewSaveNotice = inReview
    ? 'Save unavailable while this version is in review.' + (reopenAction
      ? ' To edit, use “' + getRuntimeActionLabel(reopenAction, 'Return to Draft') + '” first.'
      : '')
    : ''
  const fileScope = { runtimeInstanceId, customerId, tenantId, sessionRevision: getSessionRevision() }
  const policyRead = useGetDocumentUploadPolicyQuery(fileScope, { skip: !isWorkbench || !runtimeStateScopeReady || !runtimeInstanceId || isRuntimeLockedForInspection || isRuntimeLifecycleImmutable })
  const workbenchUpload = { ...fileScope, basis: runtimeInstance?.updatedAt, policy: readDocumentUploadPolicy(policyRead), policyRead }
  const discoveryMutationDisabledReason = isRuntimeLockedForInspection
    ? LOCKED_RUNTIME_INSPECTION_REASON
    : isRuntimeLifecycleImmutable
      ? IMMUTABLE_RUNTIME_DISCOVERY_REASON
      : ''
  const {
    data: runtimeStateEvidenceResponse,
    isLoading: isLoadingRuntimeStateEvidence,
    isFetching: isFetchingRuntimeStateEvidence,
    error: runtimeStateEvidenceQueryError,
  } = useGetRuntimeStateEvidenceQuery(
    {
      runtimeInstanceId,
      page: runtimeStateEvidencePage,
      pageSize: 50,
      customerId,
      tenantId,
    },
    {
      skip: !isWorkbench
        || !runtimeInstanceId
        || !runtimeStateScopeReady
        || activeWorkspaceKey !== DISCOVERY_NAV_KEY,
    },
  )
  const runtimeStateEvidencePagePayload = getRuntimeStateEvidencePagePayload(runtimeStateEvidenceResponse)
  const runtimeStateEvidenceEnabled = isWorkbench && activeWorkspaceKey === DISCOVERY_NAV_KEY
  const runtimeStateEvidenceLoading = runtimeStateEvidenceEnabled
    && (isLoadingRuntimeStateEvidence || isFetchingRuntimeStateEvidence)
  const evidenceDetail = runtimeStateEvidencePagePayload
  const evidenceDetailLoading = runtimeStateEvidenceLoading
  const evidenceDetailError = runtimeStateEvidenceQueryError
    ? normalizeError(runtimeStateEvidenceQueryError)
    : runtimeStateEvidenceEnabled
      && runtimeStateEvidenceResponse
      && !runtimeStateEvidenceLoading
      && !runtimeStateEvidencePagePayload
      ? { message: 'Runtime State V2 evidence response is invalid.' }
      : null
  const configWarnings = Array.isArray(renderer?.diagnostics?.configWarnings)
    ? renderer.diagnostics.configWarnings
    : EMPTY_ARRAY
  const configWarningGroups = buildWarningGroups(configWarnings)
  const warningDetailsAvailable = configWarningGroups.some((warningGroup) => warningGroup.messages.length > 0)
  const warningDisclosureAvailable =
    configWarningGroups.length > WARNING_PREVIEW_LIMIT || warningDetailsAvailable
  const visibleConfigWarningGroups = showWarningDetails
    ? configWarningGroups
    : configWarningGroups.slice(0, WARNING_PREVIEW_LIMIT)
  const showRuntimePaths = String(renderer?.diagnostics?.runtimePathVisibility ?? '').trim().toUpperCase() === 'VISIBLE'
  const appError = currentReadRecovery?.error || runtimeStateBootstrapError
    || (!runtimeStateRefreshInFlight ? runtimeStateSectionError : null)
    || (!runtimeStateRefreshInFlight ? runtimeStateComposition.error : null)
    || (error ? normalizeError(error) : null)
  const appErrorContext = currentReadRecovery?.error ? 'runtime-workspace-read-refresh' : runtimeStateBootstrapError
    ? 'runtime-workspace-bootstrap'
    : runtimeStateSectionError
      ? 'runtime-workspace-section-detail'
      : runtimeStateComposition.error
        ? 'runtime-workspace-state-composition'
        : 'runtime-workspace-renderer'
  const workspaceLoading = !runtimeStateScopeReady
    || currentReadRecovery?.pending
    || isLoadingRuntimeStateBootstrap
    || (runtimeStateBootstrapReady && isLoading)
    || isLoadingRuntimeStateSection
  const pendingRuntimeActionConfig = pendingRuntimeAction?.actionKey
    ? findRuntimeActionByKey(actions, pendingRuntimeAction.actionKey)
    : null
  const pendingRuntimeActionEnabled = Boolean(pendingRuntimeActionConfig?.enabled
    && pendingRuntimeAction?.scopeKey === acquisitionScopeKey
    && pendingRuntimeAction?.expectedUpdatedAt === runtimeInstance?.updatedAt)

  useEffect(() => {
    if (!pendingRuntimeAction?.actionKey) return
    if (!pendingRuntimeActionConfig || !pendingRuntimeActionEnabled) {
      setPendingRuntimeAction(null)
    }
  }, [pendingRuntimeAction?.actionKey, pendingRuntimeActionConfig, pendingRuntimeActionEnabled])

  const runtimeDisplayId = getRuntimeInstanceDisplayId(
    runtimeInstance,
    runtimeInstance?.runtimeType ?? 'VALUE_NARRATIVE',
  )
  const runtimeHeaderContext = String(runtimeInstance?.name ?? '').trim() || runtimeDisplayId || 'this runtime'
  const routeRuntimeId = String(runtimeInstanceId ?? '').trim()
  const rendererRuntimeIds = [
    renderer?.runtimeInstance?.id,
    renderer?.runtimeInstance?.runtimeInstanceId,
    renderer?.runtimeInstance?.runtimeInstanceKey,
    renderer?.runtimeInstance?.key,
  ].map((value) => String(value ?? '').trim()).filter(Boolean)
  const contextRenderer = routeRuntimeId && rendererRuntimeIds.includes(routeRuntimeId) ? renderer : null
  const contextRuntimeInstance = contextRenderer?.runtimeInstance ?? null
  const hasCurrentWriteMarker = Boolean(contextRuntimeInstance?.updatedAt)
    && !runtimeStateRefreshInFlight && !workspaceLoading && !appError
  const controlledNativeId = controlledOutcomeRuntimeId(contextRuntimeInstance?.runtimeInstanceKey || routeRuntimeId)
  const controlledRunRead = useGetRuntimeSyntheticOutcomeRunQuery(
    { runtimeInstanceId: controlledNativeId, customerId, tenantId, sessionRevision: getSessionRevision() },
    { skip: isWorkbench || !controlledNativeId || !runtimeStateScopeReady || !contextRenderer || Boolean(appError), refetchOnMountOrArgChange: true },
  )
  const controlledRun = controlledNativeId ? readControlledOutcome({
    response: controlledRunRead.currentData, runtimeInstanceId: controlledNativeId, customerId, tenantId,
    stateVersion: contextRuntimeInstance?.stateVersion,
    loading: controlledRunRead.isFetching || controlledRunRead.isLoading || isFetching,
    error: controlledRunRead.error || appError,
  }) : undefined
  const homeCompletionRead = useGetReviewCompletionQuery(
    { runtimeInstanceId, customerId, tenantId, sessionRevision: getSessionRevision() },
    { skip: isWorkbench || !runtimeStateScopeReady || !runtimeStateBootstrapReady
      || !contextRenderer || Boolean(appError), refetchOnMountOrArgChange: true },
  )
  const homeInventoryRead = useGetRuntimeStateEvidenceInventoryQuery(
    { runtimeInstanceId, customerId, tenantId, sessionRevision: getSessionRevision() },
    { skip: isWorkbench || !runtimeStateScopeReady || !runtimeStateBootstrapReady
      || !contextRenderer || Boolean(appError), refetchOnMountOrArgChange: true },
  )
  const homeInventory = readEvidenceInventory({
    response: homeInventoryRead.currentData,
    scope: { runtimeInstanceId, customerId, tenantId },
    stateVersion: contextRuntimeInstance?.stateVersion,
    loading: homeInventoryRead.isFetching || homeInventoryRead.isLoading
      || isFetching || isFetchingRuntimeStateBootstrap || workspaceLoading,
    error: homeInventoryRead.error || appError,
  })
  const contextPackageName = String(
    contextRenderer?.package?.packageName ?? contextRuntimeInstance?.packageName ?? '',
  ).trim()
  const contextPackageKey = String(
    contextRenderer?.package?.packageKey ?? contextRuntimeInstance?.packageKey ?? '',
  ).trim()
  const contextPackageVersion = String(
    contextRenderer?.package?.frameworkVersion ?? contextRuntimeInstance?.packageVersion ?? '',
  ).trim()
  const contextRuntimeType = String(contextRuntimeInstance?.runtimeType ?? '').trim()
  const contextSections = contextRenderer && !runtimeStateComposition.error
    ? composedSections
    : EMPTY_ARRAY
  const contextSectionsAvailable = Boolean(contextRenderer)
    && !runtimeStateComposition.error
    && contextSections.length > 0
  const contextReadiness = contextRenderer?.readiness ?? null
  const contextRequiredSections = contextSections.filter((section) => section?.required)
  const { ready: contextReadyCount, required: contextRequiredCount } = getReadySectionCounts(contextReadiness)
  const hasContextSectionCounts = contextReadyCount !== null
    && contextRequiredCount !== null
    && contextRequiredCount > 0
    && contextReadyCount <= contextRequiredCount
  const contextDiscovery = getDiscoveryProjection(contextRenderer)
  const explicitContextEvidenceState = String(
    contextDiscovery?.state?.status ?? contextDiscovery?.status ?? '',
  ).trim()
  const contextEvidenceState = contextDiscovery?.accepted === true
    ? 'ACCEPTED'
    : contextDiscovery?.accepted === false && !explicitContextEvidenceState
      ? 'NOT_ACCEPTED'
      : explicitContextEvidenceState
  const contextStatusItems = [
    contextRuntimeInstance?.status || contextRenderer?.lifecycle?.runtimeStatus
      ? {
          key: 'workspace',
          label: `Workspace ${formatRuntimeTokenLabel(
            contextRuntimeInstance?.status ?? contextRenderer?.lifecycle?.runtimeStatus,
          )}`,
          variant: getRuntimeStatusVariant(
            contextRuntimeInstance?.status ?? contextRenderer?.lifecycle?.runtimeStatus,
          ),
        }
      : null,
    contextReadiness?.state && {
      key: 'readiness',
      label: 'Readiness ' + formatRuntimeTokenLabel(contextReadiness.state),
      variant: getTokenStatusVariant(contextReadiness.state),
    },
    contextRenderer?.lifecycle?.executionStatus && {
      key: 'execution',
      label: 'Execution ' + formatRuntimeTokenLabel(contextRenderer.lifecycle.executionStatus),
      variant: getTokenStatusVariant(contextRenderer.lifecycle.executionStatus),
    },
    contextRenderer?.validation?.state
      ? {
          key: 'validation',
          label: `Validation ${formatRuntimeTokenLabel(contextRenderer.validation.state)}`,
          variant: getTokenStatusVariant(contextRenderer.validation.state),
        }
      : null,
    contextEvidenceState
      ? {
          key: 'evidence',
          label: `Evidence ${formatRuntimeTokenLabel(contextEvidenceState)}`,
          variant: contextEvidenceState === 'ACCEPTED'
            ? 'success'
            : getTokenStatusVariant(contextEvidenceState),
        }
      : null,
    hasContextSectionCounts
      ? {
          key: 'sections',
          label: `${contextReadyCount} Sections Ready`,
          variant: contextReadyCount === contextRequiredCount ? 'success' : 'neutral',
        }
      : null,
  ].filter(Boolean)
  const validationState = renderer?.validation?.state ?? 'UNKNOWN'
  const actionGateStatus = getRuntimeActionGateStatus(validationState)
  const sectionTruthState = isRuntimeLockedForInspection
    ? 'SECTION_TRUTH_LOCKED'
    : renderer?.readiness?.sectionTruth?.state ?? 'SECTION_TRUTH_NOT_CONFIGURED'
  const publishSnapshot = renderer?.publish?.snapshot || {}
  const lockSnapshot = renderer?.lock?.snapshot || {}
  const replayAnchor = renderer?.lock?.replayAnchor || renderer?.lock?.anchor || {}
  const outputEligibility = renderer?.lock?.outputEligibility || renderer?.publish?.outputEligibility || {}
  const revisionProjection = renderer?.revision || {}
  const createRevisionProjection = revisionProjection?.createRevision || {}
  const revisionLineage = Array.isArray(revisionProjection?.lineage) ? revisionProjection.lineage : EMPTY_ARRAY
  const selectedCurrentRevision = revisionLineage.find((item) => {
    const relationship = String(item?.relationship ?? '').trim().toUpperCase()
    const matchesRoute = Boolean(routeRuntimeId) && [item?.runtimeInstanceId, item?.runtimeInstanceKey]
      .some((value) => String(value ?? '').trim() === routeRuntimeId)
    const revisionNumber = item?.revisionNumber
    return relationship === 'CURRENT'
      && matchesRoute
      && Number.isSafeInteger(revisionNumber)
      && revisionNumber > 0
  }) || null
  const createRevisionDisabledReason = String(createRevisionProjection.disabledReason || '').trim()
  const canCreateRevision = Boolean(createRevisionProjection.enabled)
  const createRevisionExpectedUpdatedAt = createRevisionProjection.expectedUpdatedAt || runtimeInstance?.updatedAt || ''
  const hasRevisionContract = Boolean(revisionProjection?.contractVersion)
  const contextRevisionLineage = Array.isArray(contextRenderer?.revision?.lineage)
    ? contextRenderer.revision.lineage
    : EMPTY_ARRAY
  const contextCurrentRevisionRows = contextRevisionLineage.filter((item) => {
    const relationship = String(item?.relationship ?? '').trim().toUpperCase()
    const matchesRoute = Boolean(routeRuntimeId) && [item?.runtimeInstanceId, item?.runtimeInstanceKey]
      .some((value) => String(value ?? '').trim() === routeRuntimeId)
    return relationship === 'CURRENT'
      && matchesRoute
      && Number.isSafeInteger(item?.revisionNumber)
      && item.revisionNumber > 0
  })
  const contextCurrentRevision = contextCurrentRevisionRows.length === 1
    ? contextCurrentRevisionRows[0]
    : null
  const workspaceRuntimeInstanceId = String(
    contextRenderer?.revision?.rootRuntimeInstanceKey
      ?? contextRenderer?.revision?.rootRuntimeId
      ?? '',
  ).trim()
  const selectedRevisionId = String(
    contextCurrentRevision?.runtimeInstanceKey
      ?? contextCurrentRevision?.runtimeInstanceId
      ?? '',
  ).trim()
  const selectedWorkspaceContextKey = JSON.stringify([
    customerId,
    tenantId,
    workspaceRuntimeInstanceId,
    selectedRevisionId,
  ])
  const contextDiscoveryHealth = contextDiscovery?.discoveryHealth
    && typeof contextDiscovery.discoveryHealth === 'object'
    && !Array.isArray(contextDiscovery.discoveryHealth)
    ? contextDiscovery.discoveryHealth
    : {}
  const advisorRecommendation = buildAdvisorRecommendation({
    discoveryHealth: contextDiscoveryHealth,
    acceptedSectionCount: contextReadyCount,
    requiredSectionCount: contextRequiredCount,
    requiredSections: contextRequiredSections,
  })
  const journeyReview = getWorkspaceJourneyCompletion({
    response: homeCompletionRead.currentData, runtime: contextRuntimeInstance,
    scope: { runtimeInstanceId, customerId, tenantId }, discovery: contextDiscovery,
    loading: homeCompletionRead.isFetching || homeCompletionRead.isLoading
      || isFetching || isFetchingRuntimeStateBootstrap || workspaceLoading,
    error: homeCompletionRead.error || appError,
  })
  const journeyLocked = Boolean(contextRenderer?.lock?.locked)
  const journeyAcquireStatus = contextDiscovery?.evidenceReady === true || contextDiscovery?.accepted === true
    ? 'Complete'
    : typeof contextDiscovery?.evidenceReady === 'boolean' || typeof contextDiscovery?.accepted === 'boolean'
      ? 'Not ready'
      : 'Unavailable'
  const workspaceJourneyItems = [
    {
      key: 'acquire',
      label: 'Acquire',
      status: journeyAcquireStatus,
      state: journeyAcquireStatus === 'Complete' ? 'complete' : journeyAcquireStatus === 'Not ready' ? 'attention' : 'unknown',
      description: 'Gather and process customer context and source material.',
      to: getExecutionWorkspaceDestinationHref('intelligence', workspaceRuntimeInstanceId, selectedRevisionId),
    },
    {
      key: 'review',
      label: 'Review',
      status: journeyReview.status,
      detail: journeyReview.detail,
      state: journeyReview.state,
      description: 'Inspect provenance and resolve evidence or quality findings.',
      to: getExecutionWorkspaceDestinationHref('quality', workspaceRuntimeInstanceId, selectedRevisionId),
    },
    {
      key: 'understand',
      label: 'Understand',
      status: contextReadyCount !== null && contextRequiredCount !== null
        ? contextReadyCount + ' of ' + contextRequiredCount + ' ready'
        : 'Unavailable',
      state: contextReadyCount === null || contextRequiredCount === null
        ? 'unknown'
        : contextReadyCount === contextRequiredCount
          ? 'complete'
          : contextReadyCount > 0 ? 'active' : 'attention',
      description: 'Generate, review and accept framework-defined business understanding.',
      to: getExecutionWorkspaceDestinationHref('structure', workspaceRuntimeInstanceId, selectedRevisionId),
    },
    {
      key: 'create',
      label: 'Create',
      status: controlledRun ? controlledRun.status : journeyLocked ? 'Check draft readiness' : 'Unavailable',
      detail: controlledRun ? 'Controlled synthetic run only; open its native stage receipts.' : journeyLocked ? 'Workspace locked; draft and ARL readiness are checked in Outcome Studio.' : '',
      state: controlledRun ? controlledRun.variant === 'success' ? 'complete' : controlledRun.variant === 'error' ? 'attention' : 'available' : journeyLocked ? 'available' : 'unknown',
      description: 'Produce customer outcomes using the governed workspace context.',
      to: getExecutionWorkspaceDestinationHref('outcome-studio', workspaceRuntimeInstanceId, selectedRevisionId),
    },
    {
      key: 'publish',
      label: 'Publish',
      status: controlledRun ? 'Customer outputs prohibited' : journeyLocked ? 'Check final assets' : 'Unavailable',
      detail: controlledRun ? 'Synthetic test receipts cannot be promoted or published as customer outputs.' : journeyLocked ? 'Runtime lock is complete. Final asset review and publication are separate.' : '',
      state: journeyLocked ? 'available' : 'unknown',
      description: 'Approve and publish controlled customer-ready assets.',
      to: getExecutionWorkspaceDestinationHref('outcome-studio', workspaceRuntimeInstanceId, selectedRevisionId),
    },
  ]
  const getContextAdjacentRevision = (relationship, expectedNumber) => {
    if (!contextCurrentRevision) return null
    const rows = contextRevisionLineage.filter((item) => {
      const routeId = String(item?.runtimeInstanceKey || item?.runtimeInstanceId || '').trim()
      return String(item?.relationship ?? '').trim().toUpperCase() === relationship
        && Number.isSafeInteger(item?.revisionNumber)
        && item.revisionNumber === expectedNumber
        && Boolean(routeId)
        && routeId !== routeRuntimeId
    })
    return rows.length === 1 ? rows[0] : null
  }
  const contextPreviousRevision = contextCurrentRevision
    ? getContextAdjacentRevision('PARENT', contextCurrentRevision.revisionNumber - 1)
    : null
  const contextNextRevision = contextCurrentRevision
    ? getContextAdjacentRevision('CHILD', contextCurrentRevision.revisionNumber + 1)
    : null
  const contextCanCreateRevision = Boolean(contextRenderer?.revision?.createRevision?.enabled)
  const hasRuntimeActionCommands = sidePanelActions.length > 0 || hasRevisionContract
  const hasCertifiedTruthState = Boolean(
    renderer?.publish?.published
    || renderer?.lock?.locked
    || publishSnapshot.snapshotId
    || lockSnapshot.snapshotId
    || replayAnchor.replayAnchorId,
  )
  const hasTruthCertificationState = Boolean(
    hasCertifiedTruthState
    || truthQuality
    || truthQualityLoading
    || truthQualityError,
  )
  const matchedActiveSectionIndex = sections.findIndex((section) =>
    normalizeRuntimeStateSectionKey(section?.sectionKey || section?.key)
      === normalizedActiveWorkspaceKey,
  )
  const activeSectionIndex = matchedActiveSectionIndex >= 0 ? matchedActiveSectionIndex : 0
  const activeSection = isRuntimeWorkspaceKey(normalizedActiveWorkspaceKey, DISCOVERY_NAV_KEY)
    || isRuntimeWorkspaceKey(normalizedActiveWorkspaceKey, OUTPUT_LAB_NAV_KEY)
    ? null
    : matchedActiveSectionIndex >= 0 ? sections[matchedActiveSectionIndex] : null
  const activeSectionIntelligence = activeSection ? getSectionIntelligence(activeSection) : null

  useEffect(() => {
    if (workspaceLoading || runtimeStateRefreshInFlight) return
    if (
      isRuntimeWorkspaceKey(normalizedActiveWorkspaceKey, DISCOVERY_NAV_KEY)
      || isRuntimeWorkspaceKey(normalizedActiveWorkspaceKey, OUTPUT_LAB_NAV_KEY)
    ) return
    const hasActiveSection = sections.some((section) =>
      normalizeRuntimeStateSectionKey(section?.sectionKey || section?.key)
        === normalizedActiveWorkspaceKey,
    )
    if (!hasActiveSection) {
      setActiveWorkspaceKey(DISCOVERY_NAV_KEY)
    }
  }, [normalizedActiveWorkspaceKey, runtimeStateRefreshInFlight, sections, workspaceLoading])

  useEffect(() => {
    if (!isWorkbench || hasAutoSelectedInitialSection.current) return
    if (isRuntimeWorkspaceKey(activeWorkspaceKey, OUTPUT_LAB_NAV_KEY)) return
    if (activeWorkspaceKey !== DISCOVERY_NAV_KEY) {
      hasAutoSelectedInitialSection.current = true
      return
    }

    const firstSectionKey = sections[0]?.sectionKey || sections[0]?.key
    if (firstSectionKey && sections.length > 1 && discovery?.accepted === true) {
      hasAutoSelectedInitialSection.current = true
      setActiveWorkspaceKey(firstSectionKey)
    }
  }, [activeWorkspaceKey, discovery?.accepted, discoveryState, isWorkbench, sections])

  useEffect(() => {
    if (selectedOutputTypeKey) return
    const firstOutputTypeKey = outputLabDefinitions[0]?.outputTypeKey
    if (firstOutputTypeKey) {
      setSelectedOutputTypeKey(firstOutputTypeKey)
    }
  }, [outputLabDefinitions, selectedOutputTypeKey])

  const handleToggleEvidenceSources = () => {
    if (!showEvidenceSources) setRuntimeStateEvidencePage(1)
    setShowEvidenceSources((current) => !current)
  }

  const handleBack = () => {
    navigate(getRuntimeWorkspaceBackTarget(location.state))
  }

  const handleOpenOutcomeStudio = () => {
    navigate(getOutcomeStudioRoute(runtimeInstanceId), {
      state: {
        from: location.pathname,
        returnState: {
          ...location.state,
          runtimeWorkspace: { activeWorkspaceKey },
        },
      },
    })
  }

  const setSectionFeedback = (runtimePath, feedback) => {
    setSectionFeedbackByPath((current) => ({
      ...current,
      [JSON.stringify([acquisitionScopeKey, runtimePath])]: feedback,
    }))
  }

  const runTrackedAcquisition = async (operation, check = false, transfer) => {
    const tracker = acquisitionTrackerRef.current
    if (!tracker || tracker.sessionRevision !== getSessionRevision()) return false
    const attempt = tracker.begin(operation, check)
    if (!attempt) {
      setDiscoveryFeedback({ variant: 'error', message: tracker.pending
        ? 'An acquisition request is already pending. Check the original request before submitting changed inputs.'
        : 'Refresh the current revision before starting another acquisition.' })
      return false
    }
    const isCurrent = () => acquisitionMountedRef.current
      && acquisitionTrackerRef.current === tracker && tracker.sessionRevision === getSessionRevision()
    setSavingDiscovery(true)
    setExecutingActionKey(attempt.operation.actionKey || '')
    setDiscoveryFeedback(null)
    let run
    try {
      const original = attempt.operation
      let response
      try {
        if (attempt.checking) {
          const acquisitionRun = await readOriginalAcquisitionRun({ scope: tracker.scope, sessionRevision: tracker.sessionRevision,
            requestKey: original.body.requestKey, findRuns, getRun, owns: isCurrent })
          response = { data: { acquisitionRun } }
        } else {
          const args = { ...tracker.scope, disableAuthReplay: true, body: original.body }
          if (transfer) transfer.sent = true
          response = await (original.actionKey ? executeRuntimeAction({ ...args, actionKey: original.actionKey }) : updateRuntimeDiscoveryInputs(args)).unwrap()
        }
        run = tracker.settle(attempt, response)
      } catch (error) {
        if (transfer && documentCommandRefused(error)) {
          transfer.refused = true; tracker.refuse(attempt)
          if (isCurrent()) setDiscoveryFeedback({ variant: 'error', message: formatIntelligenceHubEvidenceError(error) })
          return false
        }
        run = attempt.checking ? null : tracker.settle(attempt, error, true)
        if (isCurrent() && !run) setDiscoveryFeedback({ variant: 'error',
          message: formatIntelligenceHubEvidenceError(error) + ' Original acquisition outcome remains unconfirmed. Check the original request; changed inputs have not been submitted.' })
      }
      if (!isCurrent()) return false
      if (!run || !['SUCCEEDED', 'PARTIALLY_SUCCEEDED', 'FAILED'].includes(run.status)) {
        if (response || run) setDiscoveryFeedback({ variant: 'error', message: 'Original acquisition outcome remains unconfirmed. Check the original request; changed inputs have not been submitted.' })
        return false
      }
      setDiscoveryFeedback({ variant: run.status === 'SUCCEEDED' ? 'success' : 'warning',
        message: acquisitionRunLabel(run) + (attempt.checking ? '. Original request checked; current changes were not submitted.' : '.') })
      if (run.canonicalSaved) {
        try {
          const refreshed = await refetch()
          if (refreshed?.error) throw new Error('Current projection unavailable')
        } catch {
          if (isCurrent()) setDiscoveryFeedback({ variant: 'warning', message: acquisitionRunLabel(run) + '. Current projection could not be refreshed; refresh before starting another acquisition.' })
        }
      }
      return isCurrent() && !attempt.checking && run.canonicalSaved === true
    } finally {
      tracker.release(attempt)
      if (isCurrent()) {
        setSavingDiscovery(false)
        setExecutingActionKey('')
        renderAcquisitionTransport(value => value + 1)
      }
    }
  }

  const handleRefreshDiscoveryEvidence = async ({ acquisitionProfile, documentSources, transfer, inputs }) => {
    if (acquisitionTrackerRef.current?.pending) {
      setDiscoveryFeedback({ variant: 'error', message: 'Check the original acquisition request before submitting changed inputs.' })
      return false
    }
    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      setDiscoveryFeedback({ variant: 'error', message: 'Runtime projection is missing its concurrency marker. Refresh and try again.' })
      return false
    }
    const currentDiscovery = getDiscoveryProjection(renderer)
    const hasCurrentEvidence = currentDiscovery?.evidenceReady === true || currentDiscovery?.state?.evidenceReady === true
    const actionKey = hasCurrentEvidence ? DISCOVERY_ACTION_KEYS.REFRESH_EVIDENCE_PACK : DISCOVERY_ACTION_KEYS.BUILD_EVIDENCE_PACK
    const discoveryAction = discoveryActionByKey[actionKey] || discoveryActionByKey[DISCOVERY_ACTION_KEYS.SAVE_DISCOVERY_INPUTS] || null
    if (discoveryAction && !discoveryAction.enabled) {
      setDiscoveryFeedback({ variant: 'error', message: discoveryAction.disabledReason || INTELLIGENCE_HUB_EVIDENCE_LABEL + ' action is currently unavailable.' })
      return false
    }
    return runTrackedAcquisition({
      actionKey: discoveryAction ? normalizeRuntimeActionToken(discoveryAction.governedAction || discoveryAction.actionKey) : null,
      body: { acquisitionProfile, ...(documentSources ? { documentSources } : {}), inputs, expectedUpdatedAt },
    }, false, transfer)
  }

  const handleAcceptDiscovery = async () => {
    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      setDiscoveryFeedback({
        variant: 'error',
        message: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
      })
      return false
    }

    setSavingDiscovery(true)
    setDiscoveryFeedback(null)

    try {
      const discoveryAction = discoveryActionByKey[DISCOVERY_ACTION_KEYS.ACCEPT_EVIDENCE] || null
      if (discoveryAction) {
        if (!discoveryAction.enabled) {
          throw new Error(discoveryAction.disabledReason || 'Evidence acceptance is currently unavailable.')
        }
        const resolvedActionKey = normalizeRuntimeActionToken(discoveryAction.governedAction || discoveryAction.actionKey)
        setExecutingActionKey(resolvedActionKey)
        await executeRuntimeAction({
          runtimeInstanceId,
          customerId,
          tenantId,
          actionKey: resolvedActionKey,
          body: {
            expectedUpdatedAt,
          },
        }).unwrap()
      } else {
        await acceptRuntimeDiscovery({
          runtimeInstanceId,
          body: {
            expectedUpdatedAt,
          },
        }).unwrap()
      }
      setDiscoveryFeedback({
        variant: 'success',
        message: `${INTELLIGENCE_HUB_LABEL} accepted.`,
      })
      await refetch()
      return true
    } catch (discoveryError) {
      const normalizedError = normalizeError(discoveryError)
      setDiscoveryFeedback({
        variant: 'error',
        message: normalizedError.message,
      })
      return false
    } finally {
      setSavingDiscovery(false)
      setExecutingActionKey('')
    }
  }

  const handleResetDiscovery = async () => {
    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      setDiscoveryFeedback({
        variant: 'error',
        message: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
      })
      return false
    }

    setSavingDiscovery(true)
    setDiscoveryFeedback(null)
    setShowEvidenceSources(false)
    setRuntimeStateEvidencePage(1)

    try {
      await resetRuntimeDiscovery({
        runtimeInstanceId,
        body: {
          confirmReset: true,
          expectedUpdatedAt,
          reason: 'USER_REQUESTED_DISCOVERY_RESET',
        },
      }).unwrap()
      setDiscoveryFeedback({
        variant: 'success',
        message: `${INTELLIGENCE_HUB_LABEL} cleared. Enter new ${INTELLIGENCE_HUB_LABEL} data to build a fresh evidence pack.`,
      })
      setActiveWorkspaceKey(DISCOVERY_NAV_KEY)
      await refetch()
      return true
    } catch (discoveryError) {
      const normalizedError = normalizeError(discoveryError)
      setDiscoveryFeedback({
        variant: 'error',
        message: normalizedError.message,
      })
      return false
    } finally {
      setSavingDiscovery(false)
    }
  }

  const handleReviewEvidenceObject = async ({ evidenceObjectId, reviewStatus }) => {
    if (reviewingEvidenceObjectIdRef.current) {
      return false
    }

    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      setDiscoveryFeedback({
        variant: 'error',
        message: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
      })
      return false
    }

    const normalizedEvidenceObjectId = String(evidenceObjectId || '').trim()
    if (!normalizedEvidenceObjectId) {
      setDiscoveryFeedback({
        variant: 'error',
        message: `${INTELLIGENCE_HUB_LABEL} evidence object is missing its review identifier.`,
      })
      return false
    }

    reviewingEvidenceObjectIdRef.current = normalizedEvidenceObjectId
    setReviewingEvidenceObjectId(normalizedEvidenceObjectId)
    setDiscoveryFeedback(null)

    try {
      await reviewRuntimeDiscoveryEvidence({
        runtimeInstanceId,
        evidenceObjectId: normalizedEvidenceObjectId,
        body: {
          reviewStatus,
          expectedUpdatedAt,
        },
      }).unwrap()
      setDiscoveryFeedback({
        variant: 'success',
        message: reviewStatus === 'REJECTED' ? 'Evidence object rejected.' : 'Evidence object accepted.',
      })
      await refetch()
      return true
    } catch (discoveryError) {
      const normalizedError = normalizeError(discoveryError)
      setDiscoveryFeedback({
        variant: 'error',
        message: normalizedError.message,
      })
      return false
    } finally {
      reviewingEvidenceObjectIdRef.current = ''
      setReviewingEvidenceObjectId('')
    }
  }

  const handleSaveSection = async ({ section, value, saveAndNext = false }) => {
    if (inReview || !hasCurrentWriteMarker) return false
    const runtimePath = section?.runtimePath
    if (!runtimePath) return false
    if (uploadingSectionEvidencePath === runtimePath) {
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: 'Wait for section evidence extraction to finish before accepting evidence.',
      })
      return false
    }
    if (clearingSectionEvidencePath === runtimePath) {
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: 'Wait for section evidence cleanup to finish before accepting evidence.',
      })
      return false
    }

    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
      })
      return false
    }

    setSavingRuntimePath(runtimePath)
    setSectionFeedback(runtimePath, null)

    try {
      const mutationResponse = await mutateRuntimeState({
        runtimeInstanceId,
        body: {
          runtimePath,
          operation: 'WRITE',
          value,
          expectedUpdatedAt,
          ...(saveAndNext ? { saveAndNext: true } : {}),
        },
      }).unwrap()
      setSectionFeedback(runtimePath, {
        variant: 'success',
        message: 'Section saved.',
      })
      await refetch()
      return mutationResponse?.data || mutationResponse || true
    } catch (mutationError) {
      const normalizedError = normalizeError(mutationError)
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: normalizedError.message,
      })
      return false
    } finally {
      setSavingRuntimePath('')
    }
  }

  const handleSaveSectionAndNext = async ({ section, value }) => {
    const mutationResult = await handleSaveSection({ section, value, saveAndNext: true })
    if (!mutationResult) return

    const serverAdvance = mutationResult?.advance
    if (serverAdvance?.requested) {
      if (serverAdvance.hasNext && serverAdvance.nextSectionKey) {
        setActiveWorkspaceKey(serverAdvance.nextSectionKey)
        return
      }
      setActiveWorkspaceKey(DISCOVERY_NAV_KEY)
      return
    }

    handleNextSection({ section })
  }

  const handleSaveSectionAndPrevious = async ({ section, value }) => {
    const mutationResult = await handleSaveSection({ section, value })
    if (!mutationResult) return

    handlePreviousSection({ section })
  }

  const handleNextSection = ({ section }) => {
    const currentIndex = sections.findIndex((candidate) =>
      (candidate?.sectionKey || candidate?.key) === (section?.sectionKey || section?.key),
    )
    const nextSection = sections[currentIndex + 1]
    if (nextSection) {
      setActiveWorkspaceKey(nextSection.sectionKey || nextSection.key)
      return
    }
    setActiveWorkspaceKey(DISCOVERY_NAV_KEY)
  }

  const handlePreviousSection = ({ section }) => {
    const currentIndex = sections.findIndex((candidate) =>
      (candidate?.sectionKey || candidate?.key) === (section?.sectionKey || section?.key),
    )
    const previousSection = sections[currentIndex - 1]
    if (previousSection) {
      setActiveWorkspaceKey(previousSection.sectionKey || previousSection.key)
      return
    }
    setActiveWorkspaceKey(DISCOVERY_NAV_KEY)
  }

  const handleAcceptSection = async ({ section }) => {
    const runtimePath = section?.runtimePath
    if (!runtimePath) return false

    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
      })
      return false
    }

    setAcceptingRuntimePath(runtimePath)
    setSectionFeedback(runtimePath, null)

    try {
      await acceptRuntimeSection({
        runtimeInstanceId,
        body: {
          runtimePath,
          sectionKey: section?.sectionKey || section?.key,
          expectedUpdatedAt,
        },
      }).unwrap()
      setSectionFeedback(runtimePath, {
        variant: 'success',
        message: 'Section accepted as governed truth.',
      })
      await refetch()
      return true
    } catch (acceptanceError) {
      const normalizedError = normalizeError(acceptanceError)
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: normalizedError.message,
      })
      return false
    } finally {
      setAcceptingRuntimePath('')
    }
  }

  const sectionUploadAttempts = useRef(new Map())
  useLayoutEffect(() => { sectionUploadAttempts.current.clear(); setSectionFeedbackByPath({}) }, [acquisitionScopeKey])
  const sectionUploadKey = section => JSON.stringify([acquisitionScopeKey, section.runtimePath])
  const currentUploadView = useRef(null)
  useLayoutEffect(() => {
    const view = { scope: acquisitionScopeKey, key: activeWorkspaceKey }
    currentUploadView.current = view
    setUploadingSectionEvidencePath('')
    return () => { if (currentUploadView.current === view) currentUploadView.current = null }
  }, [acquisitionScopeKey, activeWorkspaceKey])
  const checkSectionUpload = async section => {
    const attempt = sectionUploadAttempts.current.get(sectionUploadKey(section))
    const view = currentUploadView.current
    const owns = () => Boolean(view && currentUploadView.current === view && getSessionRevision() === attempt?.sessionRevision)
    if (!attempt || !owns()) return false
    const expected = attempt.sectionDocumentIds
    setUploadingSectionEvidencePath(section.runtimePath)
    try {
      const refreshed = await refetch()
      if (!owns()) return false
      const fresh = !refreshed?.error && getRendererPayload(refreshed?.data)
      const runtime = fresh?.runtimeInstance
      const scopeMatches = info => Boolean(info && info.id === attempt.runtimeId && info.customerId === customerId
        && info.tenantId === tenantId && info.runtimeInstanceKey === attempt.runtimeKey)
      let verified = false
      if (scopeMatches(runtime) && runtime.updatedAt && runtime.updatedAt !== attempt.beforeStamp) {
        const entry = fresh.sections?.find(row => (row.sectionKey || row.key) === attempt.sectionKey && row.runtimePath === section.runtimePath)
        let stored = entry?.sectionEvidence?.documents
        let evidence = entry?.sectionEvidence?.evidenceObjects
        if (selectedRuntimeStateSectionKey && !matchRecordedSectionUpload(attempt.references, expected, stored, evidence, attempt.sectionKey, section.runtimePath)) {
          const read = await refetchRuntimeStateSection()
          if (!owns()) return false
          const detail = !read?.error && getRuntimeStateSectionDetailPayload(read.data, { sectionKey: selectedRuntimeStateSectionKey, stateVersion: runtime.stateVersion })
          const control = read?.data?.data?.control ?? read?.data?.control
          if (scopeMatches(control) && detail?.sectionDetail?.lineage?.runtimePath === section.runtimePath) {
            stored = detail.sectionDetail.additionalEvidence?.documents; evidence = detail.sectionDetail.evidenceObjects
          }
        }
        verified = matchRecordedSectionUpload(attempt.references, expected, stored, evidence, attempt.sectionKey, section.runtimePath)
      }
      if (verified) sectionUploadAttempts.current.delete(sectionUploadKey(section))
      setSectionFeedback(section.runtimePath, { variant: verified ? 'success' : 'warning',
        message: verified ? 'Evidence extracted. Current section receipts and pending evidence verified.'
          : 'The original extraction could not be verified. Check this section again before submitting another batch.' })
      return verified
    } catch {
      if (owns()) setSectionFeedback(section.runtimePath, { variant: 'warning', message: 'The original extraction could not be verified. Check this section again.' })
      return false
    } finally { if (owns()) setUploadingSectionEvidencePath('') }
  }

  const handleUploadSectionEvidence = async ({ section, documentSources, transfer }) => {
    const runtimePath = section?.runtimePath
    const sectionKey = section?.sectionKey || section?.key
    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!runtimePath || !expectedUpdatedAt || sectionUploadAttempts.current.has(sectionUploadKey(section))) return false
    const view = currentUploadView.current
    const sessionRevision = getSessionRevision()
    const owns = () => Boolean(view && view === currentUploadView.current && sessionRevision === getSessionRevision())
    if (!owns()) return false
    const attempt = { references: documentSources, sectionDocumentIds: transfer.sectionDocumentIds, sessionRevision,
      runtimeKey: runtimeInstance.runtimeInstanceKey, runtimeId: runtimeInstance.id, sectionKey, beforeStamp: expectedUpdatedAt }
    sectionUploadAttempts.current.set(sectionUploadKey(section), attempt)
    setUploadingSectionEvidencePath(runtimePath); setSectionFeedback(runtimePath, null)
    try {
      transfer.sent = true
      const response = await updateRuntimeSectionEvidence({ runtimeInstanceId, customerId, tenantId, disableAuthReplay: true,
        body: { runtimePath, sectionKey, documentSources, expectedUpdatedAt } }).unwrap()
      if (!owns()) return false
      if (!attempt.sectionDocumentIds.length) {
        const payload = getRendererPayload(response)
        const prior = section.sectionEvidence?.documents
        if (payload?.runtimeInstance?.id === attempt.runtimeId && payload.runtimeInstance.runtimeInstanceKey === attempt.runtimeKey
          && payload.section?.sectionKey === sectionKey && payload.section.runtimePath === runtimePath && Array.isArray(prior)) {
          const added = payload.section.sectionEvidence?.documents?.filter(row => !prior.some(old => old.sectionDocumentId === row.sectionDocumentId)) || []
          if (added.length === documentSources.length && matchSectionUploadDocuments(documentSources, added.map(row => row.sectionDocumentId), added)) {
            attempt.sectionDocumentIds = added.map(row => row.sectionDocumentId)
          }
        }
      }
      return await checkSectionUpload(section)
    } catch (error) {
      transfer.refused = documentCommandRefused(error)
      if (transfer.refused) sectionUploadAttempts.current.delete(sectionUploadKey(section))
      if (owns()) setSectionFeedback(runtimePath, { variant: 'error', message: formatSectionSupportingFileError(error) })
      return false
    } finally { if (owns()) setUploadingSectionEvidencePath('') }
  }

  const handleClearSectionEvidence = async ({ section }) => {
    const runtimePath = section?.runtimePath
    if (!runtimePath) return false

    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
      })
      return false
    }

    setClearingSectionEvidencePath(runtimePath)
    setSectionFeedback(runtimePath, null)

    try {
      await clearRuntimeSectionEvidence({
        runtimeInstanceId,
        body: {
          runtimePath,
          sectionKey: section?.sectionKey || section?.key,
          confirmClear: true,
          expectedUpdatedAt,
          reason: 'USER_REQUESTED_SECTION_EVIDENCE_CLEAR',
        },
      }).unwrap()
      setSectionFeedback(runtimePath, {
        variant: 'success',
        message: 'Section evidence cleared.',
      })
      await refetch()
      return true
    } catch (clearError) {
      const normalizedError = normalizeError(clearError)
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: normalizedError.message,
      })
      return false
    } finally {
      setClearingSectionEvidencePath('')
    }
  }

  const handleReviewSectionEvidence = async ({ section, evidenceObjectId, reviewStatus }) => {
    if (reviewingSectionEvidenceObjectIdRef.current) {
      return false
    }

    const runtimePath = section?.runtimePath
    if (!runtimePath) return false

    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
      })
      return false
    }

    const normalizedEvidenceObjectId = String(evidenceObjectId || '').trim()
    if (!normalizedEvidenceObjectId) {
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: 'Section evidence object is missing its review identifier.',
      })
      return false
    }

    reviewingSectionEvidenceObjectIdRef.current = normalizedEvidenceObjectId
    setReviewingSectionEvidenceObjectId(normalizedEvidenceObjectId)
    setSectionFeedback(runtimePath, null)

    try {
      await reviewRuntimeSectionEvidence({
        runtimeInstanceId,
        evidenceObjectId: normalizedEvidenceObjectId,
        body: {
          runtimePath,
          sectionKey: section?.sectionKey || section?.key,
          reviewStatus,
          expectedUpdatedAt,
        },
      }).unwrap()
      setSectionFeedback(runtimePath, {
        variant: 'success',
        message: reviewStatus === 'REJECTED' ? 'Section evidence rejected.' : 'Section evidence accepted.',
      })
      await refetch()
      return true
    } catch (reviewError) {
      const normalizedError = normalizeError(reviewError)
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: normalizedError.message,
      })
      return false
    } finally {
      reviewingSectionEvidenceObjectIdRef.current = ''
      setReviewingSectionEvidenceObjectId('')
    }
  }

  const handleReviewAllSectionEvidence = async ({ section }) => {
    if (reviewingSectionEvidenceObjectIdRef.current) {
      return false
    }

    const runtimePath = section?.runtimePath
    if (!runtimePath) return false

    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
      })
      return false
    }

    const reviewToken = `all:${runtimePath}`
    reviewingSectionEvidenceObjectIdRef.current = reviewToken
    setReviewingSectionEvidenceObjectId(reviewToken)
    setSectionFeedback(runtimePath, null)

    try {
      await reviewAllRuntimeSectionEvidence({
        runtimeInstanceId,
        body: {
          runtimePath,
          sectionKey: section?.sectionKey || section?.key,
          reviewStatus: 'ACCEPTED',
          expectedUpdatedAt,
        },
      }).unwrap()
      setSectionFeedback(runtimePath, {
        variant: 'success',
        message: 'Pending section evidence accepted.',
      })
      await refetch()
      return true
    } catch (reviewError) {
      const normalizedError = normalizeError(reviewError)
      setSectionFeedback(runtimePath, {
        variant: 'error',
        message: normalizedError.message,
      })
      return false
    } finally {
      reviewingSectionEvidenceObjectIdRef.current = ''
      setReviewingSectionEvidenceObjectId('')
    }
  }

  const handleSelectSection = (index) => {
    const section = sections[index]
    if (!section) return
    setActiveWorkspaceKey(section.sectionKey || section.key)
  }

  const executeGovernedRuntimeAction = async (action, actionBody = {}) => {
    const actionKey = getRuntimeActionKey(action)
    if (!actionKey || !action?.enabled || executingActionKey
      || (!isWorkbench && (runtimeStateRefreshInFlight || !runtimeStateScopeReady))) return

    if ([DISCOVERY_ACTION_KEYS.SAVE_DISCOVERY_INPUTS, DISCOVERY_ACTION_KEYS.BUILD_EVIDENCE_PACK, DISCOVERY_ACTION_KEYS.REFRESH_EVIDENCE_PACK].includes(actionKey)) {
      if (acquisitionTrackerRef.current?.pending) setDiscoveryFeedback({ variant: 'error', message: 'Check the original acquisition request before submitting changed inputs.' })
      else if (runtimeInstance?.updatedAt) await runTrackedAcquisition({ actionKey, body: { expectedUpdatedAt: runtimeInstance.updatedAt, ...actionBody } })
      else setDiscoveryFeedback({ variant: 'error', message: 'Runtime projection is missing its concurrency marker. Refresh and try again.' })
      return
    }

    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      addToast({
        title: 'Action unavailable',
        description: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
        variant: 'error',
      })
      return
    }

    setExecutingActionKey(actionKey)

    try {
      await executeRuntimeAction({
        runtimeInstanceId,
        customerId,
        tenantId,
        actionKey,
        body: { expectedUpdatedAt, ...actionBody },
      }).unwrap()
      addToast({
        title: 'Action completed',
        description: action?.successMessage || 'Runtime action completed.',
        variant: 'success',
      })
      await refetch()
    } catch (actionError) {
      const normalizedError = normalizeError(actionError)
      const errorDescription = stripRequestReference(normalizedError.message)
      const requestReference = normalizedError.requestId
        ? ` Reference: ${normalizedError.requestId}`
        : ''
      addToast({
        title: 'Action failed',
        description: `${errorDescription}${requestReference}`,
        variant: 'error',
      })
    } finally {
      setExecutingActionKey('')
    }
  }

  const handleExecuteAction = async (action, actionBody = {}) => {
    const actionKey = getRuntimeActionKey(action)
    if (!actionKey || !action?.enabled || executingActionKey
      || (!isWorkbench && (runtimeStateRefreshInFlight || !runtimeStateScopeReady))) return

    const expectedUpdatedAt = runtimeInstance?.updatedAt
    if (!expectedUpdatedAt) {
      addToast({
        title: 'Action unavailable',
        description: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
        variant: 'error',
      })
      return
    }

    if (action?.requiresConfirmation) {
      setPendingRuntimeAction({ actionKey, actionBody, expectedUpdatedAt, scopeKey: acquisitionScopeKey })
      return
    }

    await executeGovernedRuntimeAction(action, actionBody)
  }

  const handleCancelRuntimeActionConfirmation = () => {
    if (executingActionKey) return
    setPendingRuntimeAction(null)
  }

  const handleConfirmRuntimeAction = async () => {
    if (!pendingRuntimeAction?.actionKey) return
    const action = findRuntimeActionByKey(actions, pendingRuntimeAction.actionKey)
    if (!action?.enabled || !pendingRuntimeActionEnabled
      || (!isWorkbench && runtimeStateRefreshInFlight)) {
      setPendingRuntimeAction(null)
      return
    }
    await executeGovernedRuntimeAction(action, pendingRuntimeAction.actionBody)
    setPendingRuntimeAction(null)
  }

  const handleOpenRevisionDialog = () => {
    if (!canCreateRevision) return
    setRevisionDialogOpen(true)
  }

  const handleCloseRevisionDialog = () => {
    if (isCreatingRuntimeRevision) return
    setRevisionDialogOpen(false)
    setRevisionReason('')
  }

  const handleCreateRevision = async () => {
    if (!canCreateRevision) return

    if (!createRevisionExpectedUpdatedAt) {
      addToast({
        title: 'Revision unavailable',
        description: 'Runtime projection is missing its concurrency marker. Refresh and try again.',
        variant: 'error',
      })
      return
    }

    try {
      const response = await createRuntimeRevision({
        runtimeInstanceId,
        body: {
          expectedUpdatedAt: createRevisionExpectedUpdatedAt,
          reason: revisionReason.trim(),
        },
      }).unwrap()
      const revisionRuntimeInstance = response?.data ?? response
      setRevisionDialogOpen(false)
      setRevisionReason('')
      addToast({
        title: 'Revision created',
        description: 'A new editable runtime draft is ready.',
        variant: 'success',
      })
      navigate(getRuntimeWorkspaceRoute(revisionRuntimeInstance))
    } catch (revisionError) {
      const normalizedError = normalizeError(revisionError)
      const requestReference = normalizedError.requestId
        ? ` Reference: ${normalizedError.requestId}`
        : ''
      addToast({
        title: 'Revision failed',
        description: `${stripRequestReference(normalizedError.message)}${requestReference}`,
        variant: 'error',
      })
    }
  }

  const handleExecuteSectionAction = async ({ action, section }) => {
    await handleExecuteAction(action, {
      runtimePath: section?.runtimePath,
      sectionKey: section?.sectionKey || section?.key,
    })
  }

  const handleGenerateOutput = async (outputTypeKey) => {
    const normalizedOutputTypeKey = String(outputTypeKey || '').trim().toUpperCase()
    if (!normalizedOutputTypeKey) {
      addToast({
        title: 'Output unavailable',
        description: 'Select an output type before generating.',
        variant: 'error',
      })
      return
    }

    try {
      const requestResponse = await createRuntimeOutputRequest({
        runtimeInstanceId,
        body: { outputTypeKey: normalizedOutputTypeKey },
      }).unwrap()
      const outputRequest = getOutputLabPayload(requestResponse)
      const outputRequestId = outputRequest?.outputRequestId
      if (!outputRequestId) {
        throw new Error('Output request was created without a request identifier.')
      }

      await generateRuntimeOutputRequest({
        runtimeInstanceId,
        outputRequestId,
        body: {},
      }).unwrap()
      addToast({
        title: 'Output generated',
        description: 'Governed output is ready to export.',
        variant: 'success',
      })
      Promise.resolve(refetchOutputLab?.()).catch((refetchError) => {
        console.warn('Output Lab refetch failed after successful generation.', refetchError)
      })
    } catch (outputError) {
      const normalizedError = normalizeError(outputError)
      const requestReference = normalizedError.requestId
        ? ` Reference: ${normalizedError.requestId}`
        : ''
      addToast({
        title: 'Output failed',
        description: `${stripRequestReference(normalizedError.message)}${requestReference}`,
        variant: 'error',
      })
    }
  }


  const handleExportOutputAsset = async ({ asset, format }) => {
    const outputAssetId = getOutputLabAssetId(asset)
    const normalizedFormat = String(format || '').trim().toUpperCase()
    if (!outputAssetId || !normalizedFormat) {
      addToast({
        title: 'Export error',
        description: 'Output asset is not ready to export.',
        variant: 'error',
      })
      return
    }

    const exportKey = `${outputAssetId}:${normalizedFormat}`
    setExportingOutputAssetKey(exportKey)

    try {
      const exportResponse = await exportRuntimeOutputAsset({
        runtimeInstanceId,
        outputAssetId,
        format: normalizedFormat,
      }).unwrap()
      const exportedAsset = getOutputLabPayload(exportResponse)
      const exportContent = typeof exportedAsset?.content === 'string'
        ? exportedAsset.content
        : JSON.stringify(exportedAsset?.content ?? {}, null, 2)
      const filename = exportedAsset?.filename || `${runtimeDisplayId || 'runtime'}-output-lab.${normalizedFormat === 'JSON' ? 'json' : 'md'}`
      const mimeType = exportedAsset?.mimeType || (normalizedFormat === 'JSON' ? 'application/json' : 'text/markdown')
      const objectUrl = URL.createObjectURL(new Blob([exportContent], { type: mimeType }))
      const downloadLink = document.createElement('a')
      downloadLink.href = objectUrl
      downloadLink.download = filename
      downloadLink.rel = 'noopener'
      downloadLink.style.display = 'none'
      document.body.appendChild(downloadLink)
      downloadLink.click()
      window.setTimeout(() => {
        downloadLink.remove()
        URL.revokeObjectURL(objectUrl)
      }, OUTPUT_LAB_DOWNLOAD_CLEANUP_DELAY_MS)
      addToast({
        title: 'Export ready',
        description: filename,
        variant: 'success',
      })
    } catch (exportError) {
      const normalizedError = normalizeError(exportError)
      const requestReference = normalizedError.requestId
        ? ` Reference: ${normalizedError.requestId}`
        : ''
      addToast({
        title: 'Export failed',
        description: `${stripRequestReference(normalizedError.message)}${requestReference}`,
        variant: 'error',
      })
    } finally {
      setExportingOutputAssetKey('')
    }
  }


  const pendingRuntimeActionKey = normalizeRuntimeActionToken(
    pendingRuntimeActionConfig?.governedAction || pendingRuntimeActionConfig?.actionKey,
  )
  const pendingRuntimeActionLabel = pendingRuntimeActionConfig
    ? getRuntimeActionLabel(pendingRuntimeActionConfig, pendingRuntimeActionKey || 'Runtime Action')
    : 'Runtime Action'
  const pendingRuntimeActionTitle = pendingRuntimeActionConfig
    ? String(pendingRuntimeActionConfig.confirmationTitle ?? '').trim()
      || getDefaultConfirmationTitle(pendingRuntimeActionConfig)
    : 'Confirm Runtime Action'
  const pendingRuntimeActionMessage = pendingRuntimeActionConfig
    ? String(pendingRuntimeActionConfig.confirmationMessage ?? '').trim()
      || getDefaultConfirmationMessage(pendingRuntimeActionConfig)
    : ''
  const pendingRuntimeActionLoading = Boolean(
    pendingRuntimeActionKey && executingActionKey === pendingRuntimeActionKey,
  )

  if (workspaceLoading) {
    return (
      <section className="runtime-workspace container" aria-label="Execution workspace">
        <Card variant="default" className="runtime-workspace__state-card">
          <Card.Body>
            <Spinner size="lg" aria-label="Loading execution workspace" />
          </Card.Body>
        </Card>
      </section>
    )
  }

  if (appError) {
    return (
      <section className="runtime-workspace container" aria-label="Execution workspace">
        <div
          className="runtime-workspace__actions"
          role="group"
          aria-label="Execution workspace actions"
        >
          <Button type="button" variant="outline" size="sm" onClick={handleBack}>
            Back
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => refreshWorkspaceReads()}>
            Refresh workspace
          </Button>
        </div>
        <ErrorSupportPanel error={appError} context={appErrorContext} />
      </section>
    )
  }

  return (
    <>
      {!isWorkbench ? (
        <>
      <div className="runtime-workspace__selected-bar">
        <div className="runtime-workspace__selected-bar-inner container">
          <div
            className="runtime-workspace__selected-context"
            role="group"
            aria-label="Selected workspace context"
          >
            <span className="runtime-workspace__selected-label">Selected Workspace</span>
            <span className="runtime-workspace__selected-name">{runtimeHeaderContext}</span>
            {selectedCurrentRevision ? (
              <span className="runtime-workspace__selected-revision">
                {`R${selectedCurrentRevision.revisionNumber} · Current`}
              </span>
            ) : null}
          </div>
          <nav className="runtime-workspace__areas" aria-label="Workspace areas">
            <Link
              to={getRuntimeWorkspaceRoute(runtimeInstanceId)}
              variant="subtle"
              underline="none"
              className={`runtime-workspace__area-link${isWorkbench ? '' : ' runtime-workspace__area-link--current'}`}
              aria-current={isWorkbench ? undefined : 'page'}
            >
              Workspace Home
            </Link>
            {EXECUTION_WORKSPACE_AREAS.map(({ label, destination }) => {
              const href = getExecutionWorkspaceDestinationHref(
                destination,
                workspaceRuntimeInstanceId,
                selectedRevisionId,
              )
              return href ? (
                <Link
                  key={label}
                  to={href}
                  variant="subtle"
                  underline="none"
                  className="runtime-workspace__area-link"
                >
                  {label}
                </Link>
              ) : (
                <span
                  key={label}
                  className="runtime-workspace__area-link"
                  aria-disabled="true"
                >
                  {label}
                </span>
              )
            })}
            <Link
              to={`${getRuntimeWorkspaceRoute(runtimeInstanceId)}/workbench`}
              variant="subtle"
              underline="none"
              className={`runtime-workspace__area-link${isWorkbench ? ' runtime-workspace__area-link--current' : ''}`}
              aria-current={isWorkbench ? 'page' : undefined}
            >
              Workbench
            </Link>
          </nav>
        </div>
      </div>
      {isWorkbench ? (
        <div className="runtime-workspace__workbench-return container">
          <Link to={getRuntimeWorkspaceRoute(runtimeInstanceId)} variant="subtle">
            Back to Execution Workspace
          </Link>
        </div>
      ) : null}
      <Card variant="default" className="runtime-workspace__context-card" aria-label="Execution Workspace context">
        <Card.Body className="runtime-workspace__context-body">
          <div className="runtime-workspace__context-grid">
            <section className="runtime-workspace__context-column runtime-workspace__context-identity">
              <h1 className="runtime-workspace__context-title">Execution Workspace</h1>
              <p className="runtime-workspace__context-name">
                {String(contextRuntimeInstance?.name ?? '').trim() || 'Workspace unavailable'}
              </p>
              <p className="runtime-workspace__context-metadata" aria-label="Workspace package metadata">
                {contextRuntimeType ? formatRuntimeTokenLabel(contextRuntimeType) : 'Runtime type unavailable'}
                <span aria-hidden="true"> • </span>
                {contextPackageVersion
                  ? `Package ${contextPackageVersion}`
                  : contextPackageName || contextPackageKey || 'Package unavailable'}
              </p>
              {!isWorkbench && runtimeInstanceId ? (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  className="runtime-workspace__dev-intelligence-link"
                  onClick={() => navigate(`${getRuntimeWorkspaceRoute(runtimeInstanceId)}/workbench`)}
                >
                  Dev · Intelligence Hub
                </Button>
              ) : null}
            </section>

            <section className="runtime-workspace__context-column runtime-workspace__context-revisions">
              <h2 className="runtime-workspace__context-heading">Revision Navigation</h2>
              <nav className="runtime-workspace__revision-navigation" aria-label="Revision navigation">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  iconOnly
                  leftIcon={<MdArrowBack aria-hidden="true" />}
                  aria-label="Previous revision"
                  disabled={!contextPreviousRevision}
                  onClick={() => {
                    const targetId = String(
                      contextPreviousRevision?.runtimeInstanceKey
                        || contextPreviousRevision?.runtimeInstanceId
                        || '',
                    ).trim()
                    if (targetId) {
                      navigate(getRuntimeWorkspaceRoute(targetId), { state: { from: location.pathname } })
                    }
                  }}
                />
                <div className="runtime-workspace__revision-options">
                  {contextPreviousRevision ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="runtime-workspace__revision-option"
                      aria-label={`Open revision R${contextPreviousRevision.revisionNumber}`}
                      onClick={() => {
                        const targetId = String(
                          contextPreviousRevision.runtimeInstanceKey || contextPreviousRevision.runtimeInstanceId,
                        ).trim()
                        navigate(getRuntimeWorkspaceRoute(targetId), { state: { from: location.pathname } })
                      }}
                    >
                      <strong>{`R${contextPreviousRevision.revisionNumber}`}</strong>
                      <span>Date unavailable</span>
                    </Button>
                  ) : null}
                  {contextCurrentRevision ? (
                    <span className="runtime-workspace__revision-current" aria-current="page">
                      <strong>{`R${contextCurrentRevision.revisionNumber}`}</strong>
                      <span>Current</span>
                    </span>
                  ) : (
                    <span className="runtime-workspace__revision-current runtime-workspace__revision-current--unavailable">
                      <span>Revision unavailable</span>
                    </span>
                  )}
                  {contextNextRevision ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="runtime-workspace__revision-option"
                      aria-label={`Open revision R${contextNextRevision.revisionNumber}`}
                      onClick={() => {
                        const targetId = String(
                          contextNextRevision.runtimeInstanceKey || contextNextRevision.runtimeInstanceId,
                        ).trim()
                        navigate(getRuntimeWorkspaceRoute(targetId), { state: { from: location.pathname } })
                      }}
                    >
                      <strong>{`R${contextNextRevision.revisionNumber}`}</strong>
                      <span>Date unavailable</span>
                    </Button>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  iconOnly
                  rightIcon={<MdArrowForward aria-hidden="true" />}
                  aria-label="Next revision"
                  disabled={!contextNextRevision}
                  onClick={() => {
                    const targetId = String(
                      contextNextRevision?.runtimeInstanceKey
                        || contextNextRevision?.runtimeInstanceId
                        || '',
                    ).trim()
                    if (targetId) {
                      navigate(getRuntimeWorkspaceRoute(targetId), { state: { from: location.pathname } })
                    }
                  }}
                />
              </nav>
              <div className="runtime-workspace__revision-footer">
                <p className="runtime-workspace__revision-summary">
                  <span>
                    {contextCurrentRevision
                      ? [
                          `R${contextCurrentRevision.revisionNumber}`,
                          contextCurrentRevision.lifecycleStage || contextCurrentRevision.status
                            ? formatRuntimeTokenLabel(contextCurrentRevision.lifecycleStage || contextCurrentRevision.status)
                            : 'Current',
                        ].join(' · ')
                      : 'Current revision unavailable'}
                  </span>
                  <span>Revision date and author unavailable</span>
                </p>
                {contextRenderer?.revision?.contractVersion ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<MdAdd aria-hidden="true" />}
                    disabled={!contextCanCreateRevision}
                    loading={isCreatingRuntimeRevision}
                    onClick={handleOpenRevisionDialog}
                  >
                    New Revision
                  </Button>
                ) : null}
              </div>
            </section>

            <section className="runtime-workspace__context-column runtime-workspace__context-status" aria-labelledby="runtime-workspace-context-status-heading">
              <h2 id="runtime-workspace-context-status-heading" className="runtime-workspace__context-heading">
                Workspace Status
              </h2>
              {contextStatusItems.length > 0 ? (
                <ul className="runtime-workspace__context-status-list" aria-label="Workspace status summary">
                  {contextStatusItems.map((item) => (
                    <li key={item.key}>
                      <Status variant={item.variant} size="sm" showIcon announce={false}>
                        {item.label}
                      </Status>
                    </li>
                  ))}
                </ul>
              ) : (
                <Status variant="neutral" size="sm" announce={false}>Workspace status unavailable</Status>
              )}
              <p className="runtime-workspace__context-note">Authoritative workspace health.</p>
            </section>

            <section className="runtime-workspace__context-column runtime-workspace__context-understanding" aria-labelledby="runtime-workspace-context-understanding-heading">
              <h2 id="runtime-workspace-context-understanding-heading" className="runtime-workspace__context-heading">
                Understanding Ready
              </h2>
              <RuntimeProgressSummary
                key={`${selectedWorkspaceContextKey}:understanding`}
                reviewItemCount={journeyReview.status === 'Review complete'
                  ? (homeCompletionRead.currentData?.data ?? homeCompletionRead.currentData).population.pendingEvidence
                    + (homeCompletionRead.currentData?.data ?? homeCompletionRead.currentData).population.pendingFindings
                  : null}
                sections={contextSections}
                sectionsAvailable={contextSectionsAvailable}
                readiness={contextReadiness}
                workspaceName={String(contextRuntimeInstance?.name ?? '').trim()}
                revisionNumber={contextCurrentRevision?.revisionNumber}
              />
            </section>
          </div>
        </Card.Body>
      </Card>

      <div className="runtime-workspace__experience-flow">
        <Card variant="default" className="runtime-workspace__action-panel" id="workspace-lifecycle-actions" aria-label="Workspace lifecycle">
          <Card.Body className="runtime-workspace__action-panel-body">
            <div className="runtime-workspace__action-panel-heading">
              <h2>Validation and publication</h2>
              {actionGateStatus ? <Status variant={actionGateStatus.variant} size="sm" showIcon>{actionGateStatus.message}</Status> : null}
            </div>
            {homeLifecycleActions.length ? <HorizontalScroll ariaLabel="Workspace lifecycle actions scroll region" gap="sm">
              <div className="runtime-workspace__action-list runtime-workspace__action-list--bar" role="group" aria-label="Workspace lifecycle actions">
                {homeLifecycleActions.map(action => <RuntimeActionButton key={getRuntimeActionKey(action)} action={action}
                  disabled={Boolean(executingActionKey) || runtimeStateRefreshInFlight || !runtimeStateScopeReady || !runtimeInstance?.updatedAt}
                  executing={executingActionKey === getRuntimeActionKey(action)} onExecute={handleExecuteAction} />)}
              </div>
            </HorizontalScroll> : <Status variant="neutral" size="sm">No lifecycle actions available</Status>}
          </Card.Body>
        </Card>
        <AdvisorRecommendation
          key={`${selectedWorkspaceContextKey}:advisor`}
          recommendation={advisorRecommendation}
          workspaceName={String(contextRuntimeInstance?.name ?? '').trim()}
          revisionLabel={contextCurrentRevision
            ? 'R' + contextCurrentRevision.revisionNumber + ' only'
            : 'Revision unavailable'}
          workspaceRuntimeInstanceId={workspaceRuntimeInstanceId}
          selectedRevisionId={selectedRevisionId}
        />
        <WorkspaceJourney key={`${selectedWorkspaceContextKey}:journey`} items={workspaceJourneyItems} />
      </div>

      <ControlledOutcomePanel runtimeInstanceId={contextRuntimeInstance?.runtimeInstanceKey || routeRuntimeId}
        customerId={customerId} tenantId={tenantId} stateVersion={contextRuntimeInstance?.stateVersion} />
      <WorkspaceCapabilities
        controlledOutcome={controlledRun}
        reviewCompletion={journeyReview.status === 'Review complete' ? (homeCompletionRead.currentData?.data ?? homeCompletionRead.currentData) : null}
        intelligenceInventory={isWorkbench ? undefined : homeInventory}
        discovery={contextDiscovery}
        discoveryHealth={contextDiscoveryHealth}
        evidenceDetail={isWorkbench ? runtimeStateEvidencePagePayload : null}
        sections={contextSections}
        sectionsAvailable={contextSectionsAvailable}
        loading={workspaceLoading && !appError}
        workspaceRuntimeInstanceId={workspaceRuntimeInstanceId}
        selectedRevisionId={selectedRevisionId}
      />
        </>
      ) : null}

      {isWorkbench ? <div className="runtime-workspace__legacy-surface">
        <div className="runtime-workspace__legacy-notice container" role="note" aria-label="Legacy workspace notice">
          <Status variant="warning" size="sm" showIcon announce={false}>Original workspace view</Status>
          <p>This existing workspace is retained temporarily while the new Execution Workspace pages are being introduced.</p>
          <Link to={getRuntimeWorkspaceRoute(runtimeInstanceId)} className="runtime-workspace__legacy-return">
            Back to Execution Workspace
          </Link>
        </div>
        <section className="runtime-workspace container" aria-label="Runtime workbench">

      <Card variant="default" className="runtime-workspace__action-panel">
        <Card.Body className="runtime-workspace__action-panel-body">
          <div className="runtime-workspace__action-panel-heading">
            <h2>Actions</h2>
            {actionGateStatus ? (
              <Status
                variant={actionGateStatus.variant}
                size="sm"
                showIcon
                className="runtime-workspace__action-panel-status"
              >
                {actionGateStatus.message}
              </Status>
            ) : null}
          </div>
          {hasRuntimeActionCommands ? (
            <HorizontalScroll
              className="runtime-workspace__action-scroll"
              ariaLabel="Governed runtime actions scroll region"
              gap="sm"
            >
              <div
                className="runtime-workspace__action-list runtime-workspace__action-list--bar"
                role="group"
                aria-label="Governed runtime actions"
              >
                {sidePanelActions.map((action) => (
                  <RuntimeActionButton
                    key={action.actionKey || action.governedAction}
                    action={action}
                    disabled={Boolean(executingActionKey)}
                    executing={executingActionKey === normalizeRuntimeActionToken(action.governedAction || action.actionKey)}
                    onExecute={handleExecuteAction}
                  />
                ))}
                {hasRevisionContract ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<MdAccountTree aria-hidden="true" />}
                    disabled={!canCreateRevision || Boolean(executingActionKey)}
                    aria-describedby={createRevisionDisabledReason ? 'runtime-workspace-create-revision-reason' : undefined}
                    onClick={handleOpenRevisionDialog}
                  >
                    Create Revision
                  </Button>
                ) : null}
              </div>
            </HorizontalScroll>
          ) : (
            <Status variant="neutral" size="sm" showIcon>
              No actions available
            </Status>
          )}
          {hasRevisionContract && createRevisionDisabledReason ? (
            <Status
              id="runtime-workspace-create-revision-reason"
              variant="neutral"
              size="sm"
              showIcon
              className="runtime-workspace__action-panel-status"
            >
              {createRevisionDisabledReason}
            </Status>
          ) : null}
        </Card.Body>
      </Card>

      <div className="runtime-workspace__layout">
        <aside className="runtime-workspace__aside runtime-workspace__aside--left" aria-label="Execution intelligence side panel">
          <Card variant="default" className="runtime-workspace__panel">
            <Card.Body className="runtime-workspace__panel-body">
              <div className="runtime-workspace__panel-heading">
                <MdOutlineWarningAmber aria-hidden="true" />
                <h2>Signals</h2>
              </div>
              {signalItems.length > 0 ? (
                <>
                  <ul className="runtime-workspace__plain-list runtime-workspace__signal-list" id="runtime-workspace-signal-list">
                    {visibleSignalItems.map((signal) => {
                      const summary = getSignalSummary(signal)
                      const variant = getSignalVariant(signal)
                      return (
                        <li key={signal.id ?? signal.signalId ?? `${variant}-${summary}`} className="runtime-workspace__signal-item">
                          <span
                            className={`runtime-workspace__signal-icon runtime-workspace__signal-icon--${variant}`}
                            aria-hidden="true"
                          >
                            {getSignalIcon(variant)}
                          </span>
                          <span>{summary}</span>
                        </li>
                      )
                    })}
                  </ul>
                  {signalItems.length > SIGNAL_PREVIEW_LIMIT ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="runtime-workspace__panel-link"
                      aria-controls="runtime-workspace-signal-list"
                      aria-expanded={showAllSignals}
                      onClick={() => setShowAllSignals((current) => !current)}
                    >
                      {showAllSignals ? 'Show key signals' : 'View all signals'}
                    </Button>
                  ) : null}
                </>
              ) : (
                <Status variant="neutral" size="sm" showIcon>No runtime signals</Status>
              )}
            </Card.Body>
          </Card>

          <Card variant="default" className="runtime-workspace__panel">
            <Card.Body className="runtime-workspace__panel-body">
              <div className="runtime-workspace__panel-heading">
                <MdOutlineHistory aria-hidden="true" />
                <h2>Activity</h2>
              </div>
              {activityDisplayEvents.length > 0 ? (
                <>
                  <ul className="runtime-workspace__plain-list runtime-workspace__activity-list" id="runtime-workspace-activity-list">
                    {visibleActivityEvents.map((event) => {
                      const summary = getActivitySummary(event)
                      const actorLabel = getActivityActorLabel(event)
                      const occurredAtLabel = formatActivityTime(event.occurredAt)
                      const occurrenceCount = Number(event.occurrenceCount || 1)
                      return (
                        <li key={event.eventId ?? event.id ?? `${summary}-${event.occurredAt}`} className="runtime-workspace__activity-item">
                          <strong className="runtime-workspace__activity-title">
                            {actorLabel && !activitySummaryIncludesActor(summary, actorLabel) ? (
                              <>
                                <span>{actorLabel}</span>
                                {' '}
                                <span>{summary}</span>
                              </>
                            ) : (
                              summary
                            )}
                          </strong>
                          {occurredAtLabel ? (
                            <span className="runtime-workspace__activity-time">{occurredAtLabel}</span>
                          ) : null}
                          {occurrenceCount > 1 ? (
                            <span className="runtime-workspace__activity-count">
                              {occurrenceCount}
                              {' '}
                              events
                            </span>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                  {activityDisplayEvents.length > ACTIVITY_PREVIEW_LIMIT ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="runtime-workspace__panel-link"
                      aria-controls="runtime-workspace-activity-list"
                      aria-expanded={showAllActivity}
                      onClick={() => setShowAllActivity((current) => !current)}
                    >
                      {showAllActivity ? 'Show recent activity' : 'View all activity'}
                    </Button>
                  ) : null}
                </>
              ) : (
                <Status variant="neutral" size="sm" showIcon>No runtime activity</Status>
              )}
            </Card.Body>
          </Card>

          {configWarningGroups.length > 0 ? (
            <Card variant="default" className="runtime-workspace__panel">
              <Card.Body className="runtime-workspace__panel-body">
                <div className="runtime-workspace__panel-heading">
                  <MdOutlineWarningAmber aria-hidden="true" />
                  <h2>Runtime Warnings</h2>
                </div>
                <ul className="runtime-workspace__plain-list runtime-workspace__warning-list" id="runtime-workspace-warning-list">
                  {visibleConfigWarningGroups.map((warningGroup) => (
                    <li key={warningGroup.groupKey} className="runtime-workspace__warning-item">
                      <div className="runtime-workspace__warning-heading">
                        <Badge
                          variant={getWarningSeverityVariant(warningGroup.severity)}
                          size="sm"
                          pill
                          outline
                        >
                          {normalizeWarningSeverity(warningGroup.severity)}
                        </Badge>
                        <strong>{warningGroup.title}</strong>
                      </div>
                      <span className="runtime-workspace__warning-summary">
                        {formatWarningCount(warningGroup.count)}. {warningGroup.summary}
                      </span>
                      {showWarningDetails && warningGroup.messages.length > 0 ? (
                        <ul className="runtime-workspace__warning-detail-list" aria-label={`${warningGroup.title} details`}>
                          {warningGroup.messages.map((message) => (
                            <li key={`${warningGroup.groupKey}-${message}`}>{message}</li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {warningDisclosureAvailable ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="runtime-workspace__panel-link"
                    aria-controls="runtime-workspace-warning-list"
                    aria-expanded={showWarningDetails}
                    onClick={() => setShowWarningDetails((current) => !current)}
                  >
                    {showWarningDetails ? 'Show key warnings' : 'View all warnings'}
                  </Button>
                ) : null}
              </Card.Body>
            </Card>
          ) : null}
        </aside>

        <main className="runtime-workspace__main" aria-label="Guided execution sections">
          {acquisitionTrackerRef.current?.pending ? (
            <Card><Card.Body>
              <p>An original acquisition request is pending. Check its recorded Run to see whether the revision was saved.</p>
              <Button type="button" disabled={savingDiscovery} onClick={() => runTrackedAcquisition(null, true)}>Check original acquisition request</Button>
            </Card.Body></Card>
          ) : null}
          {/* Output Lab branch is retained only for explicit internal compatibility state;
              standard customer navigation cannot select it. */}
          {activeWorkspaceKey === DISCOVERY_NAV_KEY ? (
            <DiscoverySection
              key={`discovery-${acquisitionScopeKey}`}
              upload={workbenchUpload}
              originalRequestPending={Boolean(acquisitionTrackerRef.current?.pending)}
              activity={activity}
              customerId={customerId}
              discovery={discovery}
              discoveryState={discoveryState}
              disabled={savingDiscovery
                || Boolean(discoveryMutationDisabledReason)
                || !runtimeInstance?.updatedAt
                || !discovery
                || !discovery.inputValues}
              discoveryActions={discoveryActionByKey}
              evidenceDetail={evidenceDetail}
              evidenceDetailError={evidenceDetailError}
              evidenceDetailLoading={evidenceDetailLoading}
              executingActionKey={executingActionKey}
              feedback={discoveryFeedback}
              inspectionMode={isRuntimeLockedForInspection}
              mutationDisabledReason={discoveryMutationDisabledReason}
              onAcceptDiscovery={handleAcceptDiscovery}
              onEvidencePageChange={(page) => setRuntimeStateEvidencePage(Math.max(1, Number(page) || 1))}
              onResetDiscovery={handleResetDiscovery}
              onReviewEvidenceObject={handleReviewEvidenceObject}
              onRefreshEvidence={handleRefreshDiscoveryEvidence}
              onToggleSources={handleToggleEvidenceSources}
              reviewingEvidenceObjectId={reviewingEvidenceObjectId}
              runtimeInstanceId={runtimeInstanceId}
              saving={savingDiscovery}
              showSources={showEvidenceSources}
              tenantId={tenantId}
            />
          ) : isRuntimeWorkspaceKey(activeWorkspaceKey, OUTPUT_LAB_NAV_KEY) ? (
            <OutputLabSection
              error={outputLabError}
              exportingAssetKey={exportingOutputAssetKey}
              generating={isCreatingOutputRequest || isGeneratingOutputRequest}
              loading={isLoadingOutputLab || isFetchingOutputLab}
              onExportAsset={handleExportOutputAsset}
              onGenerateOutput={handleGenerateOutput}
              outputLab={outputLab}
              selectedOutputTypeKey={selectedOutputTypeKey}
              setSelectedOutputTypeKey={setSelectedOutputTypeKey}
              truthQuality={truthQuality}
              truthQualityError={truthQualityError}
              truthQualityLoading={truthQualityLoading}
            />
          ) : activeSection ? (
            <ul className="runtime-workspace__section-list" aria-label="Runtime section cards">
              <RuntimeSection
                hasWriteMarker={hasCurrentWriteMarker}
                reviewSaveNotice={reviewSaveNotice}
                key={`${acquisitionScopeKey}-${activeSection.key ?? activeSection.runtimePath}-${stringifyValue(activeSection.value)}`}
                upload={workbenchUpload}
                originalUploadPending={sectionUploadAttempts.current.has(sectionUploadKey(activeSection))}
                onCheckSectionUpload={checkSectionUpload}
                id={getSectionDomId(activeSection, activeSectionIndex)}
                acceptingRuntimePath={acceptingRuntimePath}
                section={activeSection}
                historyReadContext={runtimeStateSection ? {
                  runtimeInstanceId, customerId, tenantId,
                  sectionKey: selectedRuntimeStateSectionKey,
                  control: runtimeStateBootstrap.control,
                  sessionRevision: getSessionRevision(),
                } : null}
                discovery={discovery}
                disabled={savingRuntimePath === activeSection.runtimePath}
                executingActionKey={executingActionKey}
                feedback={sectionFeedbackByPath[JSON.stringify([acquisitionScopeKey, activeSection.runtimePath])]}
                generationActions={sectionActionByKey}
                lockedInspection={isRuntimeLockedForInspection}
                onAcceptSection={handleAcceptSection}
                onClearSectionEvidence={handleClearSectionEvidence}
                onExecuteSectionAction={handleExecuteSectionAction}
                onNext={handleNextSection}
                onPrevious={handlePreviousSection}
                onReviewAllSectionEvidence={handleReviewAllSectionEvidence}
                onReviewSectionEvidence={handleReviewSectionEvidence}
                onSave={handleSaveSection}
                onSaveAndNext={handleSaveSectionAndNext}
                onSaveAndPrevious={handleSaveSectionAndPrevious}
                onUploadSectionEvidence={handleUploadSectionEvidence}
                reviewingSectionEvidenceObjectId={reviewingSectionEvidenceObjectId}
                clearingSectionEvidencePath={clearingSectionEvidencePath}
                showRuntimePath={showRuntimePaths}
                uploadingSectionEvidencePath={uploadingSectionEvidencePath}
              />
            </ul>
          ) : (
            <Card variant="default" className="runtime-workspace__state-card">
              <Card.Body>
                <Status variant="warning" size="sm" showIcon>No guided sections available</Status>
              </Card.Body>
            </Card>
          )}
        </main>

        <aside className="runtime-workspace__aside runtime-workspace__aside--right" aria-label="Guided sections side panel">
          <Card variant="default" className="runtime-workspace__panel runtime-workspace__panel--guided-sections">
            <Card.Body className="runtime-workspace__panel-body">
              <div className="runtime-workspace__panel-heading runtime-workspace__panel-heading--split">
                <div className="runtime-workspace__panel-heading-title">
                  <h2>Guided Sections</h2>
                </div>
                <Badge variant="neutral" size="sm" pill outline>
                  {sections.length} section{sections.length === 1 ? '' : 's'}
                </Badge>
              </div>
              <RuntimeSectionNavigation
                activeKey={activeWorkspaceKey}
                discoveryState={isRuntimeLockedForInspection ? 'Locked Inspection' : discoveryState}
                lockedInspection={isRuntimeLockedForInspection}
                onSelectDiscovery={() => setActiveWorkspaceKey(DISCOVERY_NAV_KEY)}
                onSelectOutcomeStudio={handleOpenOutcomeStudio}
                onSelectSection={handleSelectSection}
                outcomeStudioState="Open to check"
                sections={sections}
              />
            </Card.Body>
          </Card>

          <Card variant="default" className="runtime-workspace__panel">
            <Card.Body className="runtime-workspace__panel-body">
              <div className="runtime-workspace__panel-heading">
                <MdInfoOutline aria-hidden="true" />
                <h2>{INTELLIGENCE_HUB_LABEL} State</h2>
              </div>
              <Status variant={discoveryState === 'Evidence Ready' ? 'success' : 'neutral'} size="sm" showIcon>
                {discoveryState}
              </Status>
              <Status variant={getTokenStatusVariant(sectionTruthState)} size="sm" showIcon>
                {formatRuntimeTokenLabel(sectionTruthState)}
              </Status>
            </Card.Body>
          </Card>

          {hasTruthCertificationState ? (
            <Card variant="default" className="runtime-workspace__panel">
              <Card.Body className="runtime-workspace__panel-body">
                <div className="runtime-workspace__panel-heading">
                  <MdCheckCircle aria-hidden="true" />
                  <h2>Truth Quality</h2>
                </div>
                <TruthCertificationPanel
                  error={truthQualityError}
                  loading={truthQualityLoading}
                  truthQuality={truthQuality}
                />
                {hasCertifiedTruthState ? (
                  <SectionDetailRows
                    ariaLabel="Certified runtime truth"
                    rows={[
                      {
                        id: 'output-eligibility',
                        title: 'Output',
                        meta: outputEligibility.outputEligible ? 'Eligible' : 'Not eligible',
                      },
                      {
                        id: 'publish-snapshot',
                        title: 'Publish Snapshot',
                        meta: formatRuntimeIdentifier(publishSnapshot.snapshotId),
                      },
                      {
                        id: 'lock-snapshot',
                        title: 'Lock Snapshot',
                        meta: formatRuntimeIdentifier(lockSnapshot.snapshotId),
                      },
                      {
                        id: 'replay-anchor',
                        title: 'Replay Anchor',
                        meta: formatRuntimeIdentifier(replayAnchor.replayAnchorId),
                      },
                    ]}
                  />
                ) : null}
              </Card.Body>
            </Card>
          ) : null}

          {hasRevisionContract ? (
            <Card variant="default" className="runtime-workspace__panel">
              <Card.Body className="runtime-workspace__panel-body">
                <div className="runtime-workspace__panel-heading">
                  <MdAccountTree aria-hidden="true" />
                  <h2>Revision History</h2>
                </div>
                <SectionDetailRows
                  ariaLabel="Runtime revision history"
                  rows={revisionLineage.map((item, index) => {
                    const routeId = String(item.runtimeInstanceKey || item.runtimeInstanceId || '').trim()
                    return {
                      id: `${item.relationship || 'revision'}-${item.runtimeInstanceId || routeId || index}`,
                      title: `${formatRuntimeTokenLabel(item.relationship || 'Revision')} R${item.revisionNumber || 1}`,
                      meta: [
                        formatRuntimeIdentifier(routeId),
                        formatRuntimeTokenLabel(item.lifecycleStage || item.status || ''),
                      ].filter(Boolean).join(' / '),
                      to: routeId
                        ? {
                          pathname: getRuntimeWorkspaceRoute(routeId),
                          state: { from: location.pathname },
                        }
                        : '',
                    }
                  })}
                />
              </Card.Body>
            </Card>
          ) : null}

          {activeSection && activeSectionIntelligence ? (
            <Card variant="default" className="runtime-workspace__panel">
              <Card.Body className="runtime-workspace__panel-body">
                <div className="runtime-workspace__panel-heading">
                  <MdCompareArrows aria-hidden="true" />
                  <h2>Governed Intelligence</h2>
                </div>
                <SectionDetailRows
                  ariaLabel="Active governed intelligence"
                  rows={[
                    {
                      id: 'active-section',
                      title: getSectionDisplayLabel(activeSection, 'Active item'),
                      meta: getTruthReadinessSummary(activeSectionIntelligence.readiness),
                    },
                    {
                      id: 'active-confidence',
                      title: 'Confidence',
                      meta: activeSectionIntelligence.displayProjection?.confidence?.label
                        || formatRuntimeTokenLabel(activeSectionIntelligence.confidence?.level || 'NONE'),
                    },
                    {
                      id: 'active-dependencies',
                      title: 'Dependencies',
                      meta: getDependencySummary(activeSectionIntelligence.dependency),
                    },
                    {
                      id: 'active-compare',
                      title: 'Compare',
                      meta: activeSectionIntelligence.compare?.summary
                        || formatRuntimeTokenLabel(activeSectionIntelligence.compare?.state || 'UNKNOWN'),
                    },
                  ]}
                />
              </Card.Body>
            </Card>
          ) : null}

        </aside>
      </div>
        </section>
      </div> : null}
      <ConfirmationDialog
        open={Boolean(pendingRuntimeActionConfig && pendingRuntimeActionEnabled)}
        title={pendingRuntimeActionTitle}
        message={pendingRuntimeActionMessage}
        detail={`Runtime: ${runtimeHeaderContext}`}
        eyebrow="Governed runtime action"
        confirmLabel={pendingRuntimeActionLabel}
        variant={getRuntimeActionConfirmationVariant(pendingRuntimeActionConfig)}
        loading={pendingRuntimeActionLoading}
        onCancel={handleCancelRuntimeActionConfirmation}
        onConfirm={handleConfirmRuntimeAction}
      />
      <Dialog
        open={revisionDialogOpen}
        onClose={handleCloseRevisionDialog}
        size="sm"
        closeOnBackdropClick={!isCreatingRuntimeRevision}
        closeOnEscape={!isCreatingRuntimeRevision}
        showCloseButton={!isCreatingRuntimeRevision}
        aria-labelledby="runtime-workspace-create-revision-title"
        aria-describedby="runtime-workspace-create-revision-copy"
      >
        <Dialog.Header>
          <h2 id="runtime-workspace-create-revision-title">Create Revision</h2>
        </Dialog.Header>
        <Dialog.Body>
          <div className="runtime-workspace__reset-warning-copy">
            <MdAccountTree aria-hidden="true" />
            <div>
              <p id="runtime-workspace-create-revision-copy">
                Create a new editable draft from this locked runtime. Published snapshots, lock proof, and replay anchor lineage stay attached to the source.
              </p>
              <Textarea
                label="Revision reason"
                placeholder="Optional context for this revision"
                value={revisionReason}
                rows={4}
                maxLength={1000}
                fullWidth
                disabled={isCreatingRuntimeRevision}
                helperText={`${revisionReason.length}/1000 characters`}
                onChange={(event) => setRevisionReason(event.target.value)}
              />
            </div>
          </div>
        </Dialog.Body>
        <Dialog.Footer>
          <div className="runtime-workspace__reset-warning-actions">
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<MdAccountTree aria-hidden="true" />}
              loading={isCreatingRuntimeRevision}
              disabled={!canCreateRevision}
              onClick={handleCreateRevision}
            >
              Create Revision
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<MdClose aria-hidden="true" />}
              disabled={isCreatingRuntimeRevision}
              onClick={handleCloseRevisionDialog}
            >
              Cancel
            </Button>
          </div>
        </Dialog.Footer>
      </Dialog>
    </>
  )
}

RuntimeWorkspace.getRuntimeStateSummary = getRuntimeStateSummary

export default RuntimeWorkspace
