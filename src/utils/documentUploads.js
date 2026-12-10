import { apiBaseUrl, prepareApiHeaders } from '../store/api/baseApi.js'
import { normalizeError } from './errors.js'
import { getAccessToken, getSessionRevision, isTokenExpired } from './tokenStorage.js'

const sliceBytes = 64 * 1024
// Compatibility with the first upload-policy response, which only listed extensions.
const defaultMediaTypes = {
  pdf: ['application/pdf'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  txt: ['text/plain'],
  md: ['text/markdown', 'text/x-markdown', 'text/plain'],
  csv: ['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain'],
}
export const documentAccept = policy => policy ? [
  ...policy.extensions.map(ext => `.${ext}`),
  ...new Set(policy.extensions.flatMap(ext => (policy.mediaTypes || defaultMediaTypes)[ext] || [])),
].join(',') : undefined
const positiveInteger = value => Number.isSafeInteger(value) && value > 0
export const unavailableUploadPolicy = 'Document upload limits are unavailable. Refresh to check them before selecting files.'
export const readDocumentUploadPolicy = read => {
  const policy = read?.currentData?.data
  if (read?.error || !policy || !['maxFileBytes', 'maxPptxBytes', 'maxFiles', 'maxBatchBytes'].every(key => positiveInteger(policy[key]))
    || !Array.isArray(policy.extensions) || !policy.extensions.length
    || !policy.extensions.every(extension => typeof extension === 'string' && /^[a-z0-9]+$/.test(extension))) return null
  if (policy.mediaTypes !== undefined && (!policy.mediaTypes || typeof policy.mediaTypes !== 'object' || Array.isArray(policy.mediaTypes)
    || policy.extensions.some(ext => !Object.hasOwn(policy.mediaTypes, ext) || !Array.isArray(policy.mediaTypes[ext])
      || !policy.mediaTypes[ext].length || policy.mediaTypes[ext].some(mime => typeof mime !== 'string' || !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime))))) return null
  return policy
}
const mb = bytes => (bytes / 1000000).toLocaleString('en-GB', { maximumFractionDigits: 6 })
export const uploadLimitsLabel = policy => policy
  ? `up to ${policy.maxFiles}, ${mb(policy.maxFileBytes)} MB each, PPTX up to ${mb(policy.maxPptxBytes)} MB, ${policy.maxBatchBytes.toLocaleString('en-GB')} bytes total`
  : unavailableUploadPolicy

const readSlice = (file, offset, length) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(new Uint8Array(reader.result))
  reader.onerror = () => reject(new Error(`Could not read ${file.name}.`))
  reader.readAsArrayBuffer(file.slice(offset, offset + length))
})
const sameFile = async (left, right, owns) => {
  if (left === right) return true
  if (left.name !== right.name || left.type !== right.type || left.size !== right.size) return false
  for (let offset = 0; offset < left.size; offset += sliceBytes) {
    if (!owns()) throw new Error('Document selection changed.')
    const [a, b] = await Promise.all([readSlice(left, offset, sliceBytes), readSlice(right, offset, sliceBytes)])
    if (a.length !== b.length || a.some((byte, index) => byte !== b[index])) return false
  }
  return true
}
export const prepareDocumentSelection = async (previous, selected, policy, owns) => {
  if (!policy) throw new Error(unavailableUploadPolicy)
  const mediaTypes = policy.mediaTypes || defaultMediaTypes
  const staged = [...previous]
  let total = staged.reduce((sum, item) => sum + item.sizeBytes, 0)
  for (const file of selected) {
    if (!owns()) throw new Error('Document selection changed.')
    if (!file.name || file.name !== file.name.trim() || file.name.length > 255 || /[\\/\p{Cc}]/u.test(file.name)) {
      throw new Error('Choose a document with a filename of up to 255 characters, without control characters, path separators or surrounding whitespace.')
    }
    const suffix = file.name.lastIndexOf('.')
    const mime = file.type.split(';', 1)[0].trim().toLowerCase()
    const extension = (suffix > 0 && file.name.slice(suffix + 1).toLowerCase())
      || Object.keys(mediaTypes).find(ext => mediaTypes[ext][0] === mime)
    if (!policy.extensions.includes(extension) || mime && mime !== 'application/octet-stream' && !mediaTypes[extension]?.includes(mime)) {
      throw new Error(`${file.name} is not a supported document type.`)
    }
    if (!file.size) throw new Error(`${file.name} is empty.`)
    if (file.size > (extension === 'pptx' ? policy.maxPptxBytes : policy.maxFileBytes)) {
      throw new Error(`${file.name} exceeds the document size limit.`)
    }
    // A one-byte read detects unreadable local selections before enabling confirmation.
    await readSlice(file, 0, 1)
    let duplicate = false
    for (const item of staged) {
      if (await sameFile(item.file, file, owns)) { duplicate = true; break }
    }
    if (duplicate) continue
    total += file.size
    if (staged.length >= policy.maxFiles) throw new Error(`Select up to ${policy.maxFiles} documents per batch.`)
    if (total > policy.maxBatchBytes) throw new Error('The selected files exceed the total upload size limit.')
    staged.push({ file, fileName: file.name, mimeType: file.type || '', sizeBytes: file.size })
  }
  return staged
}

