import { describe, expect, it } from 'vitest'
import { buildDirectResearchInput, directResearchUrl, readWebResearchRun, webResearchInputKey, webResearchInputProblem } from './webResearchRun.js'

// Invented records are unit-only; no application research is dispatched here.
const scope = { customerId: 'a'.repeat(24), tenantId: 'b'.repeat(24), runtimeInstanceId: 'unit-runtime' }
const input = { companyName: 'Unit company', websiteUrl: 'https://unit.example/', productService: 'Unit service', marketRegion: 'Unit region', researchBrief: 'Unit research instructions', categories: ['WEBSITE'] }
const discovery = () => ({ provider: 'OPENAI', model: 'unit-model', requestedModel: 'unit-model', responseId: 'unit-response',
  endpoint: 'https://api.openai.com/v1/responses', requestHash: 'a'.repeat(64), responseHash: 'b'.repeat(64),
  requestedAt: '2026-11-27T12:00:00Z', receivedAt: '2026-11-27T12:00:01Z', requestId: null, httpStatus: 200,
  passages: [{ messageIndex: 1, contentIndex: 0, text: 'Unit discovery, not an original.', citations: [{ url: 'https://unit.example/', start: 0, end: 4 }] }],
  discoveries: [{ url: 'https://unit.example/', title: 'Unit pointer', cited: true }], limitations: [], evidenceStatus: 'DISCOVERY_ONLY' })
const run = () => ({ contractVersion: 'web-research.v1', scope: { ...scope, runtimeInstanceId: 'c'.repeat(24), runtimeInstanceKey: scope.runtimeInstanceId },
  runId: '12345678-1234-4123-8123-123456789abc', attemptId: '12345678-1234-4123-8123-123456789abd', status: 'RUNNING', active: true,
  input, provider: 'OPENAI', model: 'unit-model', createdAt: '2026-11-27T12:00:00Z', deadlineAt: '2026-11-27T12:05:00Z',
  completedAt: null, result: null, reason: null, admissionAuditId: 'd'.repeat(24), terminalAuditId: null })
const terminal = (status, result) => ({ ...run(), status, active: false, completedAt: '2026-11-27T12:00:02Z', terminalAuditId: 'e'.repeat(24), result,
  reason: ['FAILED', 'INTERRUPTED'].includes(status) ? 'WEB_RESEARCH_TIMEOUT' : null })
