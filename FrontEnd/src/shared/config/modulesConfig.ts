// ============================================================
// modulesConfig — Configuracion central de modulos habilitados.
// INNOV Company opera con los 11 modulos empresariales + Ctrl+K;
// los modulos heredados de distribuidora se conservan desactivados.
// ============================================================

export interface EnabledModulesConfig {
  dashboard: boolean
  clients: boolean
  opportunities: boolean
  quotes: boolean
  contracts: boolean
  projects: boolean
  cash: boolean
  tasks: boolean
  documents: boolean
  reports: boolean
  settings: boolean
  // Modulos heredados de distribuidora (desactivados para INNOV)
  orders: boolean
  inventory: boolean
  suppliers: boolean
  compras: boolean
  logistics: boolean
  analytics: boolean
}

export const ENABLED_MODULES: EnabledModulesConfig = {
  dashboard: true,
  clients: true,
  opportunities: true,
  quotes: true,
  contracts: true,
  projects: true,
  cash: true,
  tasks: true,
  documents: true,
  reports: true,
  settings: true,
  orders: false,
  inventory: false,
  suppliers: false,
  compras: false,
  logistics: false,
  analytics: false,
}
