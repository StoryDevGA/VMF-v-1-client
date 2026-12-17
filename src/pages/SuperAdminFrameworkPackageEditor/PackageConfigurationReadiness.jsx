import { Fieldset } from '../../components/Fieldset'
import SectionHeader from './FrameworkPackageSectionHeader.jsx'

function describe(value) {
  if (Array.isArray(value)) return value.map(item => item?.mappingKey ?? item).filter(item => typeof item === 'string').join(', ') || 'None declared'
  if (typeof value === 'boolean') return value ? 'Required' : 'Not required'
  return typeof value === 'string' && value ? value : 'Not declared'
}

export default function PackageConfigurationReadiness({ policy, mapping, checkpoint, state, draft, validated, summary, preview }) {
  const source = policy?.sourcePolicy
  const evidence = policy?.evidencePolicy
  const post = policy?.postLockDiscoveryPolicy
  const rows = [
    ['Source types', source?.allowedSourceTypes],
    ['Acquisition metadata', source?.requireAcquisitionMetadata],
    ['Evidence objects', evidence?.acceptedObjectTypes],
    ['Source hash', source?.requireSourceHash],
    ['Lineage reference', source?.requireLineageReference],
    ['Owner mappings', evidence?.ownerMappings],
    ['Validation results', policy?.readinessPolicy?.requiredValidationResults],
    ['Admission review', source?.semanticExtraction?.admissionRequired],
    ['Contradiction review', policy?.contradictionPolicy?.resolutionRequiresGovernedReview],
    ['Materiality', evidence?.materialityLevels],
    ['Confidence', evidence?.confidenceLevels],
    ['Section rules', policy?.sectionMapping?.rules],
    ['Post-lock policy', typeof post?.enabled === 'boolean' ? (post.enabled ? 'Enabled' : 'Disabled') : undefined],
    ['Post-lock dispositions', post?.allowedDispositions],
    ['Post-lock references', post?.references],
  ]
  if (post?.allowedSourceTypes) rows.push(
    ['Post-lock sources', post.allowedSourceTypes], ['Post-lock acquisition', post.allowedAcquisitionModes],
    ['Post-lock evidence', post.allowedEvidenceTypes],
    ['Review of material changes', post.materiality?.reviewRequired],
    ['Admission blocked by unresolved contradictions', post.contradiction?.unresolvedBlocksAdmission],
  )
  const reported = ['Passed', 'Passed with warnings', 'Blocked'].includes(state)
  const checks = reported ? [
    ...(checkpoint?.errors ?? []), ...(checkpoint?.warnings ?? []), ...(checkpoint?.issues ?? []),
    ...(checkpoint?.passedChecks ?? []).filter(row => row.path?.startsWith('discoveryPolicy')),
  ] : []
  const messages = new Set(checks.map(row => [row.path, row.code, row.message].filter(Boolean).join(' · ')).filter(Boolean))
  const unresolved = summary?.unresolvedReferences ?? []
  return (
    <section aria-labelledby="configuration-readiness">
      <SectionHeader id="configuration-readiness" title="Discovery Evidence readiness"
        copy="These rules describe the package. Evidence acceptance and permission to record evidence are evaluated in the selected Runtime." />
      <Fieldset>
        <Fieldset.Legend>Package configuration</Fieldset.Legend>
        <Fieldset.Content>
          <div className="super-admin-framework-package-editor__field-group">
            <p role="status">Section mapping — {mapping.status === 'FAIL' ? 'Unresolved. ' + mapping.message : mapping.message}</p>
            <p>Saved checkpoint — {state}{draft && reported && ' (last saved result, freshness unconfirmed). Run the checkpoint again after edits.'}</p>
            <p>Dependency lock — {validated ? 'Validated and locked' : preview ? 'Preview only' : 'Validation not confirmed'}</p>
            {unresolved.length > 0 && <p>Unresolved saved mappings — {unresolved.map(row => row.path).join(', ')}. Review the references below.</p>}
            {messages.size > 0 && <ul>{[...messages].map(message => <li key={message}>{message}</li>)}</ul>}
            <p>Runtime evidence — Not evaluated here.</p>
            <details>
              <summary>Declared requirements</summary>
              <ul>{rows.map(([label, value]) => <li key={label}><strong>{label}</strong> — {describe(value)}</li>)}</ul>
            </details>
          </div>
        </Fieldset.Content>
      </Fieldset>
    </section>
  )
}
