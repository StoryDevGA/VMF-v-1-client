import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToasterProvider } from '../../components/Toaster'
import { validateUIContractForm } from './superAdminUiContracts.constants.js'
import SuperAdminUiContractEditor from './SuperAdminUiContractEditor.jsx'
import { WORKFLOW_POLICY_GOVERNED_ACTION_OPTIONS } from '../SuperAdminWorkflowPolicies/superAdminWorkflowPolicies.constants.js'

const navigateMock = vi.fn()
const {
  cloneUiContractMock,
  createUiContractMock,
  getUiContractQueryMock,
  listFrameworkPackagesQueryMock,
  listWorkflowPoliciesQueryMock,
  routeParamsMock,
  updateUiContractMock,
} = vi.hoisted(() => ({
  cloneUiContractMock: vi.fn(),
  createUiContractMock: vi.fn(),
  getUiContractQueryMock: vi.fn(),
  listFrameworkPackagesQueryMock: vi.fn(),
  listWorkflowPoliciesQueryMock: vi.fn(),
  routeParamsMock: { value: {} },
  updateUiContractMock: vi.fn(),
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useParams: () => routeParamsMock.value,
  }
})

vi.mock('../../store/api/runtimeControlApi.js', () => ({
  useCloneUiContractMutation: () => [cloneUiContractMock, { isLoading: false }],
  useCreateUiContractMutation: () => [createUiContractMock, { isLoading: false }],
  useGetUiContractQuery: getUiContractQueryMock,
  useListFrameworkPackagesQuery: listFrameworkPackagesQueryMock,
  useListWorkflowPoliciesQuery: listWorkflowPoliciesQueryMock,
  useUpdateUiContractMutation: () => [updateUiContractMock, { isLoading: false }],
}))

function editorTree(path = '/') {
  return (
    <MemoryRouter initialEntries={[path]}>
      <ToasterProvider>
        <SuperAdminUiContractEditor />
      </ToasterProvider>
    </MemoryRouter>
  )
}

function renderEditor() {
  return render(editorTree())
}

