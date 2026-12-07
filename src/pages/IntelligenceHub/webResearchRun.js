// Direct research has its own API contract. It is not a legacy acquisition receipt.
export const DIRECT_RESEARCH_CATEGORIES = ['WEBSITE', 'SEARCH', 'NEWS', 'GITHUB', 'INDUSTRY']
export const isWebResearchId = value => typeof value === 'string'
  && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
const audit = value => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value)
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
export const directResearchUrl = value => {
  if (typeof value !== 'string' || value.length > 2000) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.includes('.')) return null
    url.hash = ''
    return url.href
  } catch { return null }
}
export const webResearchInputProblem = input => {
  if (!text(input?.companyName, 200)) return 'Provide a company name of up to 200 characters in the Context brief.'
  if (!directResearchUrl(input?.websiteUrl)) return 'Choose a complete public HTTPS website without credentials or a custom port.'
  if (!text(input?.productService, 500)) return 'Provide the product or service in the Context brief (up to 500 characters).'
  if (!text(input?.marketRegion, 500)) return 'Provide the market or region in the Context brief (up to 500 characters).'
  if (!text(input?.researchBrief, 12000)) return 'Provide a research brief of up to 12,000 characters.'
  if (!Array.isArray(input?.categories) || !input.categories.length || input.categories.length > 5
    || new Set(input.categories).size !== input.categories.length
    || !input.categories.every(key => DIRECT_RESEARCH_CATEGORIES.includes(key))) return 'Select at least one supported research category.'
  return ''
}
export const buildDirectResearchInput = (brief, categories, websiteUrl) => ({
  companyName: String(brief?.companyName || '').trim(), websiteUrl: String(websiteUrl || '').trim(),
  productService: String(brief?.targetOffer || '').trim(), marketRegion: String(brief?.marketRegion || '').trim(),
  researchBrief: String(brief?.notes || '').trim() || [brief?.companyName && `Company: ${brief.companyName.trim()}`,
    brief?.targetOffer && `Product or service: ${brief.targetOffer.trim()}`, brief?.marketRegion && `Market / region: ${brief.marketRegion.trim()}`].filter(Boolean).join('\n'),
  categories: [...categories].sort(),
})
export const webResearchInputKey = input => JSON.stringify({ ...input,
  websiteUrl: directResearchUrl(input?.websiteUrl), categories: [...(input?.categories || [])].sort() })

const validResult = (result, requestedModel) => {
  if (!object(result) || result.provider !== 'OPENAI' || !text(result.model, 2000000)
    || result.requestedModel !== requestedModel || !text(result.responseId, 2000000)
    || result.endpoint !== 'https://api.openai.com/v1/responses' || !hash(result.requestHash) || !hash(result.responseHash)
    || !date(result.requestedAt) || !date(result.receivedAt) || !Number.isInteger(result.httpStatus)
    || result.httpStatus < 200 || result.httpStatus > 299 || !(result.requestId === null || text(result.requestId, 200))
    || result.evidenceStatus !== 'DISCOVERY_ONLY' || !Array.isArray(result.discoveries)
    || !result.discoveries.length || result.discoveries.length > 24 || !Array.isArray(result.passages)
    || !result.passages.length || !Array.isArray(result.limitations)) return false
  const urls = new Set()
  for (const item of result.discoveries) {
    if (!object(item) || directResearchUrl(item.url) !== item.url || urls.has(item.url)
      || typeof item.title !== 'string' || item.title.length > 500 || typeof item.cited !== 'boolean') return false
    urls.add(item.url)
  }
  if (!result.passages.every(item => object(item) && Number.isSafeInteger(item.messageIndex) && item.messageIndex >= 0
    && Number.isSafeInteger(item.contentIndex) && item.contentIndex >= 0 && typeof item.text === 'string'
    && Array.isArray(item.citations) && item.citations.every(citation => object(citation) && urls.has(citation.url)
      && Number.isSafeInteger(citation.start) && Number.isSafeInteger(citation.end)
      && citation.start >= 0 && citation.end > citation.start && citation.end <= item.text.length))) return false
  return result.passages.some(item => item.text.trim()) && result.limitations.every(item => object(item)
    && ['UNSUPPORTED_DISCOVERY_URL', 'DISCOVERY_LIMIT'].includes(item.reason)
    && Number.isSafeInteger(item.count) && item.count > 0)
}
const validPipeline = (result, model) => object(result) && validResult(result.research, model)
  && Array.isArray(result.sources) && result.sources.length <= 24
  && result.sources.every(item => object(item) && directResearchUrl(item.url) === item.url
    && ['EVIDENCE_SAVED', 'ORIGINAL_RETAINED', 'SOURCE_SAVED', 'UNAVAILABLE', 'FAILED', 'COMMITTED_UNVERIFIED'].includes(item.status)
    && (item.reason === null || text(item.reason, 2000)) && Array.isArray(item.evidenceObjectIds)
    && item.evidenceObjectIds.every(id => text(id, 160)))
  && Array.isArray(result.evidenceObjectIds) && result.evidenceObjectIds.every(id => text(id, 160))
  && Array.isArray(result.limitations) && result.limitations.every(item => object(item) && text(item.reason, 2000)
    && (item.url === undefined || directResearchUrl(item.url) === item.url))
  && result.reviewStatus === (result.evidenceObjectIds.length ? 'PENDING' : 'NO_EVIDENCE')
export const readWebResearchRun = (row, scope, expectedId = null) => {
  const binding = row?.scope
  if (!object(row) || row.contractVersion !== 'web-research.v1' || !isWebResearchId(row.runId)
    || !scope || binding?.customerId !== scope.customerId || binding?.tenantId !== scope.tenantId
    || ![binding?.runtimeInstanceId, binding?.runtimeInstanceKey].includes(scope.runtimeInstanceId)
    || !isWebResearchId(row.attemptId) || expectedId && row.runId !== expectedId
    || webResearchInputProblem(row.input) || row.provider !== 'OPENAI' || !text(row.model, 100)
    || !['RUNNING', 'DISCOVERED', 'SUCCEEDED', 'PARTIALLY_SUCCEEDED', 'FAILED', 'INTERRUPTED'].includes(row.status)
    || row.active !== (row.status === 'RUNNING') || !date(row.createdAt) || !date(row.deadlineAt)
    || !audit(row.admissionAuditId) || !(row.reason === null || text(row.reason, 80))) return null
  if (row.active) {
    if (row.completedAt !== null || row.terminalAuditId !== null || row.reason !== null
      || row.result !== null && !validPipeline(row.result, row.model)) return null
  } else if (!date(row.completedAt) || !audit(row.terminalAuditId)) return null
  if (row.status === 'DISCOVERED') {
    if (row.reason !== null || !validResult(row.result, row.model)) return null
  } else if (['SUCCEEDED', 'PARTIALLY_SUCCEEDED'].includes(row.status)) {
    if (!validPipeline(row.result, row.model)) return null
  } else if (!row.active && (!text(row.reason, 80) || !(row.result === null || object(row.result)
    && (Object.hasOwn(row.result, 'research') ? validPipeline(row.result, row.model)
      : Object.keys(row.result).length === 0 || Object.keys(row.result).length === 1 && object(row.result.failure))))) return null
  return row
}