const documentUploadUrl = (scope, purpose, sectionKey, uploadId) => {
  const query = new URLSearchParams({ purpose, customerId: scope.customerId, tenantId: scope.tenantId })
  if (purpose === 'section') query.set('sectionKey', sectionKey)
  const path = `${apiBaseUrl.replace(/\/$/, '')}/runtime-instances/${encodeURIComponent(scope.runtimeInstanceId)}/document-uploads`
  return `${path}${uploadId ? '/' + encodeURIComponent(uploadId) : ''}?${query}`
}
const uploadIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
export async function releaseDocumentUploads(references, scope, purpose, sectionKey, sessionRevision) {
  for (const { uploadId } of references) {
    if (getSessionRevision() !== sessionRevision || !getAccessToken()) return
    try {
      await fetch(documentUploadUrl(scope, purpose, sectionKey, uploadId), { method: 'DELETE', headers: prepareApiHeaders(new Headers()),
        redirect: 'error', signal: AbortSignal.timeout(3000) })
    } catch { /* Unreleased temporary files expire on the server. */ }
  }
}

// HTTP transport failures, 5xx responses and unclassified conflicts cannot establish a refusal.
export const documentCommandRefused = failure => {
  const code = failure?.data?.error?.code || failure?.data?.code
  if (typeof code !== 'string' || failure?.data?.error?.details?.acquisitionRun) return false
  return failure.status === 401 && /^(AUTH_|SESSION_)/.test(code)
    || failure.status === 403 && /^AUTHZ_/.test(code)
    || failure.status === 413 && code === 'PAYLOAD_TOO_LARGE'
    || failure.status === 409 && code === 'CONFLICT' && failure.data.error?.details?.reason === 'RUNTIME_MUTATION_STALE'
    || [400, 415, 422].includes(failure.status) && code === 'VALIDATION_FAILED'
    || failure.status === 429 && code === 'RATE_LIMIT_EXCEEDED'
}

// Send the Blob directly. Keeping it out of fetchBaseQuery avoids cloning or replaying a file-sized request.
export async function uploadDocuments(documents, scope, purpose, sectionKey, owns, signal, refreshPolicy) {
  const sessionRevision = getSessionRevision()
  const url = documentUploadUrl(scope, purpose, sectionKey)
  const references = []
  const sectionDocumentIds = []
  try {
    for (const { file, fileName, mimeType, sizeBytes } of documents) {
      if (!owns() || signal.aborted) throw new Error('The selected revision or upload authority changed.')
      const token = getAccessToken()
      if (!token) throw new Error('Sign in again before uploading documents.')
      if (isTokenExpired(token)) {
        const refreshed = await refreshPolicy?.()
        if (!owns() || signal.aborted || getSessionRevision() !== sessionRevision) throw new Error('The selected revision or upload authority changed.')
        if (!refreshed || refreshed.error || !readDocumentUploadPolicy({ currentData: refreshed.data }) || isTokenExpired(getAccessToken())) {
          throw new Error('Refresh your session and upload limits before uploading documents.')
        }
      }
      const headers = prepareApiHeaders(new Headers({
        'Content-Type': 'application/octet-stream',
        'X-Document-Metadata': encodeURIComponent(JSON.stringify({ fileName, mimeType })),
      }))
      const response = await fetch(url, { method: 'POST', headers, body: file, signal, redirect: 'error' })
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(normalizeError({ status: response.status, data: payload }).message)
      const received = payload?.data
      if (typeof received?.uploadId !== 'string' || !uploadIdPattern.test(received.uploadId)
        || references.some(ref => ref.uploadId === received.uploadId)
        || received.fileName !== fileName || received.mimeType !== mimeType || received.sizeBytes !== sizeBytes
        || typeof received.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(received.sha256)
        || received.sectionDocumentId !== undefined && (purpose !== 'section' || typeof received.sectionDocumentId !== 'string'
          || !/^section_document_[a-f0-9]{16}$/.test(received.sectionDocumentId) || sectionDocumentIds.includes(received.sectionDocumentId))) {
        throw new Error('The document upload receipt could not be verified.')
      }
      references.push({ uploadId: received.uploadId, fileName, mimeType, sizeBytes, assetType: 'CUSTOMER_DOCUMENT' })
      if (received.sectionDocumentId) sectionDocumentIds.push(received.sectionDocumentId)
      if (!owns() || signal.aborted) throw new Error('The selected revision or upload authority changed.')
    }
    return { references, sectionDocumentIds }
  } catch (error) {
    await releaseDocumentUploads(references, scope, purpose, sectionKey, sessionRevision)
    throw error
  }
}