describe('SuperAdminUiContractEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    routeParamsMock.value = {}
    getUiContractQueryMock.mockReturnValue({ data: undefined, isLoading: false, error: null })
    listFrameworkPackagesQueryMock.mockReturnValue({
      data: {
        data: [
          {
            id: 'pkg-vmf-231',
            packageKey: 'vmf-2-3-1',
            packageName: 'VMF 2.3.1',
            frameworkKey: 'VMF',
            version: '2.3.1',
            status: 'ACTIVE',
            sections: [
              {
                sectionKey: 'customer_problem',
                runtimePath: 'framework_state.sections.customer_problem',
                required: true,
              },
            ],
            workflowBindings: [{ policyKey: 'submit-for-review' }],
          },
        ],
        meta: { page: 1, totalPages: 1, total: 1 },
      },
      isLoading: false,
      error: null,
    })
    listWorkflowPoliciesQueryMock.mockReturnValue({
      data: {
        data: [
          {
            key: 'submit-for-review',
            status: 'ACTIVE',
            governedAction: 'SUBMIT_FOR_REVIEW',
          },
          {
            key: 'approve-gate',
            status: 'ACTIVE',
            governedAction: 'APPROVE',
          },
        ],
      },
      isLoading: false,
      error: null,
    })
  })

  it('preserves the original baseline and stops stale saves on same-contract refresh', () => {
    routeParamsMock.value = { uiContractId: 'one' }
    const load = updatedAt => getUiContractQueryMock.mockReturnValue({ currentData: { data: { id: 'one', name: updatedAt, updatedAt } } })
    load('First')
    const view = renderEditor()
    getUiContractQueryMock.mockReturnValue({
      currentData: { data: { id: 'one', name: 'First', updatedAt: 'First' } },
      error: { status: 503 },
    })
    view.rerender(editorTree())
    expect(screen.getByDisplayValue('First')).toBeInTheDocument()
    expect(screen.getByText(/saved version changed/i)).toBeInTheDocument()
    load('Second')
    view.rerender(editorTree())
    expect(screen.getByDisplayValue('First')).toBeInTheDocument()
    expect(screen.getByText(/saved version changed/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled()
  })

  it('removes the previous form while another contract loads', () => {
    routeParamsMock.value = { uiContractId: 'one' }
    const data = { data: { updatedAt: 'v1', id: 'one', name: 'First' } }
    getUiContractQueryMock.mockReturnValue({ currentData: data })
    const view = renderEditor()
    expect(screen.getByDisplayValue('First')).toBeInTheDocument()
    routeParamsMock.value = { uiContractId: 'two' }
    getUiContractQueryMock.mockReturnValue({ data, isFetching: true })
    view.rerender(editorTree())
    expect(screen.queryByDisplayValue('First')).toBeNull()
    expect(screen.queryByRole('button', { name: /save changes/i })).toBeNull()
  })

  it('prevents the clone endpoint from silently discarding configuration changes', () => {
    getUiContractQueryMock.mockReturnValue({ currentData: { data: { updatedAt: '2026-04-29T08:00:00.000Z',
      id: 'source', name: 'Source', frameworkKeys: ['VMF'], isLocked: true,
    } } })
    render(editorTree('/new?cloneFrom=source'))
    const save = screen.getByRole('button', { name: /save clone/i })
    fireEvent.change(screen.getByLabelText(/ui contract key/i), { target: { value: 'copy' } })
    const frameworks = screen.getByLabelText(/framework keys/i)
    fireEvent.change(frameworks, { target: { value: 'ALT' } })
    expect(screen.getByText(/restore the original configuration/i)).toBeInTheDocument()
    expect(save).toBeDisabled()
    fireEvent.submit(save.closest('form'))
    expect(cloneUiContractMock).not.toHaveBeenCalled()
    fireEvent.change(frameworks, { target: { value: 'VMF' } })
    expect(save).toBeEnabled()
  })

  it('syncs package sections into structured UI Contract section rows', async () => {
    const user = userEvent.setup()
    renderEditor()

    await user.selectOptions(screen.getByLabelText('Source Package'), 'vmf-2-3-1')
    await user.click(screen.getByRole('tab', { name: /sections/i }))
    await user.click(screen.getByRole('button', { name: /sync sections from package/i }))

    expect(screen.getByText('customer_problem')).toBeInTheDocument()
    expect(screen.getByText('framework_state.sections.customer_problem')).toBeInTheDocument()
    expect(screen.getByText('Customer Problem')).toBeInTheDocument()
    expect(screen.getByText('MAPPED')).toBeInTheDocument()
  })

  it('keeps draft source packages selectable while activating a UI Contract independently', async () => {
    const user = userEvent.setup()
    listFrameworkPackagesQueryMock.mockReturnValue({
      data: {
        data: [
          {
            id: 'pkg-vmf-231',
            packageKey: 'vmf-2-3-1',
            packageName: 'VMF 2.3.1',
            frameworkKey: 'VMF',
            version: '2.3.1',
            status: 'DRAFT',
            sections: [],
            workflowBindings: [],
          },
        ],
        meta: { page: 1, totalPages: 1, total: 1 },
      },
      isLoading: false,
      error: null,
    })

    renderEditor()

    await user.selectOptions(screen.getByDisplayValue('DRAFT'), 'ACTIVE')
    const sourcePackage = screen.getByLabelText('Source Package')

    expect(screen.getByRole('option', { name: 'VMF 2.3.1 - VMF - v2.3.1' })).toBeInTheDocument()
    await user.selectOptions(sourcePackage, 'vmf-2-3-1')
    expect(sourcePackage).toHaveValue('vmf-2-3-1')
  })

  it('offers known governed actions even when they are not package workflow bindings', async () => {
    renderEditor()

    const governedAction = document.querySelector('#governed-action')
    expect(governedAction).not.toBeNull()
    const optionValues = within(governedAction).getAllByRole('option', { hidden: true })
      .map((option) => option.getAttribute('value'))

    expect(optionValues).toEqual(expect.arrayContaining(
      WORKFLOW_POLICY_GOVERNED_ACTION_OPTIONS.map((option) => option.value),
    ))
  })

  it('keeps JSON as read-only inspection output', async () => {
    const user = userEvent.setup()
    renderEditor()

    await user.click(screen.getByRole('tab', { name: /json \/ diff/i }))

    const preview = screen.getByLabelText(/ui contract json preview/i)
    expect(within(preview).queryByRole('textbox')).not.toBeInTheDocument()
    expect(preview).toHaveTextContent('"sections"')
  })

  it('does not infer a missing source package from version or section metadata', async () => {
    routeParamsMock.value = { uiContractId: 'ui-contract-vmf' }
    getUiContractQueryMock.mockReturnValue({
      currentData: {
        data: { updatedAt: '2026-04-29T08:00:00.000Z',
          id: 'ui-contract-vmf',
          uiContractKey: 'vmf-ui-contract-v1',
          name: 'VMF UI Contract',
          status: 'ACTIVE',
          frameworkKeys: ['VMF'],
          compatibilityTags: [],
          sourcePackageKey: '',
          sourcePackageVersion: '2.3.1',
          sourceFrameworkKey: 'VMF',
          sections: [
            {
              sectionKey: 'customer_problem',
              runtimePath: 'framework_state.sections.customer_problem',
              sourcePackageKey: 'vmf-2-3-1',
              label: 'Customer Problem',
              displayOrder: 10,
            },
          ],
          lifecycleStages: [],
          actions: [],
        },
      },
      isLoading: false,
      error: null,
    })
    listFrameworkPackagesQueryMock.mockReturnValue({
      data: {
        data: [
          {
            packageKey: '',
            packageName: 'VMF 2.3.1',
            frameworkKey: 'VMF',
            version: '2.3.1',
            status: 'DEPRECATED',
            sections: [],
            workflowBindings: [],
          },
          {
            packageKey: '',
            packageName: 'VMF Duplicate',
            frameworkKey: 'CMF',
            version: '2.3.1',
            status: 'DEPRECATED',
            sections: [],
            workflowBindings: [],
          },
        ],
      },
      isLoading: false,
      error: null,
    })

    renderEditor()

    const sourcePackage = await screen.findByLabelText('Source Package')
    await screen.findByDisplayValue('VMF UI Contract')
    expect(sourcePackage).toHaveValue('')
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled()
  })

  it('keeps a visible runtime-managed row blocked until the administrator explicitly hides it', async () => {
    const user = userEvent.setup()
    routeParamsMock.value = { uiContractId: 'ui-managed' }
    const source = listFrameworkPackagesQueryMock().data.data[0]
    source.sections[0].sectionMode = 'RUNTIME_MANAGED'
    getUiContractQueryMock.mockReturnValue({ currentData: { data: { updatedAt: '2026-04-29T08:00:00.000Z',
      id: 'ui-managed', name: 'Managed', frameworkKeys: ['VMF'], sourcePackageKey: source.packageKey,
      sourcePackageVersion: source.version, sourceFrameworkKey: source.frameworkKey,
      sections: [{ ...source.sections[0], isVisible: true, label: 'Managed output' }],
    } } })
    renderEditor()
    await screen.findByDisplayValue('Managed')
    await user.click(screen.getByRole('tab', { name: /sections/i }))
    const save = screen.getByRole('button', { name: /save changes/i })
    expect(save).toBeDisabled()
    fireEvent.submit(save.closest('form'))
    expect(updateUiContractMock).not.toHaveBeenCalled()
    expect(screen.getAllByText(/Runtime-managed section customer_problem must remain hidden/).length).toBeGreaterThan(0)
    const row = screen.getByRole('row', { name: /Managed output/ })
    expect(within(row).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    await user.click(within(row).getByRole('button', { name: 'Edit' }))
    const visible = screen.getByRole('checkbox', { name: 'Visible' })
    expect(visible).toBeChecked()
    await user.click(visible)
    await user.click(screen.getByRole('button', { name: 'Save Section' }))
    expect(save).toBeEnabled()
    updateUiContractMock.mockReturnValue({ unwrap: vi.fn().mockResolvedValue({}) })
    await user.click(save)
    expect(updateUiContractMock.mock.calls[0][0].expectedUpdatedAt).toBe('2026-04-29T08:00:00.000Z')
    expect(updateUiContractMock.mock.calls[0][0].sections).toMatchObject([
      { sectionKey: 'customer_problem', runtimePath: source.sections[0].runtimePath, isVisible: false },
    ])
  })

  it('retains hidden and runtime-managed rows and requires explicit correction of a blank path', async () => {
    const user = userEvent.setup()
    routeParamsMock.value = { uiContractId: 'ui-review' }
    const source = listFrameworkPackagesQueryMock().data.data[0]
    source.sections.push({ sectionKey: 'outcome-handoff', runtimePath: 'state.handoff', sectionMode: 'RUNTIME_MANAGED' })
    getUiContractQueryMock.mockReturnValue({ currentData: { data: { updatedAt: '2026-04-29T08:00:00.000Z',
      id: 'ui-review', name: 'Review', frameworkKeys: ['VMF'], sourcePackageKey: source.packageKey,
      sourcePackageVersion: source.version, sourceFrameworkKey: source.frameworkKey,
      sections: [{ sectionKey: 'customer_problem', runtimePath: '', isVisible: false, label: 'Output Requirements' }],
    } } })
    renderEditor()
    await screen.findByDisplayValue('Review')
    await user.click(screen.getByRole('tab', { name: /sections/i }))
    const sync = screen.getByRole('button', { name: /sync sections/i })
    expect(sync).toBeDisabled()
    const hidden = screen.getByRole('row', { name: /Output Requirements/ })
    expect(within(hidden).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    const save = screen.getByRole('button', { name: /save changes/i })
    fireEvent.submit(save.closest('form'))
    expect(updateUiContractMock).not.toHaveBeenCalled()
    await user.click(within(hidden).getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: /use package path/i }))
    await user.click(screen.getByRole('button', { name: 'Save Section' }))
    await user.click(sync)
    await user.click(screen.getByRole('tab', { name: /json/i }))
    const preview = JSON.parse(screen.getByLabelText('UI Contract JSON preview').textContent)
    expect(preview.sections).toMatchObject([
      { sectionKey: 'customer_problem', runtimePath: source.sections[0].runtimePath, isVisible: false },
      { sectionKey: 'outcome-handoff', isVisible: false, isEditable: false, isReadOnlyDisplay: true },
    ])
    expect(save).toBeEnabled()
    updateUiContractMock.mockReturnValue({ unwrap: vi.fn().mockResolvedValue({}) })
    await user.click(save)
    expect(updateUiContractMock).toHaveBeenCalledTimes(1)
    expect(updateUiContractMock.mock.calls[0][0]).toMatchObject({
      uiContractId: 'ui-review',
      sections: [
        { sectionKey: 'customer_problem', runtimePath: source.sections[0].runtimePath, isVisible: false },
        { sectionKey: 'outcome-handoff', runtimePath: 'state.handoff', isVisible: false, isEditable: false, isReadOnlyDisplay: true },
      ],
    })
  })

  it('locks direct editing and offers clone for locked UI Contracts', async () => {
    const user = userEvent.setup()
    routeParamsMock.value = { uiContractId: 'ui-contract-vmf' }
    getUiContractQueryMock.mockReturnValue({
      currentData: {
        data: { updatedAt: '2026-04-29T08:00:00.000Z',
          id: 'ui-contract-vmf',
          uiContractKey: 'vmf-ui-contract-v1',
          name: 'VMF UI Contract',
          status: 'ACTIVE',
          componentVersion: 1,
          versionStatus: 'ACTIVE',
          lineageId: 'ui-contract-vmf',
          isLocked: true,
          lockedByPackageKeys: ['vmf-qa-manual-951'],
          frameworkKeys: ['VMF'],
          compatibilityTags: [],
          sections: [],
          lifecycleStages: [],
          actions: [],
        },
      },
      isLoading: false,
      error: null,
    })

    renderEditor()

    expect(screen.getByText(/locked runtime control records cannot be edited directly/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: /^clone$/i }))
    expect(navigateMock).toHaveBeenCalledWith('/super-admin/runtime-control/ui-contracts/new?cloneFrom=ui-contract-vmf')
  })

  it('omits immutable UI Contract keys from edit save payloads', async () => {
    const user = userEvent.setup()
    const unwrap = vi.fn().mockResolvedValue({})
    updateUiContractMock.mockReturnValue({ unwrap })
    routeParamsMock.value = { uiContractId: 'ui-contract-vmf' }
    getUiContractQueryMock.mockReturnValue({
      currentData: {
        data: { updatedAt: '2026-04-29T08:00:00.000Z',
          id: 'ui-contract-vmf',
          uiContractKey: 'vmf-ui-contract-v1',
          name: 'VMF UI Contract',
          status: 'DRAFT',
          componentVersion: 1,
          versionStatus: 'DRAFT',
          lineageId: 'ui-contract-vmf',
          isLocked: false,
          frameworkKeys: ['VMF'],
          compatibilityTags: [],
          sections: [],
          lifecycleStages: [],
          actions: [],
        },
      },
      isLoading: false,
      error: null,
    })

    renderEditor()

    await screen.findByDisplayValue('VMF UI Contract')
    await user.click(screen.getByRole('button', { name: /save changes/i }))

    expect(updateUiContractMock).toHaveBeenCalledWith(expect.objectContaining({
      uiContractId: 'ui-contract-vmf',
      name: 'VMF UI Contract',
    }))
    expect(updateUiContractMock.mock.calls[0][0].uiContractKey).toBeUndefined()
  })
})

