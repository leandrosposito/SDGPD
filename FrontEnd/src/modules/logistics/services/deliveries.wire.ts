import type {
  AllowedTransition as AllowedTransitionWire,
  ConfirmReturnRequest,
  CreateDeliveryRequest,
  Delivery as DeliveryWire,
  DeliveryNote as DeliveryNoteWire,
  DeliverySummary as DeliverySummaryWire,
  RegisterDeliveryRequest,
  ReprogramDeliveryRequest,
  ReturnDestination,
} from '@sdgpd/contracts'
import type {
  AllowedTransition,
  Delivery,
  DeliveryHistoryEvent,
  ReprogramacionEvent,
} from '@/shared/types/logistics.types'
import type { DeliveryNote, DeliveryNoteLine } from '@/shared/types/deliveryNote.types'
import {
  asBranchId,
  asDeliveryHistoryEventId,
  asDeliveryId,
  asDeliveryNoteId,
  asOrderId,
  asOrderLineId,
} from '@/shared/types/ids.types'
import type {
  CreateDeliveryInput,
  RegistrarEntregaLineInput,
  ReprogramDeliveryInput,
} from './deliveries.types'

// ============================================================
// deliveries.wire — BE-6 (PLAN_CONEXION_BE-4.md, entregas). Traduce el wire de `@sdgpd/contracts`
// (deliveries.ts) al dominio del frontend y arma los cuerpos de POST /deliveries, /reprogram,
// /register y /delivery-notes/{id}/confirm-return. PURO (sin httpClient ni import.meta.env) para
// ejercitarlo con `node` (scripts/smoke/be-6.smoke.mjs).
//
// - Las transiciones permitidas vienen del SERVIDOR ({ transition, allowed, reasonCode }): aca solo
//   se traduce el `reasonCode` (kebab-case) a texto de display. No se deduce ninguna regla.
// - El contrato no trae el monto a cobrar de una entrega: `collectionAmount` queda en 0 y
//   `fromServer` en true para que la pantalla muestre "—" (PENDIENTES #31).
// - El contrato no trae el viaje de la entrega (llega con BE-7).
// ============================================================

const TRANSITION_REASON_TEXT: Record<string, string> = {
  'delivery-finalized': 'Esta entrega ya está finalizada — no admite más transiciones.',
  'delivery-cancelled': 'Esta entrega está cancelada — no admite más transiciones.',
  'delivery-reprogramming': 'Esta entrega se está reprogramando.',
  'not-dispatched':
    'Todavía no salió a la calle — marcala "En ruta" antes de registrar la entrega.',
  'only-by-reprogram': 'Solo se vuelve a "Creada" reprogramando la entrega.',
  'reprogram-from-trip':
    'Desde la calle no se puede reprogramar a mano: lo resuelve la parada del viaje (llega con los viajes).',
  'use-register-delivery':
    'Desde la calle la entrega se cierra registrándola (con el remito): no se cancela a mano.',
}

// El texto se arma en la UI a partir del codigo (kebab-case, no texto de display: ADR-BE-004). Un
// codigo que el cliente no conoce se muestra generico, sin inventar la regla.
export function describeTransitionReason(reasonCode: string | null): string | undefined {
  if (reasonCode === null) return undefined
  return (
    TRANSITION_REASON_TEXT[reasonCode] ?? 'Esta transición no está permitida en el estado actual.'
  )
}

export function allowedTransitionsFromWire(wire: AllowedTransitionWire[]): AllowedTransition[] {
  return wire.map(t =>
    t.allowed
      ? { transicion: t.transition, permitida: true }
      : {
          transicion: t.transition,
          permitida: false,
          motivo: describeTransitionReason(t.reasonCode),
        }
  )
}

function zoneFromWire(zone: string): Delivery['zone'] {
  return zone === 'Norte' || zone === 'Sur' || zone === 'Centro' ? zone : 'Centro'
}

function baseFromWire(w: DeliverySummaryWire | DeliveryWire) {
  return {
    id: asDeliveryId(w.id),
    orderId: asOrderId(w.orderId),
    orderNumber: w.orderNumber,
    branchId: asBranchId(w.branchId),
    clientName: w.clientName,
    address: w.address,
    date: w.date,
    estimatedTime: w.estimatedWindow,
    status: w.status,
    zone: zoneFromWire(w.zone),
    priority: w.priority,
    // El contrato no trae el cobro de la entrega (PENDIENTES #31): 0 y `fromServer` para mostrar "—".
    collectionAmount: 0,
    fromServer: true,
    version: w.version,
    deliveryNoteId: w.deliveryNoteId ?? undefined,
    allowedTransitions: allowedTransitionsFromWire(w.allowedTransitions),
  }
}

// Una fila del listado: sin lineas ni historial.
export function deliverySummaryFromWire(w: DeliverySummaryWire): Delivery {
  return { ...baseFromWire(w), historial: [], reprogramaciones: [] }
}

export function deliveryFromWire(w: DeliveryWire): Delivery {
  const historial: DeliveryHistoryEvent[] = w.history.map(event => ({
    id: asDeliveryHistoryEventId(event.id),
    desde: event.from,
    hasta: event.to,
    quien: event.userName,
    cuando: event.at,
  }))
  // Los eventos de reprogramacion llevan previousDate y newDate (contrato).
  const reprogramaciones: ReprogramacionEvent[] = w.history
    .filter(event => event.previousDate !== null && event.newDate !== null)
    .map(event => ({
      fechaAnterior: event.previousDate ?? '',
      fechaNueva: event.newDate ?? '',
      motivo: event.motivoText || event.motivoCode || '',
      motivoCodigo: event.motivoCode ?? undefined,
      responsable: event.userName,
      timestamp: event.at,
    }))
  return {
    ...baseFromWire(w),
    historial,
    reprogramaciones,
    lines: w.lines.map(line => ({
      orderLineId: asOrderLineId(line.orderLineId),
      sku: line.sku,
      name: line.name,
      dispatchedQuantity: line.dispatchedQuantity,
    })),
  }
}

