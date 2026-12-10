import { useSearchParams } from 'react-router-dom'
import { selectAcquisitionAction } from '../../utils/discoveryAcquisition.js'
import { useEffect, useLayoutEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Button, ButtonGroup } from '../../components/Button'
import { Card } from '../../components/Card'
import { Fieldset } from '../../components/Fieldset'
import { Dialog } from '../../components/Dialog'
import { DocumentUploadPolicyRetry } from '../../components/DocumentUploadPolicyRetry/DocumentUploadPolicyRetry.jsx'
import { FiArrowLeft, FiArrowRight, FiArrowUpRight, FiLock, FiPlus } from 'react-icons/fi'
import { Input } from '../../components/Input'
import { Select } from '../../components/Select'
import { Textarea } from '../../components/Textarea'
import { Tickbox } from '../../components/Tickbox'
import { CUSTOMER_RESEARCH_ACCEPT, emptyCustomerResearchFields, customerResearchFileProblem,
  readCustomerResearchDeclaration, readCustomerReportUrl } from '../../utils/customerSuppliedResearch.js'
import { DISCOVERY_ACQUISITION_PROFILE_OPTIONS, DISCOVERY_ACQUISITION_PROFILE_GUIDANCE } from '../../constants/discoveryAcquisitionProfiles.js'
import { buildEmptyDiscoveryDraftInputs, normalizeWebsiteSourceDrafts, buildDiscoveryInputsPayload, buildDiscoveryContextReadiness, DISCOVERY_DOCUMENT_MAX_COUNT, DISCOVERY_WEBSITE_SOURCE_MAX_COUNT, DOCUMENT_EXTRACTION_STORAGE_NOTE, formatDocumentSize, formatIntelligenceHubEvidenceError } from '../../utils/discoveryAcquisition.js'
import { documentAccept, documentCommandRefused, prepareDocumentSelection, readDocumentUploadPolicy, releaseDocumentUploads, unavailableUploadPolicy, uploadDocuments, uploadLimitsLabel } from '../../utils/documentUploads.js'
import { useExecuteRuntimeActionMutation, useUpdateRuntimeDiscoveryInputsMutation, useGetResearchConfigurationQuery, useGetDocumentUploadPolicyQuery, useLazyGetAcquisitionRunsQuery, useLazyGetAcquisitionRunQuery } from '../../store/api/runtimeInstanceApi.js'
import { PUBLIC_RESEARCH_SOURCES, readSavedResearchConfiguration, researchContextSnapshot } from './publicResearchConfiguration.js'
import { getSessionRevision, subscribeToSession } from '../../utils/tokenStorage.js'
import AcquisitionRunHistory from './AcquisitionRunHistory.jsx'
import CustomerResearchPrompt from './CustomerResearchPrompt.jsx'
import DirectWebResearchPanel from './DirectWebResearchPanel.jsx'
import PostLockSubmissionPanel from './PostLockSubmissionPanel.jsx'
import { sourceProcessingLabel, sourceProcessingExplanation } from './sourceSummaryModel.js'
import { readOriginalAcquisitionRun, acquisitionRunFromResponse, acquisitionRunFromError, acquisitionRunLabel, isControlledAcquisitionRun, isProviderFreeSearchRun, isPublicResearchRun } from './acquisitionRunContract.js'

const draftFrom = (discovery) => ({ ...buildEmptyDiscoveryDraftInputs(), ...discovery?.inputValues, websiteSources: normalizeWebsiteSourceDrafts(discovery?.inputValues || {}) })

export default function ContextAcquisitionView(props) {
  const sessionRevision = useSyncExternalStore(subscribeToSession, getSessionRevision, getSessionRevision)
  const ownershipKey = JSON.stringify([props.contextKey, props.runtimeInstanceId, props.customerId, props.tenantId, sessionRevision])
  return <ScopedContextAcquisitionView key={ownershipKey} {...props} sessionRevision={sessionRevision} />
}