describe('UI Contract integrity across frameworks', () => {
  const section = { sectionKey: 'risk', runtimePath: 'state.risk', label: 'Risk', isVisible: false }
  const sourcePackage = { packageKey: 'alt', status: 'ACTIVE', frameworkKey: 'ALT', version: '1.0.0', sections: [section],
    workflowBindings: [{ policyKey: 'approve' }, { policyKey: 'review-gate' }] }
  const form = { name: 'Risk', frameworkKeys: 'ALT', uiContractKey: 'risk-view', sourcePackageKey: 'alt',
    sourceFrameworkKey: 'ALT', sourcePackageVersion: '1.0.0', sections: [section] }
  const check = (fields, options) => validateUIContractForm({ ...form, ...fields }, { sourcePackage, ...options }).errors
  const action = (governedAction, actionKey = 'NEXT') => ({ actionKey, governedAction, buttonLabel: 'Next', displayOrder: 0 })

  it('refuses ambiguous sources, mismatched paths and missing optional rows', () => {
    expect(check({})).toEqual({})
    expect(check({}, { sourcePackage: { ...sourcePackage, status: 'ARCHIVED' } }).sourcePackageKey).toBeTruthy()
    expect(check({ frameworkKeys: 'VMF' }).sourcePackageKey).toBeTruthy()
    expect(check({ actions: [action('', 'SAVE')] }).actions).toMatch(/governedAction/)
    expect(check({ sections: [] }).sections).toMatch(/missing package sections/i)
    expect(check({ sections: [{ ...section, runtimePath: 'state.Risk' }] }).sections).toMatch(/must match/)
    expect(check({ sourcePackageVersion: '1.0.1' }).sourcePackageKey).toBeTruthy()
    for (const extra of [{ ...section, sectionKey: 'RISK', runtimePath: 'state.other' }, { ...section, sectionKey: 'other' }]) {
      expect(check({}, { sourcePackage: { ...sourcePackage, sections: [section, extra] } }).sections).toBeTruthy()
    }
    expect(check({}, { originalSections: [{ ...section, sectionKey: 'private', isCustom: true }] }).sections).toMatch(/hidden/)
  })

  it('enforces visible order and requires global or package-bound active actions', () => {
    const policies = [{ key: 'review-gate', status: 'ACTIVE', governedAction: 'CUSTOM_REVIEW' }]
    const actions = [action('SAVE'), action('CUSTOM_REVIEW', 'REVIEW')]
    expect(check({ actions }, { policies }).actions).toMatch(/unique/)
    expect(check({ actions: [actions[0], { ...actions[1], isVisible: false }] }).actions).toBeUndefined()
    expect(check({ actions: [actions[1]] }, { policies }).actions).toBeUndefined()
    for (const policy of [{ ...policies[0], status: 'INACTIVE' }, { ...policies[0], key: 'unrelated' }]) {
      expect(check({ actions: [actions[1]] }, { policies: [policy] }).actions).toMatch(/active workflow/)
    }
    for (const key of ['APPROVE', 'REVIEW_GATE', 'REVIEW-GATE']) {
      expect(check({ actions: [action(key)] }, { policies }).actions).toMatch(/policy key/)
    }
    expect(check({ actions: [actions[1]] }, { policiesIncomplete: true }).actions).toMatch(/Cannot verify/)
  })
})
