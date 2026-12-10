import { afterEach, describe, expect, it, vi } from 'vitest'
import { setAccessToken, setTokens, clearTokens } from './tokenStorage.js'
import { documentAccept, prepareDocumentSelection, readDocumentUploadPolicy, uploadDocuments } from './documentUploads.js'
import { uploadPolicyRead } from '../test/documentUploadFixtures.js'

const scope = { runtimeInstanceId: 'selected/revision', customerId: 'customer-1', tenantId: 'tenant-1' }
const policy = uploadPolicyRead.currentData.data
const stamp = 'a'.repeat(64)
const staged = file => ({ file, fileName: file.name, mimeType: file.type, sizeBytes: file.size })
const token = expiry => 'eyJhbGciOiJub25lIn0.' + btoa(JSON.stringify({ exp: expiry })) + '.mock'
const validToken = token(4102444800)
const owns = () => true
const transfer = (docs, args = {}) => uploadDocuments(docs, scope, args.purpose || 'context', args.sectionKey, args.owns || owns, new AbortController().signal, args.refreshPolicy)
const response = (file, overrides = {}) => ({ ok: true, json: async () => ({ data: { uploadId: crypto.randomUUID(),
  sizeBytes: file.size, fileName: file.name, mimeType: file.type, sha256: stamp, ...overrides } }) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); clearTokens() })

