import { lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { AppShell } from '../layouts/AppShell'
import { ErrorBoundary } from '@/shared/components/ui/ErrorBoundary'
import { queryClient } from '@/shared/api/queryClient'
import { LoginPage } from '@/shared/auth/LoginPage'
import { RequireSession } from '@/shared/auth/RequireSession'
import { ENABLED_MODULES } from '@/shared/config/modulesConfig'

// ============================================================
// AppRoutes — Application routes (React Router v6)
// Los modulos desactivados en ENABLED_MODULES (Dia 1 INNOV) no se
// montan en el router y redirigen al Dashboard, manteniendo su
// codigo intacto para reactivarlos por configuracion.
// ============================================================

const DashboardPage = lazy(() =>
  import('@/modules/dashboard/DashboardPage').then(m => ({ default: m.DashboardPage }))
)
const ClientsPage = lazy(() =>
  import('@/modules/clients/ClientsPage').then(m => ({ default: m.ClientsPage }))
)
const OpportunitiesPage = lazy(() =>
  import('@/modules/opportunities/OpportunitiesPage').then(m => ({ default: m.OpportunitiesPage }))
)
const QuotesPage = lazy(() =>
  import('@/modules/quotes/QuotesPage').then(m => ({ default: m.QuotesPage }))
)
const ProjectsPage = lazy(() =>
  import('@/modules/projects/ProjectsPage').then(m => ({ default: m.ProjectsPage }))
)
const ContractsPage = lazy(() =>
  import('@/modules/contracts/ContractsPage').then(m => ({ default: m.ContractsPage }))
)
const TasksPage = lazy(() =>
  import('@/modules/tasks/TasksPage').then(m => ({ default: m.TasksPage }))
)
const DocumentsPage = lazy(() =>
  import('@/modules/documents/DocumentsPage').then(m => ({ default: m.DocumentsPage }))
)
const ReportsPage = lazy(() =>
  import('@/modules/reports/ReportsPage').then(m => ({ default: m.ReportsPage }))
)
const InventoryPage = lazy(() =>
  import('@/modules/inventory/InventoryPage').then(m => ({ default: m.InventoryPage }))
)
const LogisticsPage = lazy(() =>
  import('@/modules/logistics/LogisticsPage').then(m => ({ default: m.LogisticsPage }))
)
const TripsPage = lazy(() =>
  import('@/modules/logistics/TripsPage').then(m => ({ default: m.TripsPage }))
)
const VehiclesPage = lazy(() =>
  import('@/modules/logistics/VehiclesPage').then(m => ({ default: m.VehiclesPage }))
)
const DriversPage = lazy(() =>
  import('@/modules/logistics/DriversPage').then(m => ({ default: m.DriversPage }))
)
const CashPage = lazy(() => import('@/modules/cash/CashPage').then(m => ({ default: m.CashPage })))
const SuppliersPage = lazy(() =>
  import('@/modules/suppliers/SuppliersPage').then(m => ({ default: m.SuppliersPage }))
)
const ComprasPage = lazy(() =>
  import('@/modules/compras/ComprasPage').then(m => ({ default: m.ComprasPage }))
)
const OrdersPage = lazy(() =>
  import('@/modules/orders/OrdersPage').then(m => ({ default: m.OrdersPage }))
)
const AnalyticsPage = lazy(() =>
  import('@/modules/analytics/AnalyticsPage').then(m => ({ default: m.AnalyticsPage }))
)
const SettingsPage = lazy(() =>
  import('@/modules/settings/SettingsPage').then(m => ({ default: m.SettingsPage }))
)

export function AppRoutes() {
  return (
    <BrowserRouter>
      <ErrorBoundary
        fallbackTitle="Ocurrio un error inesperado."
        fallbackMessage="Algo fallo al mostrar la aplicacion. Podes reintentar o volver al inicio."
      >
        <QueryClientProvider client={queryClient}>
          <Routes>
            <Route path="login" element={<LoginPage />} />

            <Route
              element={
                <RequireSession>
                  <AppShell />
                </RequireSession>
              }
            >
              {ENABLED_MODULES.dashboard && <Route index element={<DashboardPage />} />}
              {ENABLED_MODULES.clients && <Route path="clientes" element={<ClientsPage />} />}
              {ENABLED_MODULES.opportunities && (
                <Route path="oportunidades" element={<OpportunitiesPage />} />
              )}
              {ENABLED_MODULES.quotes && <Route path="presupuestos" element={<QuotesPage />} />}
              {ENABLED_MODULES.projects && <Route path="proyectos" element={<ProjectsPage />} />}
              {ENABLED_MODULES.contracts && <Route path="contratos" element={<ContractsPage />} />}
              {ENABLED_MODULES.cash && <Route path="caja" element={<CashPage />} />}
              {ENABLED_MODULES.tasks && <Route path="tareas" element={<TasksPage />} />}
              {ENABLED_MODULES.documents && <Route path="documentos" element={<DocumentsPage />} />}
              {ENABLED_MODULES.reports && <Route path="reportes" element={<ReportsPage />} />}
              {ENABLED_MODULES.settings && <Route path="settings" element={<SettingsPage />} />}

              {ENABLED_MODULES.orders && <Route path="pedidos" element={<OrdersPage />} />}
              {ENABLED_MODULES.inventory && (
                <Route path="inventario" element={<InventoryPage />} />
              )}
              {ENABLED_MODULES.suppliers && (
                <Route path="proveedores" element={<SuppliersPage />} />
              )}
              {ENABLED_MODULES.compras && <Route path="compras" element={<ComprasPage />} />}
              {ENABLED_MODULES.logistics && (
                <>
                  <Route path="logistica" element={<LogisticsPage />} />
                  <Route path="logistica/viajes" element={<TripsPage />} />
                  <Route path="logistica/vehiculos" element={<VehiclesPage />} />
                  <Route path="logistica/choferes" element={<DriversPage />} />
                </>
              )}
              {ENABLED_MODULES.analytics && (
                <Route path="analitica" element={<AnalyticsPage />} />
              )}

              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </QueryClientProvider>
      </ErrorBoundary>
    </BrowserRouter>
  )
}
