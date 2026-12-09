/**
 * Router Tests
 *
 * Tests navigation and route rendering
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, RouterProvider, createMemoryRouter, useLocation } from 'react-router-dom'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { ToasterProvider } from '../../components/Toaster'
import { baseApi } from '../../store/api/baseApi.js'
import authReducer from '../../store/slices/authSlice.js'
import tenantContextReducer from '../../store/slices/tenantContextSlice.js'

vi.mock('../../pages/SuperAdminInvitations', () => ({
  default: () => <h1>Invitation Management</h1>,
}))

vi.mock('../../pages/SuperAdminSystemVersioning', () => ({
  default: () => <h1>System Versioning Policy</h1>,
}))

vi.mock('../../pages/SuperAdminRuntimeControl', () => ({
  default: () => <h1>Runtime Control Dashboard</h1>,
}))

vi.mock('../../pages/SuperAdminOutcomeStudioReadiness', () => ({
  default: () => <h1>Application Readiness Administration</h1>,
}))

vi.mock('../../pages/SuperAdminFrameworkPackages', () => ({
  default: () => <h1>Framework Packages</h1>,
}))

vi.mock('../../pages/SuperAdminFrameworkPackageEditor', () => ({
  default: () => <h1>Framework Package Editor</h1>,
}))

vi.mock('../../pages/SuperAdminAgents', () => ({
  default: () => <h1>Agents</h1>,
}))

vi.mock('../../pages/SuperAdminSkills', () => ({
  default: () => <h1>Skills</h1>,
}))

vi.mock('../../pages/SuperAdminSkillEditor', () => ({
  default: () => <h1>Skill Editor</h1>,
}))

vi.mock('../../pages/SuperAdminWorkflowPolicies', () => ({
  default: () => <h1>Workflow Policies</h1>,
}))

vi.mock('../../pages/SuperAdminWorkflowPolicyEditor', () => ({
  default: () => <h1>Workflow Policy Editor</h1>,
}))

vi.mock('../../pages/SuperAdminRuntimePathRegistry', () => ({
  default: () => <h1>Runtime Paths</h1>,
}))

vi.mock('../../pages/SuperAdminDeniedAccessLogs', () => ({
  default: () => <h1>Denied Access Logs</h1>,
}))

vi.mock('../../pages/EditUsers/EditUsers', () => ({
  default: () => <h1>Edit Users</h1>,
}))

vi.mock('../../pages/MaintainTenants/MaintainTenants', () => ({
  default: () => <h1>Maintain Tenants</h1>,
}))

vi.mock('../../pages/MaintainVmfs', () => ({
  default: () => <h1>VMF Workspace</h1>,
}))

vi.mock('../../pages/RuntimeWorkspace', () => ({
  default: () => <h1>Runtime Workspace</h1>,
}))

vi.mock('../../pages/OutcomeStudioWorkspace', () => ({
  default: () => <h1>Outcome Studio</h1>,
}))

vi.mock('../../pages/Dashboard', () => ({
  default: () => <h1>Dashboard</h1>,
}))

import { router } from '../index'
import { LoadingFallback } from '../LoadingFallback.jsx'

describe('archived draft bookmark compatibility', () => {
  function Destination() {
    const location = useLocation()
    return <h1>{location.pathname}{location.search}</h1>
  }
  const findRoute = (routes, path) => {
    for (const route of routes) {
      if (route.path === path) return route
      const child = findRoute(route.children || [], path)
      if (child) return child
    }
  }

  it.each([
    ['outcome-studio/am02-preview', 'archived-excerpts'],
    ['outcome-studio/am02-handoff', 'website-analysis'],
    ['website-analysis', 'website-analysis'],
  ])('redirects %s to the same saved variant in Outcome Studio', async (suffix, draft) => {
    const route = findRoute(router.routes, `runtime/:runtimeInstanceId/${suffix}`)
    const key = 'ss060-am02-0123456789abcdef01234567'
    // Exercise the real redirect element; entitlement behavior is covered separately below.
    render(<MemoryRouter initialEntries={[`/app/runtime/${key}/${suffix}`]}>
      <Routes>
        <Route path={`/app/runtime/:runtimeInstanceId/${suffix}`} element={route.element.props.children} />
        <Route path="/app/runtime/:runtimeInstanceId/outcome-studio" element={<Destination />} />
      </Routes>
    </MemoryRouter>)
    expect(await screen.findByRole('heading')).toHaveTextContent(`/app/runtime/${key}/outcome-studio?draft=${draft}`)
  })

  it('refuses a non-reserved Runtime without mounting ordinary Outcome Studio', () => {
    const route = findRoute(router.routes, 'runtime/:runtimeInstanceId/outcome-studio/am02-preview')
    const testRouter = createMemoryRouter([
      { path: '/app/runtime/:runtimeInstanceId/outcome-studio/am02-preview', element: route.element.props.children },
      { path: '/app/runtime/:runtimeInstanceId/outcome-studio', element: <h1>Must not mount</h1> },
    ], { initialEntries: ['/app/runtime/ordinary-runtime/outcome-studio/am02-preview'] })
    render(<RouterProvider router={testRouter} />)
    expect(screen.getByRole('alert')).toHaveTextContent('The preview is unavailable for this workspace.')
    expect(screen.queryByRole('heading', { name: 'Must not mount' })).not.toBeInTheDocument()
  })
})

const ROUTE_TEST_TIMEOUT = 15000

/** Create a fresh Redux store for each test */
function createTestStore(preloadedState) {
  return configureStore({
    reducer: {
      auth: authReducer,
      tenantContext: tenantContextReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (gDM) => gDM().concat(baseApi.middleware),
    preloadedState,
  })
}

/** Render helper that wraps with both Provider and ToasterProvider */
function renderWithProviders(ui, { store } = {}) {
  const testStore = store ?? createTestStore()
  return render(
    <Provider store={testStore}>
      <ToasterProvider>{ui}</ToasterProvider>
    </Provider>,
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date())
  vi.useRealTimers()
})