function ScopedContextAcquisitionView({ sessionRevision, discovery, renderer, authority, loading, locked, runtimeInstanceId, customerId, tenantId, contextKey, refresh, onSelectView, evidenceStatusCounts, countsLoading, sourceSummary, sourceSummaryLoading, active = true, availabilityReadAllowed = false, availabilityLoading = false, availabilityError, availabilityRoute = '' }) {
  const [params] = useSearchParams()
  const [execute] = useExecuteRuntimeActionMutation()
  const [updateInputs] = useUpdateRuntimeDiscoveryInputsMutation()
  const [findRuns] = useLazyGetAcquisitionRunsQuery()
  const [getRun] = useLazyGetAcquisitionRunQuery()
  const [draft, setDraft] = useState(() => draftFrom(discovery))
  const [editor, setEditor] = useState(null)
  const [websiteAddress, setWebsiteAddress] = useState('')
  const [inspection, setInspection] = useState(() => params.has('researchRequestKey') || params.has('acquisitionRunId') ? 'Evidence intake and processing history' : null)
  const researchDescriptionId = useId()
  const briefHeader = useRef(null)
  const restoreEditorFocus = useRef(false)
  useEffect(() => { if (!editor && active && restoreEditorFocus.current) { briefHeader.current?.querySelector('button')?.focus(); restoreEditorFocus.current = false } }, [editor, active])
  const inspectionTrigger = useRef(null)
  const closeInspection = () => setInspection(null)
  const openInspection = (name, target) => { inspectionTrigger.current = target; setInspection(name) }
  useEffect(() => {
    if (!inspection && active && getSessionRevision() === sessionRevision) {
      const target = inspectionTrigger.current
      inspectionTrigger.current = null
      if (target?.isConnected) target.focus()
    }
  }, [inspection, active, sessionRevision])
  const [profile, setProfile] = useState(discovery?.acquisitionProfile || 'STANDARD')
  const [basis, setBasis] = useState(renderer?.runtimeInstance?.updatedAt)
  const [dirty, setDirty] = useState(false)
  const [documents, setDocuments] = useState([])
  const [reportMode, setReportMode] = useState(false)
  const [reportDelivery, setReportDelivery] = useState('file')
  const [reportUrl, setReportUrl] = useState('')
  const [reportFields, setReportFields] = useState(emptyCustomerResearchFields)
  const [preparing, setPreparing] = useState(false)
  const [fileError, setFileError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [busy, setBusy] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [pendingRequest, setPendingRequest] = useState(false)
  const [retryFrom, setRetryFrom] = useState(null)
  const request = useRef(null)
  const scope = { runtimeInstanceId, customerId, tenantId }
  const policyRead = useGetDocumentUploadPolicyQuery({ ...scope, sessionRevision }, {
    skip: !active || locked || !authority?.canAcquire || !runtimeInstanceId || !customerId || !tenantId,
  })
  const uploadPolicy = readDocumentUploadPolicy(policyRead)
  const uploadController = useRef(null)
  const inFlight = useRef(false)
  const generation = useRef(0)
  const currentActive = useRef(active)
  currentActive.current = active
  const preparingRef = useRef(false)
  const preparation = useRef(0)
  const mounted = useRef(true)
  const isCurrent = () => mounted.current && getSessionRevision() === sessionRevision
  const researchCommandFrame = useRef(null)
  const researchCommandToken = Symbol('research-command-frame')
  useLayoutEffect(() => {
    researchCommandFrame.current = researchCommandToken
    return () => { if (researchCommandFrame.current === researchCommandToken) researchCommandFrame.current = null }
  })
  const ownsResearchCommand = () => researchCommandFrame.current === researchCommandToken && isCurrent()
  const fileInput = useRef(null)
  const status = useRef(null)
  const configurationRead = useGetResearchConfigurationQuery({ ...scope, sessionRevision }, {
    skip: !active || Boolean(loading) || locked || !runtimeInstanceId || !customerId || !tenantId,
  })
  const configurationData = !configurationRead.error ? readSavedResearchConfiguration(configurationRead.currentData, scope, renderer?.runtimeInstance?.stateVersion) : null
  const configurationReady = !loading && !configurationRead.isFetching && Boolean(configurationData)
    && configurationData.basis.updatedAt === renderer?.runtimeInstance?.updatedAt
  const savedConfiguration = configurationData?.configuration || null
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; inspectionTrigger.current = null; preparation.current += 1 } }, [contextKey])
  useEffect(() => {
    if (!active) {
      generation.current += 1; preparation.current += 1; setPreparing(false); setInspection(null); inspectionTrigger.current = null; setEditor(null); restoreEditorFocus.current = false
      if (preparingRef.current) {
        preparingRef.current = false; setFileError('Document preparation was cancelled when leaving Context. Clear the selection and choose files again.'); if (fileInput.current) fileInput.current.value = ''
      }
    }
  }, [active])
  const stamp = renderer?.runtimeInstance?.updatedAt
  const briefAvailable = Boolean(discovery?.inputValues && typeof discovery.inputValues === 'object' && !Array.isArray(discovery.inputValues))
  const savedDraft = draftFrom(discovery)
  const briefChanged = JSON.stringify(buildDiscoveryInputsPayload(draft)) !== JSON.stringify(buildDiscoveryInputsPayload(savedDraft))
  const reportDeclaration = reportMode ? readCustomerResearchDeclaration(reportFields) : null
  const urlReport = reportMode && reportDelivery === 'url'
  const reportUrlRead = urlReport ? readCustomerReportUrl(reportUrl) : null
  const reportProblem = reportMode ? !runtimeInstanceId || !customerId || !tenantId ? 'The selected report upload scope is unavailable. Refresh before continuing.'
    : profile !== 'STANDARD' ? 'Customer-supplied reports currently require Standard processing.'
    : briefChanged || editor ? 'Discard or finish staged brief edits before uploading a report. The upload preserves the saved brief.'
      : urlReport && reportUrlRead.error ? reportUrlRead.error
        : !urlReport && documents.length !== 1 ? 'Select one supported customer-supplied report. Selection does not upload it.'
        : reportDeclaration.error : ''
  const canRebaseSavedBrief = active && !loading && !briefChanged && profile === (discovery?.acquisitionProfile || 'STANDARD')
    && !editor && !websiteAddress.trim() && !documents.length && !reportMode && !preparing && !fileError && !pendingRequest && !blocked
  useEffect(() => {
    if ((!dirty || canRebaseSavedBrief) && briefAvailable && !busy) {
      setDraft(draftFrom(discovery)); setProfile(discovery?.acquisitionProfile || 'STANDARD'); setBasis(stamp); setDirty(false)
    }
  }, [stamp, briefAvailable, dirty, busy, discovery, canRebaseSavedBrief])
  const stale = basis !== stamp
  const action = selectAcquisitionAction(renderer, discovery)
  const editable = Boolean(briefAvailable && authority?.canAcquire === true && !locked && !loading && active)
  const selectionController = useRef(null)
  useLayoutEffect(() => () => { uploadController.current?.abort(); selectionController.current?.abort() },
    [editable, stamp, action?.actionKey, action?.enabled, sessionRevision])
  const readiness = buildDiscoveryContextReadiness(draft, { acquisitionProfile: profile, documentCount: urlReport ? 1 : documents.length })
  const documentAttempt = discovery?.acquisition?.documentAcquisition?.latestAttempt
  const websiteAttempt = discovery?.acquisition?.websiteAcquisition
  const websiteCounts = websiteAttempt
    && [websiteAttempt.sourceCount, websiteAttempt.acquiredSourceCount, websiteAttempt.failedSourceCount]
      .every(count => Number.isSafeInteger(count) && count >= 0 && count <= DISCOVERY_WEBSITE_SOURCE_MAX_COUNT)
    && websiteAttempt.sourceCount > 0
    && websiteAttempt.sourceCount === websiteAttempt.acquiredSourceCount + websiteAttempt.failedSourceCount
    && (websiteAttempt.status === 'ACQUIRED' && websiteAttempt.acquiredSourceCount > 0 && websiteAttempt.failedSourceCount === 0
      || websiteAttempt.status === 'PARTIAL' && websiteAttempt.acquiredSourceCount > 0 && websiteAttempt.failedSourceCount > 0
      || websiteAttempt.status === 'FAILED' && websiteAttempt.acquiredSourceCount === 0 && websiteAttempt.failedSourceCount > 0)
  const documentOutcomes = documentAttempt?.contractVersion === 'document-extraction-outcomes.v1'
    && Array.isArray(documentAttempt.items) && documentAttempt.items.length <= DISCOVERY_DOCUMENT_MAX_COUNT
    && new Set(documentAttempt.items.map(item => item?.inputIndex)).size === documentAttempt.items.length
    && documentAttempt.items.every(item => Number.isInteger(item?.inputIndex) && item.inputIndex >= 0
      && item.inputIndex < DISCOVERY_DOCUMENT_MAX_COUNT && ['SUCCEEDED', 'FAILED'].includes(item.status)
      && (item.status !== 'SUCCEEDED' || Number.isSafeInteger(item.evidenceObjectCount) && item.evidenceObjectCount >= 0))
    ? documentAttempt.items : null
  const websiteItems = websiteAttempt?.latestAttempt
  const websiteOutcomes = websiteCounts && websiteItems?.contractVersion === 'website-acquisition-outcomes.v1'
    && Array.isArray(websiteItems.items) && websiteItems.items.length === websiteAttempt.sourceCount
    && websiteItems.items.every((item, index) => item?.inputIndex === index && ['SUCCEEDED', 'FAILED'].includes(item.status)
      && typeof item.sourceId === 'string' && item.sourceId.length > 0 && item.sourceId.length <= 160
      && Number.isSafeInteger(item.evidenceObjectCount) && item.evidenceObjectCount >= 0
      && typeof item.retainedPrior === 'boolean'
      && (item.status !== 'FAILED' || item.evidenceObjectCount === 0 && item.reason === 'WEBSITE_ACQUISITION_FAILED')
      && (!item.retainedPrior || item.status === 'FAILED' && Number.isSafeInteger(item.retainedEvidenceObjectCount) && item.retainedEvidenceObjectCount >= 0))
    && websiteItems.items.filter(item => item.status === 'SUCCEEDED').length === websiteAttempt.acquiredSourceCount
    && new Set(websiteItems.items.map(item => item.sourceId)).size === websiteItems.items.length
    ? websiteItems.items : null
  const reason = locked ? 'This revision is locked. Inspect its sources or use the normal revision workflow for new acquisition.'
    : !briefAvailable ? 'Brief details unavailable for this revision. Refresh or inspect the existing workspace.'
      : !editable ? 'Acquisition authority or current scoped data is unavailable. Refresh before editing.'
        : busy ? 'Acquisition is in progress.' : preparing ? 'Preparing selected documents…'
          : stale ? 'The revision changed. Discard local changes and load the current brief before acquiring.'
            : blocked ? 'Refresh and inspect the current sources before retrying acquisition.'
              : websiteAddress.trim() ? 'Stage or clear the website address before acquiring.'
                : fileError || (documents.length && !uploadPolicy ? unavailableUploadPolicy : '') || (reportMode ? reportProblem : action && action.enabled !== true ? action.disabledReason || 'The delivered acquisition action is unavailable.' : readiness.reason)
  const controlsDisabled = !editable || busy || preparing || stale || blocked
  const promptSettings = configurationReady && configurationData.currency === 'CURRENT_BASIS' && savedConfiguration
    && Object.entries(researchContextSnapshot(savedDraft)).every(([key, value]) => savedConfiguration.context[key] === value)
    ? { sourceLabels: savedConfiguration.settings.sources.map(key => PUBLIC_RESEARCH_SOURCES.find(source => source.key === key).label),
      startingUrls: savedConfiguration.settings.startingUrls, instructions: savedConfiguration.settings.instructions } : null
  const canCopyPrompt = !controlsDisabled && Boolean(savedDraft.companyName?.trim())
  const change = (key, value) => { setDirty(true); setDraft(previous => ({ ...previous, [key]: value })) }
  const clearFiles = () => { preparation.current += 1; setDocuments([]); setReportFields(emptyCustomerResearchFields()); setReportUrl(''); setReportDelivery('file'); setFileError(''); if (fileInput.current) fileInput.current.value = '' }
  const changeReport = (key, value) => { setDirty(true); setReportFields(previous => ({ ...previous, [key]: value })) }
  const changeDocumentMode = event => {
    if (controlsDisabled || inFlight.current || editor || websiteAddress.trim()) return
    clearFiles(); setReportMode(event.target.value === 'research')
  }
  const chooseFiles = async (event) => {
    const files = Array.from(event.target.files || [])
    if (!files.length || !ownsResearchCommand() || !currentActive.current || controlsDisabled || inFlight.current || preparingRef.current || urlReport) return
    const operation = ++preparation.current
    const controller = new AbortController()
    selectionController.current = controller
    preparingRef.current = true; setPreparing(true); setFileError('')
    try {
      if (reportMode) {
        setReportFields(previous => ({ ...previous, rightsConfirmed: false }))
        const problem = documents.length ? 'Clear the selected report before choosing another.' : customerResearchFileProblem(files)
        if (problem) throw new Error(problem)
      }
      const ownsSelection = () => isCurrent() && preparation.current === operation && currentActive.current && !controller.signal.aborted
      if (!uploadPolicy) throw new Error(unavailableUploadPolicy)
      const prepared = await prepareDocumentSelection(documents, files, uploadPolicy, ownsSelection)
      if (ownsSelection()) { setDocuments(prepared); setDirty(true) }
    } catch (error) {
      if (isCurrent() && preparation.current === operation && !controller.signal.aborted) setFileError(error.message)
    } finally {
      if (selectionController.current === controller) selectionController.current = null
      if (isCurrent() && preparation.current === operation) { preparingRef.current = false; setPreparing(false); if (fileInput.current) fileInput.current.value = '' }
    }
  }
  const removeDocument = (index) => {
    if (!isCurrent() || controlsDisabled || preparingRef.current || inFlight.current) return
    setDocuments(previous => previous.filter((_, itemIndex) => itemIndex !== index))
    if (reportMode) setReportFields(emptyCustomerResearchFields())
    setFileError('')
    fileInput.current?.focus()
  }
  const refreshCurrent = async () => {
    if (!isCurrent() || inFlight.current || preparing) return
    const operationGeneration = generation.current
    setBusy(true)
    try {
      const refreshed = await refresh()
      if (!uploadPolicy && editable && isCurrent()) await policyRead.refetch()
      if (!isCurrent()) return
      if (generation.current !== operationGeneration || !currentActive.current) {
        setBlocked(true); setFeedback({ message: 'Context changed while refreshing. Refresh current acquisition data again before continuing.' }); return
      }
      if (refreshed) { if (isCurrent()) { setBlocked(Boolean(request.current)); setFeedback({ message: request.current ? 'Current data refreshed. Check the original acquisition request before starting another operation.' : 'Current acquisition data refreshed. Inspect Sources before retrying a previous request.' }) } }
      else if (isCurrent()) setFeedback({ error: true, message: 'Current acquisition data could not be verified. Try Refresh again.' })
    } finally { if (isCurrent()) setBusy(false) }
  }
  const performAcquisition = async (operation, lookup = false) => {
    if (!isCurrent() || !operation || inFlight.current || !currentActive.current) return
    const operationGeneration = generation.current
    const controller = new AbortController()
    uploadController.current = controller
    const owns = () => isCurrent() && generation.current === operationGeneration && currentActive.current && !controller.signal.aborted
    inFlight.current = true; setBusy(true); setBlocked(true)
    setFeedback({ message: lookup ? 'Checking the original acquisition request…' : 'Acquiring evidence through the existing governed service…' })
    status.current?.focus()
    let commandSent = lookup
    let references = []
    try {
      let receipt
      if (lookup) {
        receipt = await readOriginalAcquisitionRun({ scope, sessionRevision, requestKey: operation.requestKey, findRuns, getRun, owns })
      } else {
        const body = { ...operation.body }
        if (operation.files?.length) {
          const batch = await uploadDocuments(operation.files, scope, 'context', null, owns, controller.signal, policyRead.refetch)
          references = batch.references
          body.documentSources = references
          if (!owns()) throw new Error('The selected revision or upload authority changed.')
        }
        request.current = { requestKey: operation.requestKey }; setPendingRequest(true)
        commandSent = true
        const args = { ...scope, sessionRevision, disableAuthReplay: true, body }
        const response = operation.actionKey ? await execute({ ...args, actionKey: operation.actionKey }).unwrap() : await updateInputs(args).unwrap()
        receipt = acquisitionRunFromResponse(response, scope, operation.requestKey)
      }
      if (!receipt || !['SUCCEEDED', 'PARTIALLY_SUCCEEDED', 'FAILED'].includes(receipt.status)) {
        if (isCurrent()) setFeedback({ error: true, message: 'Acquisition response has no verified scoped terminal receipt. Check the original request or inspect Run history before continuing.' })
        return
      }
      request.current = null
      if (isCurrent()) { setPendingRequest(false); setRetryFrom(['FAILED', 'PARTIALLY_SUCCEEDED'].includes(receipt.status) ? receipt.runId : null) }
      if (!isCurrent()) return
      if (generation.current !== operationGeneration || !currentActive.current) {
        setFeedback({ message: 'Acquisition request completed after leaving Context. Refresh and inspect current sources before continuing.' }); return
      }
      if (receipt.canonicalSaved) { clearFiles(); setDirty(false) }
      const refreshed = await refresh()
      if (isCurrent()) {
        if (generation.current !== operationGeneration || !currentActive.current) {
          setFeedback({ message: 'Acquisition completed while Context changed. Refresh and inspect current sources before continuing.' }); return
        }
        setBlocked(!refreshed)
        setFeedback({ error: !refreshed || receipt.status === 'FAILED', message: `${acquisitionRunLabel(receipt)}. ${receipt.canonicalSaved ? refreshed ? 'Acquisition recorded. Inspect Sources and review the resulting evidence. No evidence was accepted by this action.' : 'Acquisition recorded, but current reads could not be verified. Refresh before continuing.' : 'This operation did not save the revision. Inspect its Run before preparing an explicit retry.'}` })
      }
    } catch (error) {
      const refused = commandSent && references.length > 0 && documentCommandRefused(error)
      if (!lookup && (!commandSent || refused)) {
        await releaseDocumentUploads(references, scope, 'context', null, sessionRevision)
      }
      if (refused) {
        if (isCurrent()) {
          request.current = null; setPendingRequest(false); setBlocked(false)
          setFeedback({ error: true, message: formatIntelligenceHubEvidenceError(error) })
        }
        return
      }
      if (!commandSent) {
        if (isCurrent()) { setBlocked(false); setFeedback({ error: true, message: `Document transfer stopped. ${error.message} The acquisition was not submitted.` }) }
        return
      }
      const receipt = !lookup && acquisitionRunFromError(error, scope, operation.requestKey)
      if (receipt && ['SUCCEEDED', 'PARTIALLY_SUCCEEDED', 'FAILED'].includes(receipt.status)) {
        request.current = null
        if (isCurrent()) { setPendingRequest(false); setRetryFrom(['FAILED', 'PARTIALLY_SUCCEEDED'].includes(receipt.status) ? receipt.runId : null) }
      }
      if (isCurrent()) setFeedback({ error: true, message: `${formatIntelligenceHubEvidenceError(error)} ${receipt ? `${acquisitionRunLabel(receipt)}.` : 'Execution outcome is unconfirmed. Check the original request before starting another operation.'} Refresh and inspect Sources before retrying; selected documents remain staged locally.` })
    } finally { uploadController.current = null; inFlight.current = false; if (isCurrent()) setBusy(false) }
  }
  const acquire = async event => {
    event.preventDefault()
    if (!ownsResearchCommand() || reason || inFlight.current || request.current || !['STANDARD', 'ENHANCED'].includes(profile)) return
    const requestKey = crypto.randomUUID()
    const operation = { requestKey, files: documents, actionKey: !reportMode && action ? String(action.governedAction || action.actionKey).trim().toUpperCase() : null,
      body: { inputs: buildDiscoveryInputsPayload(reportMode ? savedDraft : draft), acquisitionProfile: profile, expectedUpdatedAt: authority.runtimeUpdatedAt,
        requestKey, ...(retryFrom ? { predecessorRunId: retryFrom } : {}),
        ...(reportMode ? { customerSuppliedResearch: reportDeclaration.declaration } : {}),
        ...(urlReport ? { customerReportUrl: reportUrlRead.url } : {}) } }
    await performAcquisition(operation)
  }
  const startEditing = () => { restoreEditorFocus.current = true; setEditor({ companyName: draft.companyName, marketRegion: draft.marketRegion, targetOffer: draft.targetOffer, notes: draft.notes, profile, dirty, websiteSources: [...draft.websiteSources] }) }
  const cancelEditing = () => {
    if (!editor) return
    const { profile: previousProfile, dirty: previousDirty, websiteSources: previousWebsites, ...fields } = editor
    setDraft(previous => ({ ...previous, ...fields })); setProfile(previousProfile)
    setDirty(previousDirty || documents.length > 0 || JSON.stringify(previousWebsites) !== JSON.stringify(draft.websiteSources)); setEditor(null)
  }
  const validWebsite = (() => { try { const url = new URL(websiteAddress.trim()); return ['https:', 'http:'].includes(url.protocol) && Boolean(url.hostname) } catch { return false } })()
  const stageWebsite = () => {
    if (controlsDisabled || reportMode || !validWebsite || draft.websiteSources.filter(Boolean).length >= DISCOVERY_WEBSITE_SOURCE_MAX_COUNT) return
    change('websiteSources', [...draft.websiteSources.filter(Boolean), websiteAddress.trim()]); setWebsiteAddress('')
  }
  if (locked && !pendingRequest) return <div className="intelligence-hub__locked-context">
    <PostLockSubmissionPanel scope={{ runtimeInstanceId, customerId, tenantId }} renderer={renderer}
      contextKey={contextKey} route={availabilityRoute} canRead={availabilityReadAllowed} loading={availabilityLoading}
      error={availabilityError} active={active} locked />
    <Card variant="outlined"><Card.Header><h3>Context acquisition</h3></Card.Header><Card.Body>
      <Fieldset disabled><Fieldset.Legend>Acquisition for the locked revision</Fieldset.Legend><Fieldset.Content>
        <Input id={`${researchDescriptionId}-locked-website`} label="Website address" size="sm" value="" placeholder="Acquisition unavailable while locked" readOnly />
        <Button variant="outline" size="sm" disabled>Select evidence files</Button>
        <Button size="sm" disabled>Acquire new evidence</Button>
      </Fieldset.Content></Fieldset>
      <ButtonGroup stackOnMobile><Button size="sm" variant="outline" onClick={event => openInspection('Why evidence remains separate', event.currentTarget)}>Why separate?</Button>
        <Button size="sm" variant="outline" onClick={event => openInspection('Evidence intake and processing history', event.currentTarget)}>Runs and processing history</Button></ButtonGroup>
      <p>This revision is locked. New evidence stays outside its frozen basis until review and explicit successor admission.</p>
    </Card.Body></Card>
    {inspection && active && inspection !== 'Customer-supplied research prompt' ? <Dialog open onClose={closeInspection} size="lg" aria-label={inspection}>
      <Dialog.Header><h2>{inspection}</h2></Dialog.Header><Dialog.Body>
        {inspection === 'Evidence intake and processing history' ? <>
          <p>Inspect recorded acquisition Runs for this locked revision. Inspection does not acquire evidence or prepare a retry.</p>
          <AcquisitionRunHistory scope={scope} active={active && isCurrent()} locked canAcquire={false} busy={busy || preparing} />
        </> : <>
        <p>Later evidence is submitted outside locked membership. A human impact conclusion and explicit successor admission remain separate. Neither action changes the locked understanding.</p>
        <p>Submission availability comes from the server. A blocked or failed check does not mean there is no evidence.</p>
        </>}
      </Dialog.Body><Dialog.Footer><Button variant="outline" size="sm" onClick={closeInspection}>Back to Context</Button></Dialog.Footer>
    </Dialog> : null}
  </div>
  return <><form className="intelligence-hub__context-workspace intelligence-hub__acquisition" onSubmit={acquire}>
    <div className="intelligence-hub__context-boundary"><FiLock size={16} aria-hidden="true" /><span>{locked ? 'This revision is locked. Acquisition cannot change its frozen evidence. Separate post-lock availability is shown below.' : 'Gather evidence for this revision. Accepted understanding remains separate.'}</span><Button size="sm" variant="outline" onClick={event => openInspection('Publication and lock record', event.currentTarget)}>Why separate?<FiArrowUpRight size={14} aria-hidden="true" /></Button></div>
    <section className="intelligence-hub__context-brief">
      <header ref={briefHeader}><h2>Evidence gathering brief</h2>{!editor ? <Button size="sm" variant="outline" aria-label="Edit evidence gathering brief" disabled={!briefAvailable || controlsDisabled || reportMode} onClick={startEditing}>Edit</Button> : null}</header>
      {briefAvailable ? <>{!editor ? <dl className="intelligence-hub__context-brief-values">
        {[['companyName', 'Company name'], ['marketRegion', 'Market / region'], ['targetOffer', 'Product or service']].map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{draft[key]?.trim() || 'Missing'}</dd></div>)}
        <div><dt>Evidence gathering level</dt><dd>{profile === 'STANDARD' ? 'Standard' : profile === 'ENHANCED' ? 'Enhanced' : 'Unavailable'}</dd></div>
      </dl> : <div className="intelligence-hub__brief-editor">
        {[['companyName', 'Company name', 255], ['marketRegion', 'Market / region', 255], ['targetOffer', 'Product or service', 500]].map(([key,label,limit]) => <div key={key} className="intelligence-hub__brief-field"><label htmlFor={`context-${key}`}>{label}</label><Input id={`context-${key}`} size="sm" fullWidth maxLength={limit} value={draft[key] || ''} disabled={controlsDisabled} onChange={event => change(key,event.target.value)} /></div>)}
        <Select size="sm" label="Evidence gathering level" options={DISCOVERY_ACQUISITION_PROFILE_OPTIONS.map(option => ({...option,label:option.value === 'STANDARD' ? 'Standard' : option.value === 'ENHANCED' ? 'Enhanced' : 'Strategic · Coming soon'}))} value={profile} disabled={controlsDisabled} onChange={event => {setDirty(true);setProfile(event.target.value)}} />
        <div className="intelligence-hub__brief-notes"><label htmlFor="context-notes">Additional notes or instructions (optional)</label><Textarea id="context-notes" rows={3} size="sm" fullWidth maxLength={4000} value={draft.notes || ''} disabled={controlsDisabled} onChange={event => change('notes', event.target.value)} /></div>
        <p>{DISCOVERY_ACQUISITION_PROFILE_GUIDANCE[profile]?.summary} Apply stages this brief locally; it is saved when acquisition is submitted.</p>
        <div className="intelligence-hub__context-controls"><Button size="sm" variant="outline" disabled={controlsDisabled} onClick={() => setEditor(null)}>Apply brief</Button><Button size="sm" variant="outline" disabled={busy || preparing} onClick={cancelEditing}>Cancel</Button></div>
      </div>}{dirty ? <p>{reportMode && !briefChanged ? 'Report details are staged locally. No report has been uploaded.' : 'Brief edits are staged locally. Acquisition has not been submitted.'}</p> : null}</> : <p>Brief details unavailable for this revision.</p>}
      <div className="intelligence-hub__context-controls"><Button size="sm" variant="outline" disabled={!canCopyPrompt} onClick={event => openInspection('Customer-supplied research prompt', event.currentTarget)}>Preview research prompt</Button><small>Uses the saved brief. Review before copying to your chosen tool.</small></div>
    </section>
    <DirectWebResearchPanel scope={scope} brief={draft} active={active}
      disabled={controlsDisabled || reportMode || Boolean(editor) || Boolean(websiteAddress.trim())} onRecorded={refresh} />
    <div className="intelligence-hub__context-intake">
      <section><h2>Websites</h2>
        <div className="intelligence-hub__website-stage"><Input type="url" aria-label="Website address" placeholder="https://example.com" size="sm" fullWidth maxLength={500} value={websiteAddress} disabled={controlsDisabled || reportMode} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); stageWebsite() } }} onChange={event => setWebsiteAddress(event.target.value)} /><Button size="sm" variant="outline" aria-label="Stage website" disabled={controlsDisabled || reportMode || !validWebsite || draft.websiteSources.filter(Boolean).length >= DISCOVERY_WEBSITE_SOURCE_MAX_COUNT} onClick={stageWebsite}><FiPlus size={16} aria-hidden="true" /></Button></div>
        <p>{dirty && draft.websiteSources.some(Boolean) ? `${draft.websiteSources.filter(Boolean).length} website addresses in the local brief.` : 'No websites staged.'}</p>
        <details className="intelligence-hub__context-disclosure"><summary>Connected websites</summary><p>Historical sources remain in Sources; editing the brief does not remove previously acquired evidence.</p>
        {briefAvailable ? <div className="intelligence-hub__acquisition-fields">{draft.websiteSources.map((url,index) => <div key={index} className="intelligence-hub__acquisition-url"><Input label={`Website URL ${index+1}`} size="sm" id={`context-url-${index}`} fullWidth maxLength={500} value={url} disabled={controlsDisabled || reportMode} onChange={event => change('websiteSources',draft.websiteSources.map((value,i)=>i===index?event.target.value:value))} /><Button size="sm" variant="outline" disabled={controlsDisabled || reportMode} aria-label={`Remove website URL ${index+1}`} onClick={() => change('websiteSources',draft.websiteSources.length===1?['']:draft.websiteSources.filter((_,i)=>i!==index))}>Remove</Button></div>)}<Button size="sm" variant="outline" disabled={controlsDisabled || reportMode || draft.websiteSources.length>=DISCOVERY_WEBSITE_SOURCE_MAX_COUNT} onClick={() => change('websiteSources',[...draft.websiteSources,''])}>Add URL</Button></div> : <p>Website detail unavailable.</p>}
        <Button size="sm" variant="outline" onClick={()=>onSelectView('Sources')}>Inspect connected sources</Button>
        {websiteCounts ? <section aria-label="Latest website acquisition outcomes"><h3>Latest website acquisition</h3><p>{websiteAttempt.acquiredSourceCount} succeeded · {websiteAttempt.failedSourceCount} failed across {websiteAttempt.sourceCount} submitted websites.</p>{websiteOutcomes ? <ul>{websiteOutcomes.map(item=><li key={item.inputIndex}>Website {item.inputIndex+1}: {item.status==='SUCCEEDED'?`Succeeded · ${item.evidenceObjectCount} eligible evidence objects`:`Failed · ${item.retainedPrior?`Prior source retained with ${item.retainedEvidenceObjectCount} previous evidence objects.`:'Inspect the URL and retry.'}`}</li>)}</ul>:websiteItems?<p>Individual website outcomes unavailable.</p>:null}<p>These are the latest attempt’s outcomes. Inspect Sources for exact provenance; acquisition does not establish evidence sufficiency.</p></section>:websiteAttempt?<p>Latest website acquisition outcomes unavailable.</p>:null}</details>
      </section>
      <section><h2>{reportMode ? 'Customer-supplied research' : 'Document batch'}</h2>
        <Select size="sm" label="Document handling" value={reportMode ? 'research' : 'extract'} disabled={controlsDisabled || Boolean(editor) || Boolean(websiteAddress.trim())} onChange={changeDocumentMode}
          helperText={websiteAddress.trim() ? 'Clear or stage the website entry before changing document handling.' : undefined}
          options={[{ value: 'extract', label: 'Evidence extraction' }, { value: 'research', label: 'Customer-supplied research' }]} />
        {reportMode ? <Select size="sm" label="Report delivery" value={reportDelivery} disabled={controlsDisabled} options={[
          { value: 'file', label: 'Upload report file' }, { value: 'url', label: 'Direct public report URL' },
        ]} onChange={event => { if (!ownsResearchCommand() || controlsDisabled) return; clearFiles(); setReportDelivery(event.target.value); setDirty(true) }} /> : null}
        {urlReport ? <>
          <Input id="context-report-url" label="Public report file URL" type="url" size="sm" fullWidth maxLength={500} value={reportUrl} disabled={controlsDisabled}
            onChange={event => { if (!ownsResearchCommand() || controlsDisabled) return; preparation.current++; setReportUrl(event.target.value); setReportFields(previous => ({ ...previous, rightsConfirmed: false })); setDirty(true) }} />
          <p>One direct public HTTPS TXT, DOCX, PDF or PPTX report. Retrieval requires a recorded Product/Governance source-access basis. Login, redirects, query parameters and HTML share pages are unavailable; export and upload the file instead.</p>
        </> : <>
        <p>{uploadPolicy ? `${documents.length} of ${reportMode ? 1 : uploadPolicy.maxFiles} files staged` : unavailableUploadPolicy}</p>
        {editable && !uploadPolicy ? <DocumentUploadPolicyRetry read={policyRead} /> : null}
        <input ref={fileInput} id="context-documents" className="sr-only" type="file" aria-label={reportMode ? 'Select one research report (TXT, DOCX, PDF or PPTX)' : `Select documents (${uploadLimitsLabel(uploadPolicy)})`} multiple={!reportMode} accept={reportMode ? CUSTOMER_RESEARCH_ACCEPT : documentAccept(uploadPolicy)} disabled={controlsDisabled || !uploadPolicy} onChange={chooseFiles} />
        <Button size="sm" variant="outline" className="intelligence-hub__select-files" aria-label={reportMode ? 'Select research report' : 'Select evidence files'} disabled={controlsDisabled || !uploadPolicy || reportMode && documents.length > 0} onClick={()=>fileInput.current?.click()}><FiPlus size={14} aria-hidden="true" />{reportMode ? 'Select report' : 'Select files'}</Button>
        {documents.length ? <ul className="intelligence-hub__staged-documents" aria-label="Selected acquisition documents">{documents.map((document,index)=><li key={index}><span>{document.fileName} · {formatDocumentSize(document.sizeBytes)} · Staged locally</span><Button size="sm" variant="outline" disabled={controlsDisabled} aria-label={`Remove staged document ${index+1}: ${document.fileName}`} onClick={()=>removeDocument(index)}>Remove</Button></li>)}</ul>:null}
        {fileError ? <p role="alert">{fileError}</p>:null}
        {documents.length || fileError ? <Button size="sm" variant="outline" disabled={busy || preparing} onClick={clearFiles}>Clear selected files</Button>:null}
        </>}
        {reportMode ? <div className="intelligence-hub__acquisition-fields">
          <p>{urlReport ? 'Supply only the report URL you are authorised to provide. StorylineOS retrieves that single permitted file; it does not follow citation links.' : 'Upload research you obtained separately. This upload does not fetch websites or citation links.'} Your saved brief and existing evidence are preserved. New evidence awaits human review.</p>
          <p>Successful AM02 report intake retains the exact original and hash under the approved 30-day Development/Test policy. Preparing a file or URL is local and does not confirm storage. Production retention remains separate.</p>
          <Input id="context-report-rights" label="Permission or ownership reference" size="sm" fullWidth required maxLength={1000} value={reportFields.rightsReference} disabled={controlsDisabled} onChange={event => changeReport('rightsReference', event.target.value)} />
          <Tickbox size="sm" label="I have the right to supply this report and permit its 30-day Development/Test retention" checked={reportFields.rightsConfirmed} disabled={controlsDisabled} onChange={event => changeReport('rightsConfirmed', event.target.checked)} />
          <p>This is your declaration, not independent permission or evidence verification. Leave it unconfirmed when the basis is unknown.</p>
          {[['tool', 'Declared tool (optional)', 120], ['model', 'Declared model/version (optional)', 120], ['searchMethod', 'Declared research method (optional)', 1000]].map(([key, label, limit]) =>
            <Input key={key} id={`context-report-${key}`} label={label} size="sm" fullWidth maxLength={limit} value={reportFields[key]} disabled={controlsDisabled} onChange={event => changeReport(key, event.target.value)} />)}
          <Textarea label="Declared citation URLs (optional, one per line)" size="sm" fullWidth rows={3} maxLength={10020} value={reportFields.citationUrls} disabled={controlsDisabled} onChange={event => changeReport('citationUrls', event.target.value)} />
          <p>Blank tool/model/method details remain unknown. Declared links are not fetched or claimed to be a complete citation list; the original report retains its content.</p>
        </div> : null}
        <details className="intelligence-hub__context-disclosure"><summary>File limits</summary><p>{reportMode ? `One TXT, DOCX, PDF or PPTX report${uploadPolicy ? `, up to ${uploadPolicy.maxFileBytes / 1000000} MB or ${uploadPolicy.maxPptxBytes / 1000000} MB for PPTX` : ''}. Clear the selection before choosing another report. Permission confirmation resets for a new file.` : uploadLimitsLabel(uploadPolicy)}</p>{!reportMode ? <><p>Further selections add to this batch. Identical files are included once.</p><p>{DOCUMENT_EXTRACTION_STORAGE_NOTE}</p></> : null}
        {documentOutcomes?<section aria-label="Latest document extraction outcomes"><h3>Latest document extraction</h3><p>Each result refers to an input in the latest attempt. Successful extraction does not establish evidence sufficiency.</p><ul>{documentOutcomes.map(item=><li key={item.inputIndex}>Input {item.inputIndex+1}: {item.status==='SUCCEEDED'?`Succeeded · ${item.evidenceObjectCount} eligible evidence objects`:'Failed · Choose a supported readable file and retry.'}</li>)}</ul></section>:documentAttempt?<p>Latest document extraction outcomes unavailable.</p>:null}</details>
      </section>
      <section><h2>Evidence continuity</h2><strong className="intelligence-hub__continuity-number">{countsLoading?'Loading…':evidenceStatusCounts?.accepted??'Unavailable'}</strong><p>Accepted evidence retained in the selected revision.</p><p>New evidence and interpretation stay separate from published understanding.</p>
        <Button size="sm" variant="outline" onClick={event=>openInspection('Evidence intake and processing history',event.currentTarget)}>Runs and processing history<FiArrowUpRight size={14} aria-hidden="true" /></Button>
      </section>
    </div>
    <div className="intelligence-hub__context-submit"><div ref={status} tabIndex={-1} role="status" className="intelligence-hub__decision-feedback">{feedback?.message || reason || (reportMode ? 'Ready to submit the declared report. Evidence remains pending human review.' : 'Ready to acquire. Resulting evidence still requires human review.')}</div><Button size="sm" type="submit" disabled={Boolean(reason)||!['STANDARD','ENHANCED'].includes(profile)}>{busy?'Acquiring…':urlReport ? 'Retrieve research report' : reportMode ? 'Upload research report' : 'Acquire new evidence'}<FiArrowRight size={14} aria-hidden="true" /></Button></div>
    {feedback?.error && reason ? <p>{reason}</p>:null}
    {(pendingRequest||blocked||stale||retryFrom||dirty||documents.length>0) ? <div className="intelligence-hub__context-controls">
      <Button size="sm" variant="outline" disabled={busy||preparing} onClick={refreshCurrent}>Refresh acquisition data</Button>
      {pendingRequest?<Button size="sm" variant="outline" disabled={busy||preparing||!active} onClick={()=>performAcquisition(request.current, true)}>Check original acquisition request</Button>:null}
      {retryFrom?<p>Next acquisition explicitly retries Run {retryFrom} with a new request identity.</p>:null}
      <Button size="sm" variant="outline" disabled={busy||preparing||!dirty&&!documents.length} onClick={()=>{setDraft(draftFrom(discovery));setProfile(discovery?.acquisitionProfile||'STANDARD');setBasis(stamp);setDirty(false);clearFiles();setReportMode(false)}}>Discard local changes</Button>
    </div>:null}
    <footer className="intelligence-hub__context-footer"><Button size="sm" variant="outline" onClick={()=>onSelectView('Overview')}><FiArrowLeft size={14} aria-hidden="true" />Overview</Button><small>Navigation does not approve evidence or change the revision.</small><Button size="sm" variant="outline" onClick={()=>onSelectView('Sources')}>Sources<FiArrowRight size={14} aria-hidden="true" /></Button></footer>
    {inspection && active && inspection !== 'Customer-supplied research prompt' ? <Dialog open onClose={closeInspection} size="lg" className="intelligence-hub__inspection-dialog" aria-label={inspection||'Context inspection'}><Dialog.Header><h2>{inspection}</h2></Dialog.Header><Dialog.Body>
      {inspection !== 'Customer-supplied research prompt' ? <Select size="sm" label="Record" className="intelligence-hub__inspection-record" value={inspection||''} options={[{value:inspection||'',label:inspection||''}]} onChange={()=>{}} /> : null}
      {inspection==='Publication and lock record'?<><dl className="intelligence-hub__inspection-facts"><div><dt>Selected revision</dt><dd>{renderer?.runtimeInstance?.name||'Selected workspace'} · {renderer?.revision?.revisionNumber?`R${renderer.revision.revisionNumber}`:'Revision unavailable'}</dd></div><div><dt>Lock state</dt><dd>{locked?'Locked':'Not locked'}</dd></div><div><dt>Frozen evidence membership and versions</dt><dd>Not supplied</dd></div><div><dt>Snapshot integrity</dt><dd>Not independently verified</dd></div></dl><p>Only an explicit authorised successor can change a locked revision. Acquisition and evidence acceptance remain separate.</p></>:<><p>Acquisition is separate from recomputation and source inspection. Recorded executions are inspected through their existing scoped receipts.</p>
      <AcquisitionRunHistory scope={scope} active={active && Boolean(inspection) && isCurrent()} locked={locked} canAcquire={authority?.canAcquire===true} busy={busy||preparing||pendingRequest} canRetryResearch={() => false} onRetry={run=>{if (!ownsResearchCommand() || !currentActive.current) return; if (isControlledAcquisitionRun(run) || isProviderFreeSearchRun(run) || isPublicResearchRun(run)) return; setRetryFrom(run.runId);setBlocked(true);setFeedback({message:`Retry prepared for Run ${run.runId}. Refresh current acquisition data, inspect inputs and staged documents, then submit a new explicit operation.`});closeInspection()}} /><p>Sources connected: {sourceSummaryLoading?'Loading…':sourceSummary?.uniqueSourceCount??'Unavailable'} · Documents processed: {sourceProcessingLabel(sourceSummary,sourceSummaryLoading)}</p><p>{sourceProcessingExplanation(sourceSummary)}</p><p>Snapshot continuity receipt unavailable. Recorded evidence and decisions remain attached to their revision.</p><p>Accepted evidence: {countsLoading?'Loading…':evidenceStatusCounts?.accepted??'Unavailable'} · Evidence awaiting review: {countsLoading?'Loading…':evidenceStatusCounts?.pending??'Unavailable'}</p></>}
    </Dialog.Body><Dialog.Footer><Button size="sm" variant="outline" onClick={closeInspection}>Back to Context</Button></Dialog.Footer></Dialog> : null}
    {inspection === 'Customer-supplied research prompt' && active ? <CustomerResearchPrompt
      savedBrief={savedDraft} savedSettings={promptSettings} scope={{ ...scope, stateVersion: renderer?.runtimeInstance?.stateVersion, sessionRevision }}
      basisUpdatedAt={stamp} active={active} disabled={!canCopyPrompt} stagedChanges={Boolean(briefChanged || editor)} onClose={closeInspection} /> : null}
  </form><PostLockSubmissionPanel scope={{ runtimeInstanceId, customerId, tenantId }} renderer={renderer}
    contextKey={contextKey} route={availabilityRoute} canRead={availabilityReadAllowed} loading={availabilityLoading}
    error={availabilityError} active={active} locked={locked} /></>
}
