import type { FC } from 'react'
import { NavLink, type NavLinkRenderProps } from 'react-router-dom'
import {
  BarChart3,
  CheckSquare,
  FileSignature,
  FileText,
  FolderArchive,
  FolderGit2,
  IdCard,
  Route as RouteIcon,
  Settings,
  Target,
  Truck as TruckIcon,
} from 'lucide-react'
import { ENABLED_MODULES } from '@/shared/config/modulesConfig'
import './Sidebar.css'

// ============================================================
// Sidebar — Main navigation panel (INNOV Company)
// ============================================================

interface NavItem {
  id: string
  label: string
  path: string
  icon: FC<{ className?: string }>
  enabled: boolean
}

const IconDashboard: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect x="3" y="3" width="8" height="8" rx="2" fill="currentColor" opacity="0.8" />
    <rect x="13" y="3" width="8" height="8" rx="2" fill="currentColor" opacity="0.5" />
    <rect x="3" y="13" width="8" height="8" rx="2" fill="currentColor" opacity="0.5" />
    <rect x="13" y="13" width="8" height="8" rx="2" fill="currentColor" opacity="0.8" />
  </svg>
)

const IconOrders: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <rect x="9" y="3" width="6" height="4" rx="1" stroke="currentColor" strokeWidth="1.75" />
    <path d="M9 12h6M9 16h4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
)

const IconInventory: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-14L4 7m8 4v10M4 7v10l8 4"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const IconClients: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <circle cx="9" cy="7" r="4" stroke="currentColor" strokeWidth="1.75" />
    <path
      d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
)

const IconSuppliers: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M9 22V12h6v10"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const IconPurchases: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <circle cx="9" cy="21" r="1" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="18" cy="21" r="1" stroke="currentColor" strokeWidth="1.75" />
    <path
      d="M2.5 3h2l2.6 12.3a2 2 0 002 1.7h7.8a2 2 0 002-1.7L21 7H6"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const IconLogistics: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M1 3h15v13H1zM16 8h4l3 3v5h-7V8z"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="5.5" cy="18.5" r="2.5" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="18.5" cy="18.5" r="2.5" stroke="currentColor" strokeWidth="1.75" />
  </svg>
)

const IconCash: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect x="2" y="6" width="20" height="12" rx="2" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.75" />
    <path d="M6 12h.01M18 12h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)

const IconAnalytics: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M18 20V10M12 20V4M6 20v-6"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const IconProjects: FC<{ className?: string }> = ({ className }) => (
  <FolderGit2 className={className} aria-hidden="true" />
)
const IconOpportunities: FC<{ className?: string }> = ({ className }) => (
  <Target className={className} aria-hidden="true" />
)
const IconQuotes: FC<{ className?: string }> = ({ className }) => (
  <FileText className={className} aria-hidden="true" />
)
const IconTasks: FC<{ className?: string }> = ({ className }) => (
  <CheckSquare className={className} aria-hidden="true" />
)
const IconDocuments: FC<{ className?: string }> = ({ className }) => (
  <FolderArchive className={className} aria-hidden="true" />
)
const IconReports: FC<{ className?: string }> = ({ className }) => (
  <BarChart3 className={className} aria-hidden="true" />
)
const IconContracts: FC<{ className?: string }> = ({ className }) => (
  <FileSignature className={className} aria-hidden="true" />
)
const IconSettings: FC<{ className?: string }> = ({ className }) => (
  <Settings className={className} aria-hidden="true" />
)
const IconTrips: FC<{ className?: string }> = ({ className }) => (
  <RouteIcon className={className} aria-hidden="true" />
)
const IconVehicles: FC<{ className?: string }> = ({ className }) => (
  <TruckIcon className={className} aria-hidden="true" />
)
const IconDrivers: FC<{ className?: string }> = ({ className }) => (
  <IdCard className={className} aria-hidden="true" />
)

