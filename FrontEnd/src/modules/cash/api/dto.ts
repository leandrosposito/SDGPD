import type {
  CashCurrency,
  CashTransactionStatus,
  TransactionCategory,
  TransactionType,
} from '@/shared/types/cash.types'

export interface CashTransactionDTO {
  id: string
  fecha?: string
  hora: string
  tipo: TransactionType
  categoria: TransactionCategory
  moneda?: CashCurrency
  entidad?: string
  comprobante?: string
  descripcion: string
  monto: number
  estado?: CashTransactionStatus
  motivo_anulacion?: string
  anulado_en?: string
  cliente_id?: string
  proyecto_id?: string
  contrato_id?: string
  cuenta_id?: string
  presupuesto_id?: string
  cuenta_cobrar_id?: string
  grupo_transferencia?: string
  conversion_id?: string
  creado_por?: string
}

export interface CashTopCategoryDTO {
  categoria: string
  monto: number
  porcentaje: number
}

export interface CashAggregatesDTO {
  saldo_inicial: number
  total_ingresos: number
  total_egresos: number
  saldo_actual: number
  por_moneda: {
    ARS: {
      saldo_inicial: number
      total_ingresos: number
      total_egresos: number
      saldo_actual: number
    }
    USD: {
      saldo_inicial: number
      total_ingresos: number
      total_egresos: number
      saldo_actual: number
    }
  }
  analisis_gastos: {
    tendencia_etiqueta: string
    tendencia_porcentaje: number
    tendencia_es_negativa: boolean
    top_categorias: CashTopCategoryDTO[]
  }
}

export interface CashPageDTO {
  data: CashTransactionDTO[]
  meta: {
    total: number
    page: number
    page_size: number
    aggregates: CashAggregatesDTO
  }
}

export interface CreateCashTransactionDTO {
  fecha?: string
  hora: string
  tipo: TransactionType
  categoria: TransactionCategory
  moneda?: CashCurrency
  entidad?: string
  comprobante?: string
  descripcion: string
  monto: number
  cliente_id?: string
  proyecto_id?: string
  contrato_id?: string
  cuenta_id?: string
  presupuesto_id?: string
  cuenta_cobrar_id?: string
  grupo_transferencia?: string
  conversion_id?: string
  creado_por?: string
}
