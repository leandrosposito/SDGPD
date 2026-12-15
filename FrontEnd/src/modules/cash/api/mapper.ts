import type { CashTransaction } from '@/shared/types/cash.types'
import type { CashTransactionDTO, CreateCashTransactionDTO } from './dto'

export type CashTransactionFormInput = Omit<
  CashTransaction,
  'id' | 'status' | 'voidReason' | 'voidedAt'
>

export function cashTransactionFromDTO(dto: CashTransactionDTO): CashTransaction {
  return {
    id: dto.id,
    date: dto.fecha,
    time: dto.hora,
    type: dto.tipo,
    category: dto.categoria,
    currency: dto.moneda ?? 'ARS',
    entity: dto.entidad,
    linkedVoucher: dto.comprobante,
    description: dto.descripcion,
    amount: dto.monto,
    status: dto.estado ?? 'active',
    voidReason: dto.motivo_anulacion,
    voidedAt: dto.anulado_en,
    clientId: dto.cliente_id,
    projectId: dto.proyecto_id,
    contractId: dto.contrato_id,
    accountId: dto.cuenta_id,
    quoteId: dto.presupuesto_id,
    receivableId: dto.cuenta_cobrar_id,
    transferGroupId: dto.grupo_transferencia,
    conversionId: dto.conversion_id,
    createdBy: dto.creado_por,
  }
}

export function cashTransactionToDTO(tx: CashTransaction): CashTransactionDTO {
  return {
    id: tx.id,
    fecha: tx.date,
    hora: tx.time,
    tipo: tx.type,
    categoria: tx.category,
    moneda: tx.currency ?? 'ARS',
    entidad: tx.entity,
    comprobante: tx.linkedVoucher,
    descripcion: tx.description,
    monto: tx.amount,
    estado: tx.status ?? 'active',
    motivo_anulacion: tx.voidReason,
    anulado_en: tx.voidedAt,
    cliente_id: tx.clientId,
    proyecto_id: tx.projectId,
    contrato_id: tx.contractId,
    cuenta_id: tx.accountId,
    presupuesto_id: tx.quoteId,
    cuenta_cobrar_id: tx.receivableId,
    grupo_transferencia: tx.transferGroupId,
    conversion_id: tx.conversionId,
    creado_por: tx.createdBy,
  }
}

export function cashTransactionFormInputToDTO(
  input: CashTransactionFormInput
): CreateCashTransactionDTO {
  return {
    fecha: input.date,
    hora: input.time,
    tipo: input.type,
    categoria: input.category,
    moneda: input.currency ?? 'ARS',
    entidad: input.entity,
    comprobante: input.linkedVoucher,
    descripcion: input.description,
    monto: input.amount,
    cliente_id: input.clientId,
    proyecto_id: input.projectId,
    contrato_id: input.contractId,
    cuenta_id: input.accountId,
    presupuesto_id: input.quoteId,
    cuenta_cobrar_id: input.receivableId,
    grupo_transferencia: input.transferGroupId,
    conversion_id: input.conversionId,
    creado_por: input.createdBy,
  }
}