const IconCollapse: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M11 19l-7-7 7-7M18 19l-7-7 7-7"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const ALL_NAV_ITEMS: NavItem[] = [
  {
    id: 'nav-dashboard',
    label: 'Dashboard',
    path: '/',
    icon: IconDashboard,
    enabled: ENABLED_MODULES.dashboard,
  },
  {
    id: 'nav-clients',
    label: 'Clientes',
    path: '/clientes',
    icon: IconClients,
    enabled: ENABLED_MODULES.clients,
  },
  {
    id: 'nav-opportunities',
    label: 'Oportunidades',
    path: '/oportunidades',
    icon: IconOpportunities,
    enabled: ENABLED_MODULES.opportunities,
  },
  {
    id: 'nav-quotes',
    label: 'Presupuestos',
    path: '/presupuestos',
    icon: IconQuotes,
    enabled: ENABLED_MODULES.quotes,
  },
  {
    id: 'nav-contracts',
    label: 'Contratos',
    path: '/contratos',
    icon: IconContracts,
    enabled: ENABLED_MODULES.contracts,
  },
  {
    id: 'nav-projects',
    label: 'Proyectos',
    path: '/proyectos',
    icon: IconProjects,
    enabled: ENABLED_MODULES.projects,
  },
  {
    id: 'nav-orders',
    label: 'Pedidos',
    path: '/pedidos',
    icon: IconOrders,
    enabled: ENABLED_MODULES.orders,
  },
  {
    id: 'nav-inventory',
    label: 'Inventario',
    path: '/inventario',
    icon: IconInventory,
    enabled: ENABLED_MODULES.inventory,
  },
  {
    id: 'nav-suppliers',
    label: 'Proveedores',
    path: '/proveedores',
    icon: IconSuppliers,
    enabled: ENABLED_MODULES.suppliers,
  },
  {
    id: 'nav-purchases',
    label: 'Compras',
    path: '/compras',
    icon: IconPurchases,
    enabled: ENABLED_MODULES.compras,
  },
  {
    id: 'nav-logistics',
    label: 'Entregas',
    path: '/logistica',
    icon: IconLogistics,
    enabled: ENABLED_MODULES.logistics,
  },
  {
    id: 'nav-trips',
    label: 'Viajes',
    path: '/logistica/viajes',
    icon: IconTrips,
    enabled: ENABLED_MODULES.logistics,
  },
  {
    id: 'nav-vehicles',
    label: 'Vehiculos',
    path: '/logistica/vehiculos',
    icon: IconVehicles,
    enabled: ENABLED_MODULES.logistics,
  },
  {
    id: 'nav-drivers',
    label: 'Choferes',
    path: '/logistica/choferes',
    icon: IconDrivers,
    enabled: ENABLED_MODULES.logistics,
  },
  {
    id: 'nav-cash',
    label: 'Finanzas y Caja',
    path: '/caja',
    icon: IconCash,
    enabled: ENABLED_MODULES.cash,
  },
  {
    id: 'nav-tasks',
    label: 'Tareas',
    path: '/tareas',
    icon: IconTasks,
    enabled: ENABLED_MODULES.tasks,
  },
  {
    id: 'nav-documents',
    label: 'Documentos',
    path: '/documentos',
    icon: IconDocuments,
    enabled: ENABLED_MODULES.documents,
  },
  {
    id: 'nav-reports',
    label: 'Reportes',
    path: '/reportes',
    icon: IconReports,
    enabled: ENABLED_MODULES.reports,
  },
  {
    id: 'nav-analytics',
    label: 'Analitica',
    path: '/analitica',
    icon: IconAnalytics,
    enabled: ENABLED_MODULES.analytics,
  },
  {
    id: 'nav-settings',
    label: 'Configuración',
    path: '/settings',
    icon: IconSettings,
    enabled: ENABLED_MODULES.settings,
  },
]

const NAV_ITEMS = ALL_NAV_ITEMS.filter(item => item.enabled)

interface SidebarProps {
  isCollapsed: boolean
  onToggleCollapse: () => void
}

export const Sidebar: FC<SidebarProps> = ({ isCollapsed, onToggleCollapse }) => {
  return (
    <aside
      className={`sidebar${isCollapsed ? ' sidebar--collapsed' : ''}`}
      aria-label="Navegacion principal"
    >
      {/* Brand — Estilo INNOV Company */}
      <div className="sidebar__brand">
        {isCollapsed ? (
          <div className="sidebar__brand-logo" aria-label="INNOV Company">
            <svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="innov-mini-grad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#EAB308" />
                  <stop offset="0.5" stopColor="#F97316" />
                  <stop offset="1" stopColor="#EF4444" />
                </linearGradient>
              </defs>
              <rect width="36" height="36" rx="8" fill="#000000" />
              <rect
                x="2"
                y="6"
                width="32"
                height="24"
                rx="4"
                stroke="url(#innov-mini-grad)"
                strokeWidth="1.5"
              />
              <text
                x="18"
                y="22"
                textAnchor="middle"
                fill="#FFFFFF"
                fontFamily="Inter, sans-serif"
                fontSize="12"
                fontWeight="800"
                letterSpacing="1"
              >
                IN
              </text>
            </svg>
          </div>
        ) : (
          <div className="sidebar__brand-card" aria-label="INNOV Company">
            <div className="sidebar__brand-row">
              <span className="sidebar__brand-name">INNOV</span>
              <span className="sidebar__brand-line" aria-hidden="true" />
            </div>
            <div className="sidebar__brand-row">
              <span className="sidebar__brand-line" aria-hidden="true" />
              <span className="sidebar__brand-sub">COMPANY</span>
            </div>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="sidebar__nav" aria-label="Menu principal">
        <ul className="sidebar__nav-list" role="list">
          {NAV_ITEMS.map(item => (
            <li key={item.id} className="sidebar__nav-item">
              <NavLink
                id={item.id}
                to={item.path}
                end={item.path === '/' || item.path === '/logistica'}
                className={({ isActive }: NavLinkRenderProps) =>
                  `sidebar__nav-link${isActive ? ' sidebar__nav-link--active' : ''}`
                }
                title={isCollapsed ? item.label : undefined}
                aria-label={item.label}
              >
                <item.icon className="sidebar__nav-icon" />
                {!isCollapsed && <span className="sidebar__nav-label">{item.label}</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {/* Collapse toggle */}
      <div className="sidebar__footer">
        <button
          id="sidebar-collapse-toggle"
          className="sidebar__collapse-btn"
          onClick={onToggleCollapse}
          aria-label={isCollapsed ? 'Expandir sidebar' : 'Contraer sidebar'}
          title={isCollapsed ? 'Expandir' : 'Contraer'}
        >
          <IconCollapse
            className={`sidebar__collapse-icon${isCollapsed ? ' sidebar__collapse-icon--rotated' : ''}`}
          />
          {!isCollapsed && <span>Contraer</span>}
        </button>
      </div>
    </aside>
  )
}
