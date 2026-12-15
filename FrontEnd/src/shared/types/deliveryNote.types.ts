import type { OrderId, OrderLineId, DeliveryId, DeliveryNoteId } from './ids.types'

// ============================================================
// deliveryNote.types — Remitos (ADR-001, Tanda 8 de la corrida
// completa). Documentos de entrega propios, append-only: un remito
// nunca se edita despues de creado, una correccion es un remito nuevo
// (deliveries.service.ts#registrarEntrega solo crea, nunca actualiza).
//
// Cada linea del remito referencia una OrderLineId tipada (no un
// indice ni un nombre de producto) y descompone lo "ofrecido" en esa
// linea puntual en entregado + rechazado:
//   cantidadOfrecida = cantidadEntregada + cantidadRechazada
// "Rechazo total" de una linea es cantidadEntregada === 0 con
// cantidadRechazada > 0; "rechazo total" del remito (ADR-002) es el
// caso donde TODAS sus lineas estan en rechazo total — se deriva con
// `isRechazoTotal`, nunca es un campo separado.
// ============================================================

export interface DeliveryNoteLine {
  // Solo con 'deliveries' por http (BE-6): id de la linea del remito (lo pide confirm-return), sus
  // datos de display y lo que falta confirmar en el deposito.
  id?: string
  sku?: string
  name?: string
  pendingReturnQuantity?: number
  orderLineId: OrderLineId
  cantidadOfrecida: number
  cantidadEntregada: number
  cantidadRechazada: number
  // Tanda 9 (ADR-010 seccion 5): motivoCodigo referencia
  // MotivoCatalogItem.codigo (motivo.types.ts) — 'OTRO' incluido, es un
  // codigo mas del catalogo. motivoRechazo pasa a ser el TEXTO
  // resuelto (la descripcion del catalogo en el momento de elegirlo, o
  // el texto libre cuando el codigo es 'OTRO') — se seguia llamando
  // igual para no romper el render ya existente de DeliveryHistoryModal.
  motivoCodigo?: string
  motivoRechazo?: string
  // Tanda 10B (ADR-010 seccion 6, corregido en la revision 2026-09-09
  // del ADR): cantidad propia, no solo un metadato de la linea — lo
  // rechazado que todavia esta fisicamente en el camion, entre el
  // momento del rechazo y la recepcion en deposito. La escribe
  // registrarEntrega (deliveries.service.ts) cuando el motivo elegido
  // tiene disparaLogisticaInversa=true; el circuito que la resuelve a 0
  // (confirmarRecepcionDevolucion, movimiento real de stock) queda
  // fuera de alcance de esta tanda (ADR-010 seccion 6, "impacto en
  // stock... fuera de alcance de implementar en esta ADR") — el campo
  // existe para que esa tanda futura tenga algo que leer/resolver, no
  // se descarta la cantidad mientras tanto.
  cantidadEnTransitoDeRetorno?: number
}

export interface DeliveryNote {
  // Solo con 'deliveries' por http: numero del remito (REM-...) y si fue un rechazo total.
  noteNumber?: string
  isTotalRejection?: boolean
  id: DeliveryNoteId // Tanda 9, AUDIT_15#13: antes string plano.
  orderId: OrderId
  deliveryId: DeliveryId
  fecha: string // ISO datetime de creacion del remito
  lines: DeliveryNoteLine[]
  // IDs de evidencia (ADR-005) — vacio si ninguna linea tuvo rechazo,
  // nunca el archivo en si (ver uploads.service.ts).
  evidenciaIds: string[]
  creadoEn: string // ISO datetime
  creadoPor: string // SessionUser.fullName de quien registro la entrega
}

export function isRechazoTotal(lines: DeliveryNoteLine[]): boolean {
  if (lines.length === 0) return false
  return lines.every(
    line => line.cantidadOfrecida > 0 && line.cantidadRechazada === line.cantidadOfrecida
  )
}