describe('Router', () => {
  describe('Route Configuration', () => {
    it('should redirect root path to login when unauthenticated', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/'],
      })

      renderWithProviders(<RouterProvider router={testRouter} />)

      expect(
        await screen.findByRole('heading', { name: /^sign in$/i }, { timeout: 10000 }),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render help page at /help', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/help'],
      })

      renderWithProviders(<RouterProvider router={testRouter} />)

      expect(await screen.findByRole('heading', { name: /^help center$/i }, { timeout: 10000 })).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render help page at legacy /about route', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/about'],
      })

      renderWithProviders(<RouterProvider router={testRouter} />)

      expect(await screen.findByRole('heading', { name: /^help center$/i }, { timeout: 10000 })).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render dashboard page at /app/dashboard for authenticated users', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/app/dashboard'],
      })

      const store = createTestStore({
        auth: {
          user: { id: 'u-1', name: 'User', email: 'user@example.com', memberships: [] },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole('heading', { name: /^dashboard$/i }, { timeout: 10000 }),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should require the customer-admin route guard on edit-users only', () => {
      const rootRoute = router.routes.find((route) => route.path === '/')
      const appRoute = rootRoute?.children?.find((route) => route.path === 'app')
      const customerAppRoute = appRoute?.children?.[0]
      const administrationRoute = customerAppRoute?.children?.find(
        (route) => route.path === 'administration',
      )
      const guardedAdminGroup = administrationRoute?.children?.find(
        (route) => route.element?.props?.requiredSelectedCustomerRole === 'CUSTOMER_ADMIN',
      )
      const guardedPaths = (guardedAdminGroup?.children ?? []).map((route) => route.path)

      expect(guardedAdminGroup?.element?.props?.requiredSelectedCustomerRole).toBe(
        'CUSTOMER_ADMIN',
      )
      expect(guardedAdminGroup?.element?.props?.unauthorizedRedirect).toBe('/app/dashboard')
      expect(guardedPaths).toEqual(['edit-users'])
    })

    it('should render edit-users for customer admins when the selected customer context matches', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/app/administration/edit-users'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'customer-admin-1',
            name: 'Customer Admin',
            email: 'admin@example.com',
            memberships: [{ customerId: 'cust-1', roles: ['CUSTOMER_ADMIN'] }],
            tenantMemberships: [],
            vmfGrants: [],
          },
          status: 'authenticated',
        },
        tenantContext: {
          customerId: 'cust-1',
          tenantId: null,
          tenantName: null,
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole('heading', { name: /^edit users$/i }, { timeout: 10000 }),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should allow customer-admin routes before customer context initialization when the user has a customer-admin membership', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/app/administration/maintain-tenants'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'customer-admin-2',
            name: 'Customer Admin',
            email: 'admin2@example.com',
            memberships: [{ customerId: 'cust-2', roles: ['CUSTOMER_ADMIN'] }],
            tenantMemberships: [],
            vmfGrants: [],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^maintain tenants$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should require selected-scope VMF_VIEW permission on the VMF workspace route', () => {
      const rootRoute = router.routes.find((route) => route.path === '/')
      const appRoute = rootRoute?.children?.find((route) => route.path === 'app')
      const customerAppRoute = appRoute?.children?.[0]
      const workspacesRoute = customerAppRoute?.children?.find(
        (route) => route.path === 'workspaces',
      )
      const vmfGuardRoute = workspacesRoute?.children?.find(
        (route) => route.element?.props?.requiredSelectedScopePermission === 'VMF_VIEW',
      )
      const vmfRoute = vmfGuardRoute?.children?.find((route) => route.path === 'vmf')

      expect(vmfGuardRoute?.element?.props?.requiredSelectedScopePermission).toBe('VMF_VIEW')
      expect(vmfGuardRoute?.element?.props?.unauthorizedRedirect).toBe('/app/dashboard')
      expect(vmfRoute?.path).toBe('vmf')
    })

    it('guards both Intelligence Hub and Intelligence Quality direct routes by Core and VMF_VIEW', () => {
      const rootRoute = router.routes.find((route) => route.path === '/')
      const appRoute = rootRoute?.children?.find((route) => route.path === 'app')
      const customerAppRoute = appRoute?.children?.[0]
      for (const path of ['intelligence', 'intelligence/quality']) {
        const route = customerAppRoute?.children?.find((entry) => entry.path === path)
        expect(route?.element?.props?.requiredTier).toBe('CORE')
        expect(route?.element?.props?.children?.props?.requiredSelectedScopePermission).toBe('VMF_VIEW')
      }
    })

    it('should route runtime workspaces without hard-coding VMF_VIEW before runtime type resolution', () => {
      const rootRoute = router.routes.find((route) => route.path === '/')
      const appRoute = rootRoute?.children?.find((route) => route.path === 'app')
      const customerAppRoute = appRoute?.children?.[0]
      const runtimeRoute = customerAppRoute?.children?.find(
        (route) => route.path === 'runtime/:runtimeInstanceId',
      )

      expect(runtimeRoute?.path).toBe('runtime/:runtimeInstanceId')
      expect(runtimeRoute?.element?.props?.requiredSelectedScopePermission).toBeUndefined()
      expect(runtimeRoute?.children).toBeUndefined()
      const workbenchRoute = customerAppRoute?.children?.find(
        (route) => route.path === 'runtime/:runtimeInstanceId/workbench',
      )
      expect(workbenchRoute?.element?.props?.requiredTier).toBe('CORE')
      expect(workbenchRoute?.element?.props?.requiredSelectedScopePermission).toBeUndefined()
      const outcomeStudioRoute = customerAppRoute?.children?.find(
        (route) => route.path === 'runtime/:runtimeInstanceId/outcome-studio',
      )
      expect(outcomeStudioRoute?.element?.props?.requiredSelectedScopePermission).toBeUndefined()
    })

    it('should render the runtime workspace route for authenticated customer users', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/app/runtime/value-narrative-001'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'customer-user-1',
            name: 'Customer User',
            email: 'customer@example.com',
            memberships: [{ customerId: 'cust-1', roles: ['USER'] }],
            tenantMemberships: [],
            vmfGrants: [],
            customerScopes: [{ customerId: 'cust-1', featureEntitlements: ['VMF'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole('heading', { name: /^runtime workspace$/i }, { timeout: 10000 }),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the standalone Outcome Studio route for authenticated customer users', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/app/runtime/value-narrative-001/outcome-studio'],
      })
      const store = createTestStore({
        auth: {
          user: {
            id: 'customer-user-1',
            memberships: [{ customerId: 'cust-1', roles: ['USER'] }],
            tenantMemberships: [],
            vmfGrants: [],
            customerScopes: [{ customerId: 'cust-1', featureEntitlements: ['VMF'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(await screen.findByRole('heading', { name: /^outcome studio$/i })).toBeInTheDocument()
      expect(screen.getAllByRole('main')).toHaveLength(1)
    }, ROUTE_TEST_TIMEOUT)

    it('should redirect the legacy manage-vmfs route to the VMF workspace route', () => {
      const rootRoute = router.routes.find((route) => route.path === '/')
      const appRoute = rootRoute?.children?.find((route) => route.path === 'app')
      const customerAppRoute = appRoute?.children?.[0]
      const administrationRoute = customerAppRoute?.children?.find(
        (route) => route.path === 'administration',
      )
      const legacyVmfRoute = administrationRoute?.children?.find(
        (route) => route.path === 'manage-vmfs',
      )

      expect(legacyVmfRoute?.element?.props?.to).toBe('/app/workspaces/vmf')
      expect(legacyVmfRoute?.element?.props?.replace).toBe(true)
    })

    it('should render super-admin dashboard at /super-admin/dashboard for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/dashboard'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^customer governance$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should keep blocking SUPER_ADMIN users from customer-admin routes', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/app/administration/edit-users'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-customer-admin-route-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
            tenantMemberships: [],
            vmfGrants: [],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^customer governance$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should configure /super-admin/invitations as a redirect to the unified customer admin invitations view', () => {
      const rootRoute = router.routes.find((route) => route.path === '/')
      const superAdminRoute = rootRoute?.children?.find((route) => route.path === 'super-admin')
      const invitationsRoute = superAdminRoute?.children?.find((route) => route.path === 'invitations')

      expect(invitationsRoute?.element?.props?.to).toBe('/super-admin/customers?view=invitations')
      expect(invitationsRoute?.element?.props?.replace).toBe(true)
    })

    it('should render super-admin system versioning page at /super-admin/system-versioning for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/system-versioning'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-versioning-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^system versioning policy$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Runtime Control dashboard at /super-admin/runtime-control for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-runtime-control-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^runtime control dashboard$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Framework Packages page at /super-admin/runtime-control/framework-packages for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/framework-packages'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-framework-packages-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^framework packages$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render Outcome Studio Readiness for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/outcome-studio-readiness'],
      })
      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-oes-readiness-1',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })
      renderWithProviders(<RouterProvider router={testRouter} />, { store })
      expect(await screen.findByRole('heading', { name: 'Application Readiness Administration' })).toBeInTheDocument()
      expect(screen.getAllByRole('main')).toHaveLength(1)
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Framework Registry page at /super-admin/runtime-control/framework-registry for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/framework-registry'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-framework-registry-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^framework registry$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Agents page at /super-admin/runtime-control/agents for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/agents'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-agents-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^agents$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Skills page at /super-admin/runtime-control/skills for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/skills'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-skills-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^skills$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Skill Editor create page at /super-admin/runtime-control/skills/new for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/skills/new'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-skill-editor-create-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^skill editor$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Skill Editor detail page at /super-admin/runtime-control/skills/:skillId for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/skills/skill-snapshot'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-skill-editor-detail-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^skill editor$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Workflow Policies page at /super-admin/runtime-control/workflow-policies for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/workflow-policies'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-workflow-policies-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /workflow policies/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Runtime Paths page at /super-admin/runtime-control/runtime-paths for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/runtime-paths'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-runtime-paths-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /runtime paths/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Skill Roles page at /super-admin/runtime-control/skill-roles for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/skill-roles'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-skill-roles-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /skill roles/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render the Skill Role create page at /super-admin/runtime-control/skill-roles/new for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/runtime-control/skill-roles/new'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-skill-roles-new-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /create skill role/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render super-admin denied access logs page at /super-admin/denied-access-logs for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/denied-access-logs'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-denied-logs-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^denied access logs$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should render super-admin dashboard at /super-admin root for super admins', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-2',
            name: 'Root Super Admin',
            email: 'root-super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^customer governance$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should block SUPER_ADMIN users from /app/dashboard and render super-admin dashboard', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/app/dashboard'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-blocked-1',
            name: 'Blocked Super Admin',
            email: 'blocked-super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      expect(
        await screen.findByRole(
          'heading',
          { name: /^customer governance$/i },
          { timeout: 10000 },
        ),
      ).toBeInTheDocument()
    }, ROUTE_TEST_TIMEOUT)

    it('should require SUPER_ADMIN role on /super-admin route group', () => {
      const rootRoute = router.routes.find((route) => route.path === '/')
      const superAdminRoute = rootRoute?.children?.find((route) => route.path === 'super-admin')

      expect(superAdminRoute?.element?.props?.requiredRole).toBe('SUPER_ADMIN')
      expect(superAdminRoute?.element?.props?.redirectTo).toBe('/super-admin/login')
    })

    it('should keep super-admin child routes in the expected order', () => {
      const rootRoute = router.routes.find((route) => route.path === '/')
      const superAdminRoute = rootRoute?.children?.find((route) => route.path === 'super-admin')
      const childPaths = (superAdminRoute?.children ?? []).map((route) => route.path ?? 'index')

      expect(childPaths).toEqual([
        'index',
        'dashboard',
        'runtime-control',
        'runtime-control/framework-registry',
        'runtime-control/runtime-paths',
        'runtime-control/runtime-paths/new',
        'runtime-control/runtime-paths/:pathId/edit',
        'runtime-control/skill-roles',
        'runtime-control/skill-roles/new',
        'runtime-control/skill-roles/:roleId',
        'runtime-control/skills',
        'runtime-control/skills/new',
        'runtime-control/skills/:skillId',
        'runtime-control/validation-registry',
        'runtime-control/validation-registry/new',
        'runtime-control/validation-registry/:validationId',
        'runtime-control/agents',
        'runtime-control/agents/new',
        'runtime-control/agents/:agentId',
        'runtime-control/workflow-policies',
        'runtime-control/workflow-policies/new',
        'runtime-control/workflow-policies/:policyId/edit',
        'runtime-control/framework-packages',
        'runtime-control/framework-packages/new',
        'runtime-control/framework-packages/:packageId/edit',
        'runtime-control/ui-contracts',
        'runtime-control/ui-contracts/new',
        'runtime-control/ui-contracts/:uiContractId',
        'runtime-control/knowledge-packs',
        'runtime-control/outcome-studio-readiness',
        'invitations',
        'license-levels',
        'roles',
        'customers',
        'system-versioning',
        'audit-logs',
        'denied-access-logs',
        'system-monitoring',
      ])
    })

  })

  describe('Navigation', () => {
    it('should render header logo on public pages', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/'],
      })

      renderWithProviders(<RouterProvider router={testRouter} />)

      await screen.findByRole('heading', { name: /^sign in$/i })
      expect(
        screen.getByRole('img', { name: 'StoryLineOS Logo' }),
      ).toBeInTheDocument()
    })

    it('should show grouped admin navigation for super admins', async () => {
      const user = userEvent.setup()
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/super-admin/dashboard'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-nav-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })

      await screen.findByRole('navigation', { name: /main navigation/i })

      expect(screen.getByRole('button', { name: /customer governance/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /runtime control/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /runtime observability/i })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /super admin account menu/i }))
      expect(screen.getByRole('link', { name: /^help$/i })).toHaveAttribute('href', '/help')
      expect(screen.getByRole('button', { name: /^sign out$/i })).toBeInTheDocument()
    })

    it('should not render context controls in the global header', async () => {
      const testRouter = createMemoryRouter(router.routes, {
        initialEntries: ['/help'],
      })

      const store = createTestStore({
        auth: {
          user: {
            id: 'sa-1',
            name: 'Super Admin',
            email: 'super@example.com',
            memberships: [{ customerId: null, roles: ['SUPER_ADMIN'] }],
          },
          status: 'authenticated',
        },
      })

      renderWithProviders(<RouterProvider router={testRouter} />, { store })
      await screen.findByRole('navigation', { name: /main navigation/i })

      expect(screen.queryByRole('combobox', { name: /select customer/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('combobox', { name: /switch tenant/i })).not.toBeInTheDocument()
    })
  })

  describe('Lazy Loading', () => {
    it('should render the shared spinner fallback UI', () => {
      render(<LoadingFallback />)

      expect(screen.getAllByRole('status')).toHaveLength(2)
      expect(screen.getAllByText(/loading\.\.\./i)).toHaveLength(2)
    })
  })
})

