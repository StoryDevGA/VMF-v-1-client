/**
 * Router Configuration
 *
 * Centralized routing configuration with lazy-loaded pages.
 * All routes use React.lazy() for code splitting and better performance.
 *
 * Route groups:
 *  - Public  — landing, help, login pages
 *  - App     — customer-level protected routes  (/app/*)
 *  - Admin   — super-admin protected routes     (/super-admin/*)
 */

import { lazy } from 'react'
import { Navigate, createBrowserRouter } from 'react-router-dom'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { CustomerTierRoute } from '../components/CustomerTierRoute'
import { isSuperAdminRuntimeControlEnabled } from '../constants/superAdminNavigation.js'
import { CustomerAppGuard, LegacyArchivedDraftRedirect, RootLayout } from './RouterLayouts.jsx'
import './router.css'

/* ------------------------------------------------------------------ */
/*  Lazy-loaded page components                                       */
/* ------------------------------------------------------------------ */

const Help = lazy(() => import('../pages/Help'))
const Dashboard = lazy(() => import('../pages/Dashboard'))
const CustomerJourneyPlaceholder = lazy(
  () => import('../pages/CustomerJourney/CustomerJourneyPlaceholder'),
)
const IntelligenceHub = lazy(() => import('../pages/IntelligenceHub/IntelligenceHub'))
const WorkspaceStructure = lazy(() => import('../pages/WorkspaceStructure/WorkspaceStructure'))
const CustomerAttention = lazy(
  () => import('../pages/CustomerAttention'),
)
const CustomerActivity = lazy(
  () => import('../pages/CustomerActivity'),
)
const Login = lazy(() => import('../pages/Login/Login'))
const SuperAdminLogin = lazy(
  () => import('../pages/SuperAdminLogin/SuperAdminLogin'),
)
const SuperAdminDashboard = lazy(() => import('../pages/SuperAdminDashboard'))
const SuperAdminRuntimeControl = lazy(
  () => import('../pages/SuperAdminRuntimeControl'),
)
const SuperAdminFrameworkRegistry = lazy(
  () => import('../pages/SuperAdminFrameworkRegistry'),
)
const SuperAdminFrameworkPackages = lazy(
  () => import('../pages/SuperAdminFrameworkPackages'),
)
const SuperAdminFrameworkPackageEditor = lazy(
  () => import('../pages/SuperAdminFrameworkPackageEditor'),
)
const SuperAdminUiContracts = lazy(
  () => import('../pages/SuperAdminUiContracts'),
)
const SuperAdminOutcomeKnowledgePacks = lazy(
  () => import('../pages/SuperAdminOutcomeKnowledgePacks'),
)
const SuperAdminOutcomeStudioReadiness = lazy(
  () => import('../pages/SuperAdminOutcomeStudioReadiness'),
)
const SuperAdminUiContractEditor = lazy(
  () => import('../pages/SuperAdminUiContracts').then((module) => ({ default: module.SuperAdminUiContractEditor })),
)
const SuperAdminAgents = lazy(
  () => import('../pages/SuperAdminAgents'),
)
const SuperAdminAgentEditor = lazy(
  () => import('../pages/SuperAdminAgentEditor'),
)
const SuperAdminSkills = lazy(
  () => import('../pages/SuperAdminSkills'),
)
const SuperAdminSkillEditor = lazy(
  () => import('../pages/SuperAdminSkillEditor'),
)
const SuperAdminValidationRegistry = lazy(
  () => import('../pages/SuperAdminValidationRegistry'),
)
const SuperAdminValidationRegistryEditor = lazy(
  () => import('../pages/SuperAdminValidationRegistryEditor'),
)
const SuperAdminWorkflowPolicies = lazy(
  () => import('../pages/SuperAdminWorkflowPolicies'),
)
const SuperAdminWorkflowPolicyEditor = lazy(
  () => import('../pages/SuperAdminWorkflowPolicyEditor'),
)
const SuperAdminRuntimePathRegistry = lazy(
  () => import('../pages/SuperAdminRuntimePathRegistry'),
)
const SuperAdminRuntimePathRegistryEditor = lazy(
  () => import('../pages/SuperAdminRuntimePathRegistryEditor'),
)
const SuperAdminSkillRoleRegistry = lazy(
  () => import('../pages/SuperAdminSkillRoleRegistry'),
)
const SuperAdminSkillRoleEditor = lazy(
  () => import('../pages/SuperAdminSkillRoleEditor'),
)
const SuperAdminLicenseLevels = lazy(
  () => import('../pages/SuperAdminLicenseLevels'),
)
const SuperAdminRoles = lazy(
  () => import('../pages/SuperAdminRoles'),
)
const SuperAdminCustomers = lazy(
  () => import('../pages/SuperAdminCustomers'),
)
const SuperAdminSystemVersioning = lazy(
  () => import('../pages/SuperAdminSystemVersioning'),
)
const SuperAdminAuditLogs = lazy(
  () => import('../pages/SuperAdminAuditLogs'),
)
const SuperAdminDeniedAccessLogs = lazy(
  () => import('../pages/SuperAdminDeniedAccessLogs'),
)
const EditUsers = lazy(() => import('../pages/EditUsers/EditUsers'))
const MaintainTenants = lazy(
  () => import('../pages/MaintainTenants/MaintainTenants'),
)
const MaintainVmfs = lazy(
  () => import('../pages/MaintainVmfs'),
)
const RuntimeWorkspace = lazy(
  () => import('../pages/RuntimeWorkspace'),
)
const AssuranceDetails = lazy(
  () => import('../pages/AssuranceDetails'),
)
const OutcomeStudioWorkspace = lazy(
  () => import('../pages/OutcomeStudioWorkspace'),
)
const TenantLinkedUsersWorkspace = lazy(
  () => import('../pages/MaintainTenants/TenantLinkedUsersWorkspace'),
)
const SystemMonitoring = lazy(
  () => import('../pages/SystemMonitoring/SystemMonitoring'),
)
const InvitationAuth = lazy(() => import('../pages/InvitationAuth'))
const NotFound = lazy(() => import('../pages/NotFound'))