export function deliveryNoteFromWire(w: DeliveryNoteWire): DeliveryNote {
  const lines: DeliveryNoteLine[] = w.lines.map(line => ({
    id: line.id,
    orderLineId: asOrderLineId(line.orderLineId),
    sku: line.sku,
    name: line.name,
    cantidadOfrecida: line.offeredQuantity,
    cantidadEntregada: line.deliveredQuantity,
    cantidadRechazada: line.rejectedQuantity,
    motivoCodigo: line.motivoCode ?? undefined,
    motivoRechazo: line.motivoText || line.motivoCode || undefined,
    cantidadEnTransitoDeRetorno: line.inReturnTransitQuantity,
    pendingReturnQuantity: line.pendingReturnQuantity,
  }))
  return {
    id: asDeliveryNoteId(w.id),
    noteNumber: w.noteNumber,
    orderId: asOrderId(w.orderId),
    deliveryId: asDeliveryId(w.deliveryId),
    fecha: w.createdAt,
    lines,
    evidenciaIds: w.evidenceIds,
    creadoEn: w.createdAt,
    creadoPor: w.createdByName,
    isTotalRejection: w.isTotalRejection,
  }
}

// ---- Cuerpos de los comandos -----------------------------------------------------------------

// POST /deliveries: `lines` omitido = todo el pendiente de despachar del pedido. El contrato no tiene
// zona ni monto a cobrar: no viajan.
export function buildCreateDeliveryRequest(
  orderId: string,
  input: CreateDeliveryInput
): CreateDeliveryRequest {
  return {
    orderId,
    branchId: input.branchId,
    date: input.date,
    estimatedWindow: input.estimatedTime.trim(),
    priority: input.priority,
  }
}

export function buildReprogramRequest(
  version: number,
  input: ReprogramDeliveryInput
): ReprogramDeliveryRequest {
  return {
    version,
    newDate: input.fechaNueva,
    motivoCode: input.motivoCodigo,
    motivoText: input.motivoOtroTexto?.trim() ?? '',
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Los ids de evidencia son "opacos" hasta BE-7 (storage): el contrato exige un UUID. Los archivos que
// sube hoy la UI (mock) traen otro formato, asi que se les asigna un UUID propio; los que ya lo son
// se conservan.
export function toOpaqueEvidenceIds(ids: readonly string[]): string[] {
  return ids.map(id => (UUID_RE.test(id) ? id : crypto.randomUUID()))
}

export type RegisterRequestResult =
  | { ok: true; request: RegisterDeliveryRequest }
  // 'incomplete-lines': falta cargar una linea de la entrega; 'quantity-mismatch': entregada +
  // rechazada no es exactamente lo despachado (ADR-BE-008).
  | { ok: false; reason: 'no-lines' | 'incomplete-lines' | 'quantity-mismatch' }

// POST /deliveries/{id}/register: una linea por CADA linea de la entrega, con entregada + rechazada =
// despachada (exacto, ADR-BE-008). Si falta una linea o la suma no cierra, no se manda nada: la
// pantalla le dice al usuario que complete lo que falta.
export function buildRegisterRequest(
  version: number,
  deliveryLines: ReadonlyArray<{ orderLineId: string; dispatchedQuantity: number }>,
  inputs: readonly RegistrarEntregaLineInput[],
  evidenceIds: readonly string[]
): RegisterRequestResult {
  if (deliveryLines.length === 0) return { ok: false, reason: 'no-lines' }
  const lines: RegisterDeliveryRequest['lines'] = []
  for (const line of deliveryLines) {
    const input = inputs.find(i => i.orderLineId === line.orderLineId)
    if (!input) return { ok: false, reason: 'incomplete-lines' }
    if (input.cantidadEntregada + input.cantidadRechazada !== line.dispatchedQuantity) {
      return { ok: false, reason: 'quantity-mismatch' }
    }
    lines.push({
      orderLineId: line.orderLineId,
      deliveredQuantity: input.cantidadEntregada,
      rejectedQuantity: input.cantidadRechazada,
      ...(input.cantidadRechazada > 0 && input.motivoCodigo
        ? { motivoCode: input.motivoCodigo }
        : {}),
      motivoText: input.motivoOtroTexto?.trim() ?? '',
    })
  }
  return { ok: true, request: { version, lines, evidenceIds: toOpaqueEvidenceIds(evidenceIds) } }
}

export interface ConfirmReturnLineInput {
  noteLineId: string
  receivedQuantity: number
  destination: ReturnDestination
  missingQuantity: number
}

// POST /delivery-notes/{id}/confirm-return: cada linea puede confirmarse en partes, hasta agotar su
// pendiente de retorno. Se descartan las lineas en 0/0 (el contrato exige recibido o faltante >= 1).
export function buildConfirmReturnRequest(
  lines: readonly ConfirmReturnLineInput[],
  notes: string
): ConfirmReturnRequest {
  return {
    lines: lines
      .filter(l => l.receivedQuantity + l.missingQuantity >= 1)
      .map(l => ({
        noteLineId: l.noteLineId,
        receivedQuantity: l.receivedQuantity,
        destination: l.destination,
        missingQuantity: l.missingQuantity,
      })),
    notes: notes.trim(),
  }
}