describe('direct research contract', () => {
  it('maps only current Context inputs and selected categories, preserving explicit instructions', () => {
    const value = buildDirectResearchInput({ companyName: ' Unit company ', targetOffer: ' Unit service ', marketRegion: ' Unit region ', notes: 'Keep this restriction.' }, ['WEBSITE', 'NEWS'], 'https://unit.example')
    expect(value).toEqual({ ...input, websiteUrl: 'https://unit.example', researchBrief: 'Keep this restriction.', categories: ['NEWS', 'WEBSITE'] })
    expect(webResearchInputProblem(value)).toBe('')
    expect(webResearchInputKey(value)).toBe(webResearchInputKey({ ...value, websiteUrl: 'https://unit.example/#fragment', categories: ['WEBSITE', 'NEWS'] }))
  })
  it('uses the factual Context fields as the brief when notes are empty', () => {
    expect(buildDirectResearchInput({ companyName: 'Company', targetOffer: 'Service', marketRegion: 'Region', notes: '' }, [], '').researchBrief)
      .toBe('Company: Company\nProduct or service: Service\nMarket / region: Region')
  })
  it.each(['http://unit.example/', 'https://user:password@unit.example/', 'https://unit.example:444/', 'https://localhost/'])('rejects unsupported website %s', url => expect(directResearchUrl(url)).toBeNull())
  it.each(['companyName', 'websiteUrl', 'productService', 'marketRegion', 'researchBrief'])('requires %s', field => expect(webResearchInputProblem({ ...input, [field]: '' })).not.toBe(''))
  it.each([[], ['LINKEDIN'], ['REGISTRY'], ['WEBSITE', 'WEBSITE']])('rejects unsupported or missing direct categories %j', categories => expect(webResearchInputProblem({ ...input, categories })).not.toBe(''))
  it('reads a running record, and keeps historical discovery distinct from source evidence', () => {
    expect(readWebResearchRun(run(), scope)).toEqual(run())
    const saved = terminal('DISCOVERED', discovery())
    expect(readWebResearchRun(saved, scope, saved.runId)).toBe(saved)
  })
  it.each(['DISCOVERY', 'SOURCE_SAVED'])('reads the actual RUNNING %s progress shape without terminal authority', phase => {
    const value = run()
    value.phase = phase
    value.result = { research: discovery(), sources: phase === 'DISCOVERY' ? [] : [{ url: input.websiteUrl,
      sourceId: `website_${value.runId}_0`, status: 'SOURCE_SAVED', reason: null, evidenceObjectIds: [] }],
    evidenceObjectIds: [], limitations: [], reviewStatus: 'NO_EVIDENCE' }
    expect(readWebResearchRun(value, scope)).toBe(value)
    value.terminalAuditId = 'e'.repeat(24)
    expect(readWebResearchRun(value, scope)).toBeNull()
    value.terminalAuditId = null; value.result.reviewStatus = 'ACCEPTED'
    expect(readWebResearchRun(value, scope)).toBeNull()
  })
  it('reads a failed-before-discovery empty result without inventing provider details', () => {
    const value = terminal('FAILED', {})
    value.reason = 'EXECUTION_FAILED'
    expect(readWebResearchRun(value, scope)).toBe(value)
  })
  it('does not let failure metadata bypass partial-pipeline validation', () => {
    const result = { research: discovery(), sources: [], evidenceObjectIds: [], limitations: [],
      reviewStatus: 'NO_EVIDENCE', failure: { reason: 'SOURCE_CAPTURE_UNAVAILABLE' } }
    const value = terminal('FAILED', result)
    expect(readWebResearchRun(value, scope)).toBe(value)
    result.reviewStatus = 'ACCEPTED'
    expect(readWebResearchRun(value, scope)).toBeNull()
  })
  it.each(['customer', 'tenant', 'runtime', 'run', 'attempt', 'audit', 'active', 'terminal'])('rejects a mismatched or invalid %s binding', kind => {
    const value = run()
    if (kind === 'customer') value.scope.customerId = 'f'.repeat(24)
    if (kind === 'tenant') value.scope.tenantId = 'f'.repeat(24)
    if (kind === 'runtime') value.scope.runtimeInstanceKey = 'another-runtime'
    if (kind === 'run') value.runId = 'invalid'
    if (kind === 'attempt') value.attemptId = 'invalid'
    if (kind === 'audit') value.admissionAuditId = null
    if (kind === 'active') value.active = false
    if (kind === 'terminal') value.terminalAuditId = 'e'.repeat(24)
    expect(readWebResearchRun(value, scope)).toBeNull()
  })
  it.each(['SUCCEEDED', 'PARTIALLY_SUCCEEDED', 'FAILED', 'INTERRUPTED'])('reads scoped %s pipeline metadata without pretending to revalidate stored originals', status => {
    const result = { research: discovery(), sources: [{ url: 'https://unit.example/', sourceId: 'unit-source', status: 'EVIDENCE_SAVED', reason: null, evidenceObjectIds: ['unit-evidence'] }],
      evidenceObjectIds: ['unit-evidence'], limitations: [], reviewStatus: 'PENDING' }
    const value = terminal(status, result)
    expect(readWebResearchRun(value, scope)).toBe(value)
    result.reviewStatus = 'ACCEPTED'
    expect(readWebResearchRun(value, scope)).toBeNull()
  })
  it.each(['FAILED', 'INTERRUPTED'])('preserves %s with no invented source results', status => {
    const value = terminal(status, { failure: { reason: 'TIMEOUT' } })
    expect(readWebResearchRun(value, scope)).toBe(value)
  })
  it.each(['URL', 'span', 'hash', 'discovery-only'])('rejects malformed discovery %s', kind => {
    const result = discovery()
    if (kind === 'URL') result.discoveries[0].url = 'javascript:alert(1)'
    if (kind === 'span') result.passages[0].citations[0].end = 10000
    if (kind === 'hash') result.responseHash = 'made-up'
    if (kind === 'discovery-only') result.evidenceStatus = 'ACCEPTED'
    expect(readWebResearchRun(terminal('DISCOVERED', result), scope)).toBeNull()
  })
})