/* ------------------------------------------------------------------ */
/*  Router definition                                                 */
/* ------------------------------------------------------------------ */

/**
 * Router Configuration
 * Uses createBrowserRouter for better type safety and future features
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      /* ---------- Public routes ---------- */
      {
        index: true,
        element: <Login />,
      },
      {
        path: 'help',
        element: <Help />,
      },
      {
        path: 'about',
        element: <Help />,
      },

      /* ---------- Auth routes (public) ---------- */
      {
        path: 'app/login',
        element: <Login />,
      },
      {
        path: 'super-admin/login',
        element: <SuperAdminLogin />,
      },

      /* ---------- Fake auth (dev/testing) ---------- */
      {
        path: 'invitation-auth',
        element: <InvitationAuth />,
      },

      /* ---------- Protected: customer app ---------- */
      {
        path: 'app',
        element: <ProtectedRoute redirectTo="/app/login" />,
        children: [
          {
            element: <CustomerAppGuard superAdminElement={<SuperAdminDashboard />} />,
            children: [
              {
                path: 'dashboard',
                element: <Dashboard />,
              },
              {
                path: 'attention',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <ProtectedRoute
                      redirectTo="/app/login"
                      requiredSelectedScopePermission="VMF_VIEW"
                      unauthorizedRedirect="/app/dashboard"
                    >
                      <CustomerAttention />
                    </ProtectedRoute>
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'activity',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <ProtectedRoute
                      redirectTo="/app/login"
                      requiredSelectedScopePermission="VMF_VIEW"
                      unauthorizedRedirect="/app/dashboard"
                    >
                      <CustomerActivity />
                    </ProtectedRoute>
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'website-analysis',
                element: (
                  <CustomerTierRoute requiredTier="SIGNAL" requiredEntitlement="WEBSITE">
                    <CustomerJourneyPlaceholder section="Website Analysis" />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'document-improvement',
                element: (
                  <CustomerTierRoute requiredTier="SIGNAL" requiredEntitlement="DOCUMENTS">
                    <CustomerJourneyPlaceholder section="Document Improvement" />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'credits',
                element: <CustomerJourneyPlaceholder section="Credits" />,
              },
              {
                path: 'account',
                element: <CustomerJourneyPlaceholder section="Account" />,
              },
              {
                path: 'workspaces',
                element: <CustomerTierRoute requiredTier="CORE" />,
                children: [
                  {
                    element: (
                      <ProtectedRoute
                        redirectTo="/app/login"
                        requiredSelectedScopePermission="VMF_VIEW"
                        unauthorizedRedirect="/app/dashboard"
                      />
                    ),
                    children: [
                      {
                        path: 'vmf',
                        element: <MaintainVmfs />,
                      },
                    ],
                  },
                ],
              },
              {
                path: 'runtime/:runtimeInstanceId',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <RuntimeWorkspace />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'runtime/:runtimeInstanceId/workbench',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <RuntimeWorkspace />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'runtime/:runtimeInstanceId/assurance',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <ProtectedRoute
                      redirectTo="/app/login"
                      requiredSelectedScopePermission="VMF_VIEW"
                      unauthorizedRedirect="/app/dashboard"
                    >
                      <AssuranceDetails />
                    </ProtectedRoute>
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'runtime/:runtimeInstanceId/outcome-studio',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <OutcomeStudioWorkspace />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'runtime/:runtimeInstanceId/outcome-studio/am02-preview',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <LegacyArchivedDraftRedirect draft="archived-excerpts" />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'runtime/:runtimeInstanceId/website-analysis',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <LegacyArchivedDraftRedirect draft="website-analysis" />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'runtime/:runtimeInstanceId/outcome-studio/am02-handoff',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <LegacyArchivedDraftRedirect draft="website-analysis" />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'intelligence',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <ProtectedRoute
                      redirectTo="/app/login"
                      requiredSelectedScopePermission="VMF_VIEW"
                      unauthorizedRedirect="/app/dashboard"
                    >
                      <IntelligenceHub />
                    </ProtectedRoute>
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'intelligence/quality',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <ProtectedRoute
                      redirectTo="/app/login"
                      requiredSelectedScopePermission="VMF_VIEW"
                      unauthorizedRedirect="/app/dashboard"
                    >
                      <IntelligenceHub quality />
                    </ProtectedRoute>
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'workspace-structure',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <ProtectedRoute requiredSelectedScopePermission="VMF_VIEW" unauthorizedRedirect="/app/dashboard">
                      <WorkspaceStructure />
                    </ProtectedRoute>
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'outcome-studio',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <CustomerJourneyPlaceholder section="Outcome Studio" />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'assets',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <CustomerJourneyPlaceholder section="Assets" />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'review-evidence',
                element: (
                  <CustomerTierRoute requiredTier="CORE">
                    <CustomerJourneyPlaceholder section="Review & evidence" />
                  </CustomerTierRoute>
                ),
              },
              {
                path: 'administration',
                children: [
                  {
                    element: (
                      <ProtectedRoute
                        redirectTo="/app/login"
                        requiredSelectedCustomerRole="CUSTOMER_ADMIN"
                        unauthorizedRedirect="/app/dashboard"
                      />
                    ),
                    children: [
                      {
                        path: 'edit-users',
                        element: <EditUsers />,
                      },
                    ],
                  },
                  {
                    path: 'manage-vmfs',
                    element: <Navigate to="/app/workspaces/vmf" replace />,
                  },
                  {
                    path: 'maintain-tenants',
                    element: <MaintainTenants />,
                  },
                  {
                    path: 'maintain-tenants/:tenantId/linked-users',
                    element: <TenantLinkedUsersWorkspace />,
                  },
                  {
                    path: 'system-monitoring',
                    element: <SystemMonitoring />,
                  },
                ],
              },
            ],
          },
        ],
      },

      /* ---------- Protected: super-admin console ---------- */
      {
        path: 'super-admin',
        element: (
          <ProtectedRoute
            redirectTo="/super-admin/login"
            requiredRole="SUPER_ADMIN"
          />
        ),
        children: [
          {
            index: true,
            element: <SuperAdminDashboard />,
          },
          {
            path: 'dashboard',
            element: <SuperAdminDashboard />,
          },
          ...(isSuperAdminRuntimeControlEnabled()
            ? [
                {
                  path: 'runtime-control',
                  element: <SuperAdminRuntimeControl />,
                },
                {
                  path: 'runtime-control/framework-registry',
                  element: <SuperAdminFrameworkRegistry />,
                },
                {
                  path: 'runtime-control/runtime-paths',
                  element: <SuperAdminRuntimePathRegistry />,
                },
                {
                  path: 'runtime-control/runtime-paths/new',
                  element: <SuperAdminRuntimePathRegistryEditor />,
                },
                {
                  path: 'runtime-control/runtime-paths/:pathId/edit',
                  element: <SuperAdminRuntimePathRegistryEditor />,
                },
                {
                  path: 'runtime-control/skill-roles',
                  element: <SuperAdminSkillRoleRegistry />,
                },
                {
                  path: 'runtime-control/skill-roles/new',
                  element: <SuperAdminSkillRoleEditor />,
                },
                {
                  path: 'runtime-control/skill-roles/:roleId',
                  element: <SuperAdminSkillRoleEditor />,
                },
                {
                  path: 'runtime-control/skills',
                  element: <SuperAdminSkills />,
                },
                {
                  path: 'runtime-control/skills/new',
                  element: <SuperAdminSkillEditor />,
                },
                {
                  path: 'runtime-control/skills/:skillId',
                  element: <SuperAdminSkillEditor />,
                },
                {
                  path: 'runtime-control/validation-registry',
                  element: <SuperAdminValidationRegistry />,
                },
                {
                  path: 'runtime-control/validation-registry/new',
                  element: <SuperAdminValidationRegistryEditor />,
                },
                {
                  path: 'runtime-control/validation-registry/:validationId',
                  element: <SuperAdminValidationRegistryEditor />,
                },
                {
                  path: 'runtime-control/agents',
                  element: <SuperAdminAgents />,
                },
                {
                  path: 'runtime-control/agents/new',
                  element: <SuperAdminAgentEditor />,
                },
                {
                  path: 'runtime-control/agents/:agentId',
                  element: <SuperAdminAgentEditor />,
                },
                {
                  path: 'runtime-control/workflow-policies',
                  element: <SuperAdminWorkflowPolicies />,
                },
                {
                  path: 'runtime-control/workflow-policies/new',
                  element: <SuperAdminWorkflowPolicyEditor />,
                },
                {
                  path: 'runtime-control/workflow-policies/:policyId/edit',
                  element: <SuperAdminWorkflowPolicyEditor />,
                },
                {
                  path: 'runtime-control/framework-packages',
                  element: <SuperAdminFrameworkPackages />,
                },
                {
                  path: 'runtime-control/framework-packages/new',
                  element: <SuperAdminFrameworkPackageEditor />,
                },
                {
                  path: 'runtime-control/framework-packages/:packageId/edit',
                  element: <SuperAdminFrameworkPackageEditor />,
                },
                {
                  path: 'runtime-control/ui-contracts',
                  element: <SuperAdminUiContracts />,
                },
                {
                  path: 'runtime-control/ui-contracts/new',
                  element: <SuperAdminUiContractEditor />,
                },
                {
                  path: 'runtime-control/ui-contracts/:uiContractId',
                  element: <SuperAdminUiContractEditor />,
                },
                {
                  path: 'runtime-control/knowledge-packs',
                  element: <SuperAdminOutcomeKnowledgePacks />,
                },
                {
                  path: 'runtime-control/outcome-studio-readiness',
                  element: <SuperAdminOutcomeStudioReadiness />,
                },
              ]
            : []),
          {
            path: 'invitations',
            element: <Navigate to="/super-admin/customers?view=invitations" replace />,
          },
          {
            path: 'license-levels',
            element: <SuperAdminLicenseLevels />,
          },
          {
            path: 'roles',
            element: <SuperAdminRoles />,
          },
          {
            path: 'customers',
            element: <SuperAdminCustomers />,
          },
          {
            path: 'system-versioning',
            element: <SuperAdminSystemVersioning />,
          },
          {
            path: 'audit-logs',
            element: <SuperAdminAuditLogs />,
          },
          {
            path: 'denied-access-logs',
            element: <SuperAdminDeniedAccessLogs />,
          },
          {
            path: 'system-monitoring',
            element: <SystemMonitoring />,
          },
        ],
      },

      /* ---------- Catch-all: 404 page ---------- */
      {
        path: '*',
        element: <NotFound />,
      },
    ],
  },
])

