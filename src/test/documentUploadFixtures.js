export const uploadPolicyRead = { currentData: { data: {
  maxFileBytes: 2500000, maxPptxBytes: 40000000, maxFiles: 5, maxBatchBytes: 47185920,
  extensions: ['csv', 'docx', 'md', 'pdf', 'pptx', 'txt'],
} } }

export const testSectionDocumentId = 'section_document_aaaaaaaaaaaaaaaa'
export const stagedDocumentReferences = async (documents, _scope, purpose) => ({
  references: documents.map(({ fileName, mimeType, sizeBytes }) => ({ uploadId: crypto.randomUUID(), fileName, mimeType, sizeBytes, assetType: 'CUSTOMER_DOCUMENT' })),
  sectionDocumentIds: purpose === 'section' ? documents.map((_, i) => i === 0 ? testSectionDocumentId : 'section_document_' + String(i).padStart(16, '0')) : [],
})
