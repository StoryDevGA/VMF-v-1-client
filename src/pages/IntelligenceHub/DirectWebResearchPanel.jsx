import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../../components/Button'
import { Textarea } from '../../components/Textarea'
import { Tickbox } from '../../components/Tickbox'
import { PUBLIC_RESEARCH_SOURCES } from '../../constants/publicResearchSources.js'
import { getSessionRevision, subscribeToSession } from '../../utils/tokenStorage.js'
import { normalizeWebsiteSourceDrafts } from '../../utils/discoveryAcquisition.js'
import { useStartWebResearchRunMutation, useGetWebResearchRunsQuery, useGetWebResearchRunQuery } from '../../store/api/runtimeInstanceApi.js'
import { DIRECT_RESEARCH_CATEGORIES, buildDirectResearchInput, isWebResearchId, readWebResearchRun,
  webResearchInputKey, webResearchInputProblem } from './webResearchRun.js'

export default function DirectWebResearchPanel(props) {
  const sessionRevision = useSyncExternalStore(subscribeToSession, getSessionRevision, getSessionRevision)
  return <ScopedDirectWebResearchPanel key={JSON.stringify([props.scope, sessionRevision])} {...props} sessionRevision={sessionRevision} />
}
function ScopedDirectWebResearchPanel({ scope, sessionRevision, brief, active, disabled, onRecorded }) {
  const [params, setParams] = useSearchParams(), [categories, setCategories] = useState([])
  const [busy, setBusy] = useState(false), [feedback, setFeedback] = useState(''), [uncertainInput, setUncertainInput] = useState(null)
  const frame = useRef(null), inFlight = useRef(false), epoch = useRef(0)
  const requestKeys = params.getAll('webResearchRequestKey'), runIds = params.getAll('webResearchRunId')
  const requestKey = requestKeys.length === 1 && isWebResearchId(requestKeys[0]) ? requestKeys[0] : null
  const runId = runIds.length === 1 && isWebResearchId(runIds[0]) ? runIds[0] : null
  const routeSignature = JSON.stringify([requestKeys, runIds])
  const routeOwner = useRef({ signature: routeSignature })
  useLayoutEffect(() => {
    if (routeOwner.current.signature !== routeSignature) routeOwner.current = { signature: routeSignature }
  }, [routeSignature])
  const invalidReference = requestKeys.length > 0 && !requestKey || runIds.length > 0 && !runId
  const readable = active && Boolean(scope.runtimeInstanceId && scope.customerId && scope.tenantId)
  const lookup = useGetWebResearchRunsQuery({ ...scope, sessionRevision, requestKey }, { skip: !readable || !requestKey || Boolean(runId), refetchOnMountOrArgChange: true })
  const detail = useGetWebResearchRunQuery({ ...scope, sessionRevision, runId }, { skip: !readable || !runId, refetchOnMountOrArgChange: true })
  const read = runId ? detail : lookup
  const run = !invalidReference && !read.error && !read.isFetching ? readWebResearchRun(read.currentData?.data?.run, scope, runId) : null
  const [start] = useStartWebResearchRunMutation()
  const input = buildDirectResearchInput(brief, categories, normalizeWebsiteSourceDrafts(brief).find(Boolean) || '')
  const inputKey = webResearchInputKey(input), problem = webResearchInputProblem(input)
  const sameActive = run?.active && webResearchInputKey(run.input) === inputKey
  const blocked = Boolean(problem || sameActive || uncertainInput === inputKey || invalidReference)
  const allowed = readable && !disabled && getSessionRevision() === sessionRevision
  const token = Symbol('direct-research-command')
  useLayoutEffect(() => {
    frame.current = { token, active, allowed, inputKey }
    return () => { if (frame.current?.token === token) frame.current = null }
  })
  useLayoutEffect(() => { if (!active) epoch.current += 1 }, [active])
  const owned = () => frame.current?.token === token && frame.current.active && getSessionRevision() === sessionRevision
  const submit = async () => {
    if (!owned() || !allowed || blocked || inFlight.current) return
    const key = crypto.randomUUID(), operationEpoch = epoch.current
    const owner = { signature: JSON.stringify([[key], []]) }
    routeOwner.current = owner
    const activityCurrent = () => frame.current?.active && epoch.current === operationEpoch && getSessionRevision() === sessionRevision
    const current = () => activityCurrent() && routeOwner.current === owner
    inFlight.current = true; setBusy(true); setFeedback('Start submitted. Waiting for its saved Run; no progress is inferred.')
    setParams(previous => { const next = new URLSearchParams(previous); next.set('webResearchRequestKey', key); next.delete('webResearchRunId'); return next })
    try {
      const response = await start({ ...scope, sessionRevision, body: { requestKey: key, input } }).unwrap()
      if (!current()) return
      const saved = readWebResearchRun(response?.data?.run, scope)
      if (!saved || webResearchInputKey(saved.input) !== inputKey || typeof response?.data?.replay !== 'boolean') throw new Error('The returned research Run could not be verified.')
      setUncertainInput(null)
      owner.signature = JSON.stringify([[key], [saved.runId]])
      setParams(previous => { const next = new URLSearchParams(previous); next.set('webResearchRequestKey', key); next.set('webResearchRunId', saved.runId); return next })
      setFeedback(response.data.replay ? 'The existing Run was returned. Refresh its saved result.' : 'The Run was saved. Refresh its recorded result below.')
    } catch (error) {
      if (current()) { setUncertainInput(inputKey); setFeedback(`${error?.data?.error?.message || 'The Start outcome is unconfirmed.'} Refresh the original request. No request is resubmitted automatically.`) }
    } finally { inFlight.current = false; if (activityCurrent()) setBusy(false) }
  }
  const refresh = async () => {
    if (!owned() || !readable || read.isFetching || read.isUninitialized || !requestKey && !runId) return
    const operationEpoch = epoch.current, owner = routeOwner.current
    const current = () => frame.current?.active && epoch.current === operationEpoch && getSessionRevision() === sessionRevision
      && routeOwner.current === owner
    try {
      const response = await read.refetch().unwrap()
      if (!current()) return
      const saved = readWebResearchRun(response?.data?.run, scope, runId)
      if (saved) { setUncertainInput(null); if (!saved.active) await onRecorded?.() }
    } catch { if (current()) setFeedback('The saved research result could not be read. No new request was submitted.') }
  }
  return <section className="intelligence-hub__research-availability" aria-label="Direct public web research">
    <h2>Public web research</h2><p>Uses the current Context brief and its first website. Select categories, then explicitly Start. The saved Run and result object are shown below.</p>
    {PUBLIC_RESEARCH_SOURCES.filter(source => DIRECT_RESEARCH_CATEGORIES.includes(source.key)).map(source => <Tickbox key={source.key} label={source.label} checked={categories.includes(source.key)} disabled={!allowed || busy}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }}
      onChange={event => { if (owned() && allowed && !inFlight.current) setCategories(previous => event.target.checked ? [...previous, source.key] : previous.filter(key => key !== source.key)) }} />)}
    {problem ? <p>{problem}</p> : null}{sameActive ? <p>This input already has a running Run. Change the brief or categories to start a different request.</p> : null}
    <Button type="button" size="sm" disabled={!allowed || blocked || busy} loading={busy} onClick={submit}>Start research</Button>
    <Button type="button" size="sm" variant="outline" disabled={!readable || read.isFetching || !requestKey && !runId || invalidReference} onClick={refresh}>Refresh saved research Run</Button>
    {feedback ? <p role="status">{feedback}</p> : null}{requestKey ? <p>Research request: <code>{requestKey}</code></p> : null}
    {invalidReference ? <p role="alert">Invalid research reference. Opening this view never submits research.</p> : null}
    {requestKey || runId ? read.isFetching ? <p role="status">Reading the saved research Run…</p> : run ? <>
      <p>Recorded status: {run.status}</p><p>Discoveries and model output are not captured page originals, verified facts or accepted evidence.</p>
      <Textarea label="Saved web research result object" value={JSON.stringify(run, null, 2)} readOnly rows={16} fullWidth />
    </> : <p role="alert">{!read.error && read.currentData?.data?.run === null ? 'No saved Run was found for the original request yet. Refresh; no new Start is submitted.' : 'The saved Run is unavailable or inconsistent. Refresh before relying on it.'}</p> : null}
  </section>
}