describe('scoped document uploads', () => {
  it('requires the current policy and discards stale or invalid cached policy data', () => {
    expect(readDocumentUploadPolicy(uploadPolicyRead)).toBe(policy)
    expect(readDocumentUploadPolicy({ data: uploadPolicyRead.currentData })).toBeNull()
    expect(readDocumentUploadPolicy({ ...uploadPolicyRead, error: {} })).toBeNull()
    expect(readDocumentUploadPolicy({ currentData: { data: { ...policy, maxPptxBytes: -1 } } })).toBeNull()
  })
  it('prefers the published media types and rejects an incomplete published map', async () => {
    const published = { ...policy, extensions: ['pdf'], mediaTypes: { pdf: ['application/pdf', 'application/test-pdf'] } }
    expect(readDocumentUploadPolicy({ currentData: { data: published } })).toBe(published)
    expect(documentAccept(published)).toContain('application/test-pdf')
    expect(await prepareDocumentSelection([], [new File(['a'], 'a.pdf', { type: 'application/test-pdf' })], published, owns)).toHaveLength(1)
    expect(readDocumentUploadPolicy({ currentData: { data: { ...published, mediaTypes: {} } } })).toBeNull()
  })
  it('releases only earlier, verified staged files after a later transfer error', async () => {
    setAccessToken(validToken)
    const first = new File(['a'], 'first.txt'), next = new File(['b'], 'next.txt'), id = crypto.randomUUID()
    const fetch = vi.fn().mockResolvedValueOnce(response(first, { uploadId: id })).mockRejectedValueOnce(new Error('Transfer interrupted'))
      .mockRejectedValueOnce(new Error('Cleanup unavailable'))
    vi.stubGlobal('fetch', fetch)
    await expect(transfer([staged(first), staged(next)], { purpose: 'section', sectionKey: 'alpha' })).rejects.toThrow('Transfer interrupted')
    expect(fetch.mock.calls.map(([, req]) => req.method)).toEqual(['POST', 'POST', 'DELETE'])
    const [path, request] = fetch.mock.calls[2]
    expect(path).toContain('/document-uploads/' + id + '?purpose=section&customerId=customer-1&tenantId=tenant-1&sectionKey=alpha')
    expect(request.body).toBeUndefined()
  })
  it('rotates an expired token through the policy read before transmitting any bytes', async () => {
    setAccessToken(token(1))
    const file = new File(['sample'], 'sample.txt')
    const fetch = vi.fn().mockResolvedValue(response(file)); vi.stubGlobal('fetch', fetch)
    const refreshPolicy = vi.fn(async () => {
      expect(fetch).not.toHaveBeenCalled()
      setTokens({ accessToken: validToken, refreshToken: null }, { preserveSession: true })
      return { data: uploadPolicyRead.currentData }
    })
    await transfer([staged(file)], { refreshPolicy })
    expect(refreshPolicy).toHaveBeenCalledOnce()
    expect(fetch.mock.calls[0][1].headers.get('authorization')).toBe('Bearer ' + validToken)
  })
  it('stops before writing when the account changes during token refresh', async () => {
    setAccessToken(token(1))
    vi.stubGlobal('fetch', vi.fn())
    const refreshPolicy = async () => { setAccessToken(validToken); return { data: uploadPolicyRead.currentData } }
    await expect(transfer([staged(new File(['a'], 'a.txt'))], { refreshPolicy })).rejects.toThrow('authority changed')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('enforces the advertised per-extension, file-count and total-byte limits before transfer', async () => {
    const cap = { ...policy, maxPptxBytes: 4, maxFileBytes: 2, maxBatchBytes: 5, maxFiles: 2 }
    const slide = new File(['1234'], 'slides.pptx')
    const previous = await prepareDocumentSelection([], [slide], cap, owns)
    expect(previous[0].file).toBe(slide)
    await expect(prepareDocumentSelection([], [new File(['12345'], 'slides.pptx')], cap, owns)).rejects.toThrow('size limit')
    await expect(prepareDocumentSelection([], [new File(['123'], 'notes.txt')], cap, owns)).rejects.toThrow('size limit')
    await expect(prepareDocumentSelection(previous, [new File(['12'], 'notes.txt')], cap, owns)).rejects.toThrow('total upload')
    await expect(prepareDocumentSelection([], ['a', 'b', 'c'].map(n => new File([n], n + '.txt')), cap, owns)).rejects.toThrow('up to 2')
    expect(previous).toHaveLength(1)
  })
  it.each(policy.extensions)('accepts the supported .%s extension without a media type', async extension => {
    expect(await prepareDocumentSelection([], [new File(['data'], 'file.' + extension)], policy, owns)).toHaveLength(1)
  })
  it('rejects a C1 control character and accepts an accented filename at selection', async () => {
    const file = new File(['a'], 'doc\u0085ument.txt', { type: 'text/plain' })
    await expect(prepareDocumentSelection([], [file], policy, owns)).rejects.toThrow('control characters')
    const accented = new File(['a'], 'résumé.txt', { type: 'text/plain' })
    expect((await prepareDocumentSelection([], [accented], policy, owns))[0].fileName).toBe('résumé.txt')
  })
  it('enforces both decimal-byte PPTX boundaries advertised by the server', async () => {
    const file = new File(['small synthetic fixture'], 'deck.pptx')
    Object.defineProperty(file, 'size', { value: 40000000, configurable: true })
    expect((await prepareDocumentSelection([], [file], policy, owns))[0].sizeBytes).toBe(40000000)
    Object.defineProperty(file, 'size', { value: 40000001 })
    await expect(prepareDocumentSelection([], [file], policy, owns)).rejects.toThrow('size limit')
  })
  it('uses a recognized MIME for extensionless documents and checks conflicting or unsupported suffixes', async () => {
    const mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    const limits = { ...policy, maxFileBytes: 2, maxPptxBytes: 4 }
    expect(documentAccept(limits)).toContain(mime)
    expect(await prepareDocumentSelection([], [new File(['1234'], 'slide', { type: mime })], limits, owns)).toHaveLength(1)
    for (const name of ['slide.txt', 'slide.xyz']) {
      await expect(prepareDocumentSelection([], [new File(['1'], name, { type: mime })], limits, owns)).rejects.toThrow('supported')
    }
    for (const [name, type] of [['a.csv', 'text/plain'], ['a.csv', 'application/vnd.ms-excel'], ['a.md', 'text/x-markdown'],
      ['a.md', 'text/plain; charset=utf-8'], ['a.txt', 'application/octet-stream']]) {
      expect(await prepareDocumentSelection([], [new File(['1'], name, { type })], limits, owns)).toHaveLength(1)
    }
    await expect(prepareDocumentSelection([], [new File(['1'], 'a.txt', { type: 'application/other' })], limits, owns)).rejects.toThrow('supported')
  })
  it('compares equal metadata using bounded slices, including the last byte, without encoding the file', async () => {
    const a = new Uint8Array(65537)
    const b = a.slice(); b[b.length - 1] = 1
    const reads = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer')
    const encoded = vi.spyOn(FileReader.prototype, 'readAsDataURL')
    const make = bytes => new File([bytes], 'same.txt', { type: 'text/plain' })
    const result = await prepareDocumentSelection([], [make(a), make(a), make(b)], policy, owns)
    expect(result).toHaveLength(2)
    expect(reads.mock.calls.every(([blob]) => blob.size <= 65536)).toBe(true)
    expect(encoded).not.toHaveBeenCalled()
  })
  it('sends each original Blob once in sequence with scoped metadata and returns byte-free references', async () => {
    setAccessToken(validToken)
    const files = ['résumé.txt', 'two.txt'].map(name => new File(['abc'], name, { type: 'text/plain' }))
    let finish
    const fetch = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce(response(files[1]))
    vi.stubGlobal('fetch', fetch)
    const pending = transfer(files.map(staged), { purpose: 'section', sectionKey: 'section-1' })
    expect(fetch).toHaveBeenCalledTimes(1)
    finish(response(files[0]))
    const { references: refs } = await pending
    expect(fetch).toHaveBeenCalledTimes(2)
    fetch.mock.calls.forEach(([path, init], index) => {
      const url = new URL(path, 'http://fixture.invalid')
      expect(url.pathname).toMatch(/\/runtime-instances\/selected%2Frevision\/document-uploads$/)
      expect(Object.fromEntries(url.searchParams)).toEqual({ purpose: 'section', sectionKey: 'section-1', customerId: 'customer-1', tenantId: 'tenant-1' })
      expect(init.body).toBe(files[index]); expect(init.method).toBe('POST')
      expect(init.headers.get('Content-Type')).toBe('application/octet-stream')
      expect(init.headers.get('Authorization')).toBe('Bearer ' + validToken)
      expect(JSON.parse(decodeURIComponent(init.headers.get('X-Document-Metadata')))).toEqual({ fileName: files[index].name, mimeType: files[index].type })
      expect(refs[index]).toEqual({ uploadId: expect.any(String), fileName: files[index].name, sizeBytes: 3, mimeType: files[index].type, assetType: 'CUSTOMER_DOCUMENT' })
    })
  })
  it.each(['401', '502', 'bad checksum', 'mismatched size', 'scope changed'])('aborts the batch on %s and never replays a body', async kind => {
    setAccessToken(validToken)
    const file = new File(['abc'], 'file.txt')
    let current = true
    vi.stubGlobal('fetch', vi.fn(async () => {
      if (kind === 'scope changed') current = false
      if (kind === '401' || kind === '502') return { ok: false, status: Number(kind), json: async () => ({}) }
      return response(file, kind === 'bad checksum' ? { sha256: 'broken' } : kind === 'mismatched size' ? { sizeBytes: 4 } : {})
    }))
    await expect(transfer([staged(file), staged(file)], { owns: () => current })).rejects.toThrow()
    expect(fetch.mock.calls.filter(([, request]) => request.method === 'POST')).toHaveLength(1)
  })
})
