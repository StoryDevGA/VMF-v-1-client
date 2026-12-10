import { Button } from '../Button'

export function DocumentUploadPolicyRetry({ read }) {
  if (!read?.error || read.isUninitialized || typeof read.refetch !== 'function') return null
  return <Button type="button" size="sm" variant="outline" disabled={read.isFetching} onClick={() => read.refetch()}>Retry file limits</Button>
}
