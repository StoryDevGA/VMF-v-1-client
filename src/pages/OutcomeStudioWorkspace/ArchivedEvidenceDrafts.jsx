import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useTenantContext } from '../../hooks/useTenantContext.js'
import { Button } from '../../components/Button'
import { Status } from '../../components/Status'
import { MdVisibility } from 'react-icons/md'
import WorkingDraftPreview, { WorkingDraftRow } from './WorkingDraftPreview.jsx'
import { useGetArchivedEvidencePreviewQuery, useSaveArchivedEvidencePreviewMutation } from '../../store/api/runtimeInstanceApi.js'
import { getSessionRevision } from '../../utils/tokenStorage.js'

export default function ArchivedEvidenceDrafts({ synthesis = false, handoff = false, sessionRevision }) {
  const { runtimeInstanceId } = useParams()
  const { customerId, tenantId } = useTenantContext()
  const scope = { runtimeInstanceId, customerId, tenantId, synthesis, handoff, sessionRevision }
  const { currentData, isFetching, isError, refetch } = useGetArchivedEvidencePreviewQuery(
    scope,
    { skip: !customerId || !tenantId, refetchOnMountOrArgChange: true },
  )
  const verified = currentData?.data?.status === 'INPUTS_VERIFIED'
  const draft = currentData?.data?.draft
  const runtimeHandoffStatus = currentData?.data?.runtimeHandoffStatus
  const blocker = currentData?.data?.blockers?.[0]
  const intake = draft?.framework_state?.website_analysis?.report_brief?.outcome_studio_request_payload?.customerIntake
  const [save, saveState] = useSaveArchivedEvidencePreviewMutation()
  const [openedDraftId, setOpenedDraftId] = useState(null)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const saveAndRefresh = async () => {
    const result = await save(scope)
    if (result.data && mounted.current && getSessionRevision() === sessionRevision) await refetch()
  }

  const preview = draft && (
    <article aria-label="Saved preview">
      <h2>{draft.title}</h2>
      <p>Pending human review · Not certified</p>
      {intake?.status === 'NOT_SUPPLIED' && <p>Customer intake: none supplied. {intake.reason}</p>}
      {draft.sections ? draft.sections.map(section => (
        <section key={section.title}>
          <h3>{section.title}</h3>
          {section.executiveSnapshot && <p><strong>Executive snapshot. </strong>{section.executiveSnapshot} {section.claims.map((item, index) => (
            <span key={item.evidenceId}> <a href={item.url}>Snapshot source {index + 1}</a></span>
          ))}</p>}
          {section.paragraphs?.map(text => <p key={text}>{text}</p>)}
          {section.claims?.map((item, index) => <div key={item.evidenceId}>
            <p>{item.claim} <a href={item.url}>Homepage source {index + 1}</a></p>
            <p>Archived source assertion; not independently verified. Evidence <code>{item.evidenceId}</code>.</p>
          </div>)}
          {section.evidence?.map((item, index) => <figure key={item.evidenceId}>
            <blockquote>{item.excerpt}</blockquote>
            <figcaption><a href={item.url}>Névé homepage excerpt {index + 1}</a> · Archived {item.retrievedAt}
              <p>Evidence <code>{item.evidenceId}</code> · Source <code>{item.sourceId}</code></p>
              <p>Extracted-text span {item.span.start}–{item.span.end} ({item.span.coordinateSystem}); no original page-coordinate claim.</p>
              <p>Excerpt hash <code>{item.excerptHash}</code></p>
              <p>Source hash <code>{item.sourceHash}</code> · Capture hash <code>{item.captureTextHash}</code></p>
              <p>Currentness: {item.currentness || 'Not recorded'}. Section mapping: {item.mappingStatus}.</p>
            </figcaption>
          </figure>)}
          {section.qualifications?.map(item => <div key={item.evidenceId}>
            <p><code>{item.evidenceId}</code>: {item.qualifications.join('; ')}</p>
            <p>Limitations: {item.limitations || 'Not recorded'}. Confidence: {item.recordedConfidence ?? 'Not recorded'}.</p>
            <p>Permitted interpretation: {item.permittedInterpretation || 'Not recorded'}.</p>
            {item.prohibitedInterpretations?.length > 0 && <p>Prohibited interpretations: {item.prohibitedInterpretations.join('; ')}</p>}
            <p>Unresolved fields: {item.unknowns.map(unknown => `${unknown.field} (${unknown.reason})`).join('; ')}.</p>
          </div>)}
        </section>
      )) : <>
      {draft.executiveSnapshot && <>
        <h3>Executive snapshot</h3>
        <p>{draft.executiveSnapshot} {draft.positioning.map((item, index) => (
          <span key={item.evidenceId}> <a href={item.url}>Source {index + 1}</a></span>
        ))}</p>
      </>}
      {draft.positioning?.map((item, index) => (
        <p key={item.evidenceId}>{item.claim} <a href={item.url}>Homepage source {index + 1}</a></p>
      ))}
      <p>{draft.buyerComprehension}</p>
      {draft.nextStep && <><h3>StorylineOS next step</h3><p>{draft.nextStep}</p></>}
      {draft.limitations.map(limitation => <p key={limitation}>{limitation}</p>)}
      {draft.evidence.map((item, index) => (
        <figure key={item.evidenceId}>
          <blockquote>{item.excerpt}</blockquote>
          <figcaption><a href={item.url}>Névé homepage excerpt {index + 1}</a> · Archived {item.retrievedAt.slice(0, 10)}</figcaption>
        </figure>
      ))}
      </>}
      <p>Draft reference <code>{draft.draftId}</code></p>
      <p>Draft hash <code>{draft.draftHash}</code></p>
    </article>
  )

  return (
    <section className="outcome-studio-workspace__panel" aria-label="Outcome Studio working drafts">
      <h2>Working Drafts</h2>
      {isFetching && <p role="status">Checking preview inputs…</p>}
      {!isFetching && (isError || !verified) && <div role="alert">
        <Status variant="error" showIcon>{!isError && blocker?.message || 'The preview is unavailable for this workspace.'}</Status>
        <p>{!isError && blocker?.nextAction || 'Check the selected workspace and ask your administrator to verify access, archived receipts and Pack bindings before retrying.'}</p>
      </div>}
      {!isFetching && !isError && verified && !draft && !handoff && !synthesis && (
        <Button disabled={saveState.isLoading} onClick={saveAndRefresh}>Save preview draft</Button>
      )}
      {!isFetching && !isError && verified && currentData?.data?.successorAvailable && runtimeHandoffStatus === 'VERIFIED' && (
        <Button disabled={saveState.isLoading} onClick={saveAndRefresh}>Save completed handoff</Button>
      )}
      {saveState.isError && <div role="alert"><p>The preview draft could not be saved.</p><p>Reload the workspace and ask your administrator to verify the evidence and draft bindings before retrying.</p></div>}
      {!isFetching && !isError && verified && draft && (
        <section className="outcome-studio-workspace__panel" aria-label="Working draft">
          <ul className="outcome-studio-workspace__items" aria-label="Working drafts">
            <WorkingDraftRow
              title={draft.title}
              actions={<Button variant="outline" size="sm" leftIcon={<MdVisibility aria-hidden="true" />} onClick={() => setOpenedDraftId(draft.draftId)}>Preview</Button>}
            >
              <Status variant="warning" size="sm">Pending human review · Not certified</Status>
            </WorkingDraftRow>
          </ul>
          {openedDraftId === draft.draftId && (
            <WorkingDraftPreview
              key={draft.draftId}
              title={draft.title}
              available
              content={preview}
              governance={<>
                <p>Pending human review · Not certified</p>
                <p>Approval, finalisation and publication are unavailable.</p>
                <p>Archived Review is stale. Frozen evidence remains unassigned.</p>
                <ul>{Object.entries(draft.stages).map(([stage, result]) => (
                  <li key={stage}>{stage}: {result.status} · Provider-free deterministic composition</li>
                ))}</ul>
                <p>Manifest hash <code>{draft.manifestHash}</code></p>
                {draft.handoffHash && <p>Website Analysis handoff hash <code>{draft.handoffHash}</code></p>}
                {runtimeHandoffStatus === 'VERIFIED' && <p>Runtime handoff verified</p>}
                {draft.outputContract && <>
                  <p>Audience: {draft.outputContract.audience.label} · {draft.outputContract.audience.asset} v{draft.outputContract.audience.version}</p>
                  <p>{draft.outputContract.tone}</p>
                  <p>{draft.outputContract.format}</p>
                  <p>Output contract hash <code>{draft.outputContractHash}</code></p>
                  <p>Saved iteration {draft.iterationNumber} · Audit <code>{draft.auditId}</code></p>
                </>}
              </>}
            />
          )}
        </section>
      )}
    </section>
  )
}
