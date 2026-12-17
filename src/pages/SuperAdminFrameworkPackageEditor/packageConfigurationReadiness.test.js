import { describe, expect, it } from 'vitest'
import { checkPackageMapping, hasValidatedLock, packageCheckpointState } from './packageConfigurationReadiness.js'

const section = { sectionKey: 'risk', runtimePath: 'sections.risk' }
const pkg = {
  frameworkKey: 'ALT', packageKey: 'alt-risk', version: '2.0.0', uiContractKey: 'risk-ui',
  sections: [section], lastCheckpointAt: '2026-12-16T10:00:00Z',
}
const contract = {
  uiContractKey: 'risk-ui', sourcePackageVersion: '1.0.0', status: 'ACTIVE',
  compatibilityMode: 'EXACT', sections: [section], frameworkKeys: ['ALT'],
}
const binding = { key: 'risk-ui', version: '1.0.0', status: 'ACTIVE', compatibilityMode: 'EXACT' }
const lock = { status: 'PASS', packageKey: pkg.packageKey, packageVersion: pkg.version, snapshotId: 'own', snapshotHash: 'abc', references: [{ key: 'risk' }] }
const checkpoint = { ...lock, frameworkKey: 'ALT', timestamp: pkg.lastCheckpointAt, dependencyLockPreview: lock }

describe('Package mapping and certification', () => {
  it('accepts the source contract version on a successor and permits an unbound draft', () => {
    expect(checkPackageMapping(pkg, contract, binding).status).toBe('PASS')
    expect(checkPackageMapping(pkg, contract, null).status).toBe('PASS')
    expect(checkPackageMapping(pkg, null, binding).status).toBe('WARN')
  })

  it.each(['key', 'version', 'status', 'compatibilityMode'])('rejects a conflicting binding %s', key => {
    expect(checkPackageMapping(pkg, contract, { ...binding, [key]: 'different' }).status).toBe('FAIL')
  })

  it('requires exact unique mappings without rewriting empty or differently cased paths', () => {
    for (const sections of [[], [section, section], [{ ...section, runtimePath: '' }], [{ ...section, runtimePath: 'sections.Risk' }]]) {
      expect(checkPackageMapping(pkg, { ...contract, sections }, binding).status).toBe('FAIL')
    }
    expect(checkPackageMapping({ ...pkg, sections: [section, section] }, contract, binding).status).toBe('FAIL')
  })

  it.each([
    [{ isCustom: true }],
    [{ source: 'CUSTOM', sectionKey: '  ' }],
    [{ isCustom: true, sectionKey: ' RISK ' }],
    [{ source: 'CUSTOM', sectionKey: 'risk' }],
    [{ source: 'CUSTOM', sectionKey: 'extra' }, { isCustom: true, sectionKey: 'Extra' }],
  ])('rejects missing or ambiguous custom keys before matching paths %#', (...custom) => {
    const selected = { ...contract, sections: [section, ...custom] }
    expect(checkPackageMapping(pkg, selected, binding).status).toBe('FAIL')
    const repaired = { ...contract, sections: [section, { isCustom: true, sectionKey: 'extra' }] }
    expect(checkPackageMapping(pkg, repaired, binding).status).toBe('PASS')
  })

  it('distinguishes absent, failed and stale checkpoints from current results', () => {
    expect(packageCheckpointState(pkg, { ...checkpoint, status: 'NOT_RUN' })).toBe('Not run')
    expect(packageCheckpointState(pkg, { ...checkpoint, status: 'FAIL' })).toBe('Blocked')
    for (const field of ['packageKey', 'packageVersion', 'frameworkKey', 'timestamp']) {
      expect(packageCheckpointState(pkg, { ...checkpoint, [field]: 'wrong' })).toBe('Stale')
    }
    const draft = { ...pkg, status: 'DRAFT', updatedAt: '2026-12-16T11:00:00Z' }
    expect(packageCheckpointState(draft, checkpoint)).toBe('Passed')
    expect(packageCheckpointState(draft, { ...checkpoint, status: 'FAIL' })).toBe('Blocked')
    expect(hasValidatedLock({ ...draft, isLocked: true, dependencyLock: lock }, 'Passed')).toBe(false)
    expect(packageCheckpointState(pkg, checkpoint)).toBe('Passed')
  })

  it.each([
    [null, 'Not run'],
    [{ ...checkpoint, timestamp: undefined }, 'Stale'],
    [{ ...checkpoint, status: undefined }, 'Not evaluated here'],
    [{ ...checkpoint, errors: [{ message: 'Unresolved section' }] }, 'Blocked'],
  ])('withholds certification for incomplete or contradictory evidence %#', (result, expected) => {
    const saved = { ...pkg, status: 'VALIDATED', isLocked: true, uiContractBinding: binding, dependencyLock: lock }
    const state = packageCheckpointState(saved, result)
    expect(state).toBe(expected)
    expect(hasValidatedLock(saved, state)).toBe(false)
    expect(hasValidatedLock(saved, packageCheckpointState(saved, checkpoint))).toBe(true)
  })

  it('requires the persisted successor snapshot even after a successful preview', () => {
    const saved = { ...pkg, status: 'VALIDATED', isLocked: true, uiContractBinding: binding }
    expect(hasValidatedLock(saved, packageCheckpointState(pkg, checkpoint))).toBe(false)
    expect(hasValidatedLock({ ...saved, dependencyLock: { ...lock, packageVersion: '1.0.0' } }, 'Passed')).toBe(false)
    expect(hasValidatedLock({ ...saved, dependencyLock: { ...lock, references: [] } }, 'Passed')).toBe(false)
    expect(hasValidatedLock({ ...saved, dependencyLock: lock }, 'Stale')).toBe(false)
    expect(hasValidatedLock({ ...saved, dependencyLock: lock }, 'Passed with warnings')).toBe(true)
  })
})
