import { PUBLIC_RESEARCH_SOURCES } from '../../constants/publicResearchSources.js'
export { PUBLIC_RESEARCH_SOURCES }

export const researchPurpose = brief => [
  brief.companyName && `Company: ${brief.companyName}`,
  brief.marketRegion && `Market / region: ${brief.marketRegion}`,
  brief.targetOffer && `Product or service: ${brief.targetOffer}`,
  brief.notes && `Evidence gathering context: ${brief.notes}`,
].filter(Boolean).join('\n')

export const researchConfigurationProblem = config => {
  const urls = config.startingUrls.split(/\r?\n/).map(value => value.trim()).filter(Boolean)
  if (!urls.length) return 'Provide at least one starting URL.'
  if (urls.length > 10) return 'Use up to 10 starting URLs.'
  for (const value of urls) {
    try {
      const url = new URL(value)
      if (value.length > 500 || !['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error()
    } catch { return 'Use complete public HTTP or HTTPS starting URLs without credentials.' }
  }
  if (config.countryCode && !/^[A-Z]{2}$/.test(config.countryCode)) return 'Use a two-letter country code, or leave jurisdiction unresolved.'
  if (!config.sources.length) return 'Select at least one source category.'
  return ''
}

export const researchContextSnapshot = brief => Object.fromEntries(
  ['companyName', 'marketRegion', 'targetOffer', 'notes'].map(key => [key, String(brief[key] || '').trim()]))
export const savedResearchDraft = record => ({ ...record.settings, startingUrls: record.settings.startingUrls.join('\n') })
export const readSavedResearchConfiguration = (response, scope, stateVersion) => {
  const value = response?.data
  const sameScope = candidate => candidate?.customerId === scope.customerId && candidate.tenantId === scope.tenantId
    && (candidate.runtimeInstanceKey === scope.runtimeInstanceId || candidate.runtimeInstanceId === scope.runtimeInstanceId)
  const version = candidate => typeof candidate === 'string' && candidate.length > 0 && candidate.length <= 100
  if (!stateVersion || value?.contractVersion !== 'public-research-configuration-read.v1' || !sameScope(value.scope)
    || value.basis?.stateVersion !== stateVersion || !Number.isFinite(Date.parse(value.basis?.updatedAt))
    || typeof value.editable !== 'boolean') return null
  const record = value.configuration
  if (record === null) return value.currency === 'NOT_RECORDED' ? value : null
  const uuid = candidate => typeof candidate === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(candidate)
  const keys = new Set(PUBLIC_RESEARCH_SOURCES.map(item => item.key)), settings = record?.settings
  if (record?.contractVersion !== 'public-research-configuration.v1' || !sameScope(record.scope)
    || record.scope.runtimeInstanceId !== value.scope.runtimeInstanceId || record.scope.runtimeInstanceKey !== value.scope.runtimeInstanceKey || !uuid(record.configurationVersion)
    || !/^sha256:[a-f0-9]{64}$/.test(record.configurationHash) || !/^[a-f0-9]{24}$/.test(record.saveAuditId)
    || !/^[a-f0-9]{24}$/.test(record.savedBy) || !Number.isFinite(Date.parse(record.savedAt))
    || record.contextSource !== 'USER_PREPARED_CONTEXT_BRIEF' || !['STANDARD', 'ENHANCED'].includes(record.coverage)
    || !['companyName', 'marketRegion', 'targetOffer', 'notes'].every(key => typeof record.context?.[key] === 'string') || !record.context.companyName.trim()
    || record.purpose !== researchPurpose(record.context) || !version(record.basisStateVersion)
    || !Number.isFinite(Date.parse(record.basisUpdatedAt)) || !Array.isArray(settings?.startingUrls)
    || !settings.startingUrls.every(url => typeof url === 'string')
    || !['legalEntity', 'countryCode', 'entityIdentifier', 'instructions'].every(key => typeof settings[key] === 'string')
    || typeof settings.entityConfirmed !== 'boolean' || typeof settings.ukSubsidiary !== 'boolean'
    || !Array.isArray(settings.sources) || settings.sources.length > 9 || new Set(settings.sources).size !== settings.sources.length
    || !settings.sources.every(key => keys.has(key)) || researchConfigurationProblem(savedResearchDraft(record))) return null
  const currency = record.basisStateVersion === value.basis.stateVersion && record.basisUpdatedAt === value.basis.updatedAt ? 'CURRENT_BASIS' : 'STALE_BASIS'
  return value.currency === currency ? value : null
}
