import { normalizeRuntimePath } from '../SuperAdminFrameworkPackages/superAdminFrameworkPackages.constants.js'
import { isCustomSectionPresentation, managedSectionVisibilityIssue, sectionIdentityIssue } from '../SuperAdminUiContracts/superAdminUiContracts.constants.js'

function indexSections(rows) {
  const byKey = new Map()
  const invalid = []
  const paths = new Set()
  for (const row of rows) {
    const key = String(row?.sectionKey ?? '').trim().toLowerCase()
    const path = normalizeRuntimePath(row?.runtimePath)
    if (!key || !path || byKey.has(key) || paths.has(path)) invalid.push(key || '(missing key)')
    byKey.set(key, path)
    paths.add(path)
  }
  return { byKey, invalid }
}

export function checkPackageMapping(form, contract, binding) {
  const sections = form.sections ?? []
  const base = { missing: [], orphaned: [], mismatched: [] }
  const fail = (message) => ({ ...base, status: 'FAIL', message })
  if (!form.uiContractKey) {
    if (binding?.key) return fail('The saved binding has no matching UI Contract key. Select the correct contract.')
    if (!sections.length) return { ...base, status: 'PASS', message: 'No package sections require UI Contract mappings yet.' }
    return { ...fail('Select a UI Contract before validating a package with sections.'), missing: sections.map(row => row.sectionKey) }
  }
  if (!contract || !Array.isArray(contract.sections)) {
    return { ...base, status: 'WARN', message: 'The selected UI Contract could not be verified. Reload the catalogue or select an available contract.' }
  }

  const identityIssue = sectionIdentityIssue(contract.sections)
  if (identityIssue) return fail(identityIssue)
  const source = indexSections(sections)
  const target = indexSections(contract.sections.filter(row => !isCustomSectionPresentation(row)))
  const invalid = [...source.invalid, ...target.invalid]
  if (invalid.length) return fail(`Missing or duplicate section key or runtime path at ${invalid.join(', ')}. Each mapping must be unique.`)
  for (const [key, path] of source.byKey) {
    if (!target.byKey.has(key)) base.missing.push(key)
    else if (target.byKey.get(key) !== path) base.mismatched.push(key)
  }
  base.orphaned = [...target.byKey.keys()].filter(key => !source.byKey.has(key))
  const problems = [
    ...base.missing.map(key => `Missing section ${key}`),
    ...base.orphaned.map(key => `Unexpected section ${key}`),
    ...base.mismatched.map(key => `${key} requires ${source.byKey.get(key)} but the contract maps to ${target.byKey.get(key)}`),
  ]
  if (problems.length) return fail(problems.join('. '))
  const visibilityIssue = managedSectionVisibilityIssue(sections, contract.sections)
  if (visibilityIssue) return fail(visibilityIssue)
  const version = contract.sourcePackageVersion?.trim() || contract.introducedInVersion?.trim() || form.version
  if (contract.uiContractKey !== form.uiContractKey || (binding && (
    binding.key !== form.uiContractKey || binding.version !== version ||
    binding.status !== contract.status || binding.compatibilityMode !== contract.compatibilityMode
  ))) return { ...fail('The saved binding differs in key, version, status or compatibility mode. Clear and reselect the intended contract, then save the draft.'), bindingMismatch: true }
  if (contract.frameworkKeys?.length && !contract.frameworkKeys.includes(form.frameworkKey)) {
    return fail('Select a UI Contract that supports this framework.')
  }
  return { ...base, status: 'PASS', message: 'Package sections match the selected UI Contract mappings.' }
}

export function packageCheckpointState(pkg, checkpoint) {
  if (!pkg || !checkpoint || checkpoint.status === 'NOT_RUN') return 'Not run'
  const stamp = pkg.lastCheckpointAt ?? pkg.lastCheckpointResult?.timestamp
  if (!stamp || stamp !== checkpoint.timestamp || !pkg.packageKey || !pkg.version ||
      pkg.packageKey !== checkpoint.packageKey || pkg.version !== checkpoint.packageVersion ||
      pkg.frameworkKey !== checkpoint.frameworkKey ||
      (pkg.lastCheckpointStatus && pkg.lastCheckpointStatus !== checkpoint.status)) return 'Stale'
  if (checkpoint.errors?.length || checkpoint.status === 'FAIL') return 'Blocked'
  if (checkpoint.status === 'PASS_WITH_WARNINGS') return 'Passed with warnings'
  return checkpoint.status === 'PASS' ? 'Passed' : 'Not evaluated here'
}

export function hasValidatedLock(pkg, state) {
  const lock = pkg?.dependencyLock
  return Boolean(['Passed', 'Passed with warnings'].includes(state) &&
    ['ACTIVE', 'VALIDATED'].includes(pkg?.status) && pkg.isLocked === true &&
    lock?.status === 'PASS' && Array.isArray(lock.references) && lock.references.length > 0 &&
    lock.snapshotId && lock.snapshotHash &&
    lock.packageKey === pkg.packageKey && lock.packageVersion === pkg.version &&
    (!pkg.uiContractKey || pkg.uiContractBinding?.key === pkg.uiContractKey))
}
