import { useEffect, useMemo, useState, type FC } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/shared/components/ui/Modal'
import { EvidenceUploader } from '@/shared/components/ui/EvidenceUploader'
import { useEvidenceUpload } from '@/shared/hooks/useEvidenceUpload'
import { useCachedQuery, CACHE_STALE_TIME } from '@/shared/hooks/useCachedQuery'
import { useSessionStore } from '@/shared/state/useSessionStore'
import type { Delivery } from '@/shared/types/logistics.types'
import { derivePendingQuantity } from '@/shared/utils/orderFulfillment'
import { getOrderById } from '@/modules/orders/api/orders.service'
import { getMotivoCatalog } from '@/shared/api/motivos/motivos.service'
import { MOTIVO_OTRO_CODIGO } from '@/shared/types/motivo.types'
import {
  fetchDeliveryDetail,
  registrarEntrega,
  type RegistrarEntregaLineInput,
} from '../services/deliveries.service'
import './RegistrarEntregaModal.css'

// ============================================================
// RegistrarEntregaModal — ADR-001/ADR-002/ADR-005 (Tanda 8, corrida
// completa). Muestra las lineas del pedido (pedida/entregada hasta
// ahora/pendiente, derivadas siempre — nunca un campo persistido) y
// permite cargar, por linea, cuanto se entrega ahora y cuanto se
// rechaza — con motivo y evidencia si hay rechazo. Al confirmar crea
// el remito (append-only) y finaliza el viaje.
//
// El pedido se trae via useCachedQuery (V6a de
// VERIFICACION_CORRIDA_COMPLETA.md, corrigiendo un useEffect+setState
// manual que bypaseaba el hook compartido) — mismo criterio de cache/
// dedupe/staleTime que el resto del proyecto, keyParams = orderId asi
// que abrir el modal dos veces para el mismo pedido no repite el
// fetch mientras siga fresco.
//
// Tanda 9 (ADR-010 seccion 4/5): el motivo de rechazo pasa de texto
// libre a un dropdown contra el catalogo real (motivoCodigo), con
// 'Otro' pidiendo texto aparte — y la mutacion es idempotente: la
// clave se genera UNA vez, cuando el modal se abre (la "intencion" de
// registrar esta entrega), no en cada click de "Confirmar" — asi un
// reintento automatico de httpClient (o un doble click mientras
// isSaving todavia no desactivo el boton) reusa la misma clave.
// ============================================================

interface LineDraft {
  entregar: number
  rechazar: number
  motivoCodigo: string
  motivoOtroTexto: string
}

interface RegistrarEntregaModalProps {
  isOpen: boolean
  onClose: () => void
  delivery: Delivery | null
  onRegistered: () => void
}

export const RegistrarEntregaModal: FC<RegistrarEntregaModalProps> = ({
  isOpen,
  onClose,
  delivery,
  onRegistered,
}) => {
  const fullName = useSessionStore(s => s.session?.fullName) ?? 'Usuario'
  const empresaId = useSessionStore(s => s.session?.company.id)
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({})
  const [isSaving, setIsSaving] = useState(false)
  const evidence = useEvidenceUpload()

  // Idempotencia (ADR-010 seccion 4): la clave se forma UNA vez por
  // intento de registrar esta entrega — al abrir el modal, no al
  // confirmar. Ajustada DURANTE el render (patron de React para
  // "resetear estado cuando cambia una prop", react.dev/learn/
  // you-might-not-need-an-effect), no dentro de un useEffect: la
  // trampa conocida de este proyecto (PROTOCOLO.md seccion 6, #5) es
  // envolver el setState de un efecto en un microtask para acallar el
  // lint — "la regla se calla, el problema queda". `openTrigger` nulo
  // mientras el modal esta cerrado evita generar una clave que nadie
  // va a usar.
  const openTrigger = isOpen ? (delivery?.id ?? '') : null
  const [idempotencyKey, setIdempotencyKey] = useState('')
  const [lastKeyTrigger, setLastKeyTrigger] = useState<string | null>(null)
  if (openTrigger !== null && openTrigger !== lastKeyTrigger) {
    setLastKeyTrigger(openTrigger)
    setIdempotencyKey(crypto.randomUUID())
  }

  const {
    data: order,
    isLoading: isLoadingOrder,
    error: orderError,
  } = useCachedQuery(
    'order-detail',
    delivery?.orderId ?? null,
    signal => {
      // Guardado por `enabled` (Boolean(delivery) && Boolean(empresaId))
      // — nunca deberia dispararse con cualquiera de los dos en null,
      // pero preferimos un error explicito a un `!` de asercion.
      if (!delivery || !empresaId)
        throw new Error('RegistrarEntregaModal: fetch de pedido sin delivery/empresaId.')
      return getOrderById(empresaId, delivery.orderId, signal)
    },
    {
      enabled: isOpen && Boolean(delivery) && Boolean(empresaId),
      staleTime: CACHE_STALE_TIME.OPERATIONAL,
    }
  )

  // BE-6: con 'deliveries' por http la fila de la lista no trae las lineas de la entrega. Lo que se
  // registra es lo que se DESPACHO en esa entrega (entregada + rechazada = despachada, exacto), no
  // lo pendiente del pedido.
  const { data: detail, isLoading: isLoadingDetail } = useCachedQuery(
    'delivery-detail',
    delivery?.id ?? null,
    signal => {
      if (!delivery) throw new Error('RegistrarEntregaModal: detalle sin entrega.')
      return fetchDeliveryDetail(delivery.id, signal)
    },
    {
      enabled: isOpen && delivery?.fromServer === true,
      staleTime: CACHE_STALE_TIME.OPERATIONAL,
    }
  )
  const deliveryLines = detail?.lines

  // Filas del formulario: con lineas de entrega, solo esas; sin ellas (mock), todo el pedido.
  const rowItems = useMemo(() => {
    if (!order) return []
    if (!deliveryLines) return order.items
    return order.items.filter(item => deliveryLines.some(l => l.orderLineId === item.id))
  }, [order, deliveryLines])

  function pendingOf(item: NonNullable<typeof order>['items'][number]): number {
    const line = deliveryLines?.find(l => l.orderLineId === item.id)
    return line ? line.dispatchedQuantity : derivePendingQuantity(item)
  }

  const { data: motivoCatalog = [], error: motivoCatalogError } = useCachedQuery(
    'motivo-catalog',
    'rechazo',
    signal => {
      if (!empresaId)
        throw new Error('RegistrarEntregaModal: fetch de catalogo de motivos sin empresaId.')
      return getMotivoCatalog(empresaId, 'rechazo', signal)
    },
    { enabled: isOpen && Boolean(empresaId), staleTime: CACHE_STALE_TIME.CATALOG }
  )

  useEffect(() => {
    if (orderError) toast.error('No se pudo cargar el pedido de esta entrega.')
    if (motivoCatalogError) toast.error('No se pudo cargar el catálogo de motivos de rechazo.')
  }, [orderError, motivoCatalogError])

  // Seedea los drafts editables a partir del pedido YA TRAIDO por
  // useCachedQuery (no dispara ningun fetch — reacciona a datos que
  // ya llegaron, mismo patron que cualquier form que precarga sus
  // campos desde props/query data). Se resetea tambien al cerrar el
  // modal para no arrastrar cantidades de la entrega anterior.
  useEffect(() => {
    // Microtask (mismo patron que ReprogramarModal/AlertsBell, Tanda
    // 7/8) para no disparar setState sincronico en el cuerpo del efecto.
    Promise.resolve().then(() => {
      if (!isOpen || !order) {
        setDrafts({})
        evidence.reset()
        return
      }
      const initial: Record<string, LineDraft> = {}
      for (const item of rowItems) {
        const pending = pendingOf(item)
        initial[item.id] = { entregar: pending, rechazar: 0, motivoCodigo: '', motivoOtroTexto: '' }
      }
      setDrafts(initial)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe re-seedear cuando cambia el pedido/se abre, no en cada cambio de `evidence`
  }, [isOpen, order, rowItems])

  const hasAnyRejection = useMemo(() => Object.values(drafts).some(d => d.rechazar > 0), [drafts])

  // Tanda 10B (hallazgo de Fase A: conecta requiereEvidencia, declarado
  // en el catalogo desde Tanda 9 sin consumidor de comportamiento).
  // Hasta ahora la validacion era pareja para todos los rechazos (0
  // archivos exigidos) — con esto, si ALGUNA linea rechazada eligio un
  // motivo con requiereEvidencia=true, el boton "Confirmar" queda
  // deshabilitado hasta que haya al menos 1 archivo subido para este
  // evento (no por linea: mismo criterio que evidenciaIds hoy, un solo
  // array a nivel de remito, no por linea de detalle).
  const needsEvidence = useMemo(
    () =>
      Object.values(drafts).some(
        d =>
          d.rechazar > 0 && motivoCatalog.find(m => m.codigo === d.motivoCodigo)?.requiereEvidencia
      ),
    [drafts, motivoCatalog]
  )
  const evidenceMissing = needsEvidence && evidence.uploadedFileIds.length === 0

  if (!delivery) return null

  function updateDraft(lineId: string, patch: Partial<LineDraft>) {
    setDrafts(prev => ({ ...prev, [lineId]: { ...prev[lineId], ...patch } }))
  }

  async function handleConfirm() {
    if (!order || !delivery || !empresaId) return

    const lines: RegistrarEntregaLineInput[] = rowItems
      .map(item => {
        const draft = drafts[item.id]
        return {
          orderLineId: item.id,
          cantidadEntregada: draft?.entregar ?? 0,
          cantidadRechazada: draft?.rechazar ?? 0,
          motivoCodigo: draft?.rechazar > 0 ? draft.motivoCodigo || undefined : undefined,
          motivoOtroTexto:
            draft?.motivoCodigo === MOTIVO_OTRO_CODIGO
              ? draft.motivoOtroTexto || undefined
              : undefined,
        }
      })
      .filter(l => l.cantidadEntregada > 0 || l.cantidadRechazada > 0)

    if (lines.length === 0) {
      toast.error('Cargá al menos una cantidad entregada o rechazada.')
      return
    }
    if (lines.some(l => l.cantidadRechazada > 0 && !l.motivoCodigo)) {
      toast.error('Toda cantidad rechazada necesita un motivo.')
      return
    }
    if (lines.some(l => l.motivoCodigo === MOTIVO_OTRO_CODIGO && !l.motivoOtroTexto?.trim())) {
      toast.error('El motivo "Otro" necesita una aclaración.')
      return
    }
    if (evidence.isUploading) {
      toast.error('Esperá a que terminen de subirse los archivos de evidencia.')
      return
    }
    if (hasAnyRejection && evidence.hasErrors) {
      toast.error(
        'Hay archivos de evidencia con error — reintentalos o quitalos antes de confirmar.'
      )
      return
    }
    if (evidenceMissing) {
      toast.error(
        'Al menos un motivo de rechazo exige evidencia adjunta — subí un archivo antes de confirmar.'
      )
      return
    }
    if (!idempotencyKey) return

    setIsSaving(true)
    try {
      const result = await registrarEntrega(
        empresaId,
        idempotencyKey,
        delivery.id,
        lines,
        evidence.uploadedFileIds,
        fullName
      )
      if (result.success) {
        toast.success('Entrega registrada correctamente.')
        onRegistered()
        onClose()
        return
      }
      if (result.reason === 'propagation-failed') {
        // El remito quedo escrito y la entrega ya paso a Finalizada
        // (el hecho fisico ocurrio) — lo que fallo es la actualizacion
        // de las cantidades del pedido. Se cierra igual (reintentar con
        // la misma entrega ya no es una transicion valida) pero con una
        // advertencia distinta, no el error generico: hay que corregir
        // el pedido a mano.
        toast.error(
          `Se registró el remito de ${delivery.id}, pero no se pudo actualizar el pedido — avisá para corregirlo a mano.`,
          {
            duration: 10000,
          }
        )
        onRegistered()
        onClose()
        return
      }
      const message =
        result.reason === 'invalid-transition'
          ? 'Esta entrega ya no admite registrar una entrega (estado actual no lo permite).'
          : result.reason === 'no-lines'
            ? 'No se cargó ninguna línea.'
            : result.reason === 'motivo-invalido'
              ? 'Revisá los motivos de rechazo cargados.'
              : result.reason === 'incomplete-lines'
                ? 'Falta cargar una línea de la entrega: cada línea tiene que decir cuánto se entregó o rechazó.'
                : result.reason === 'quantity-mismatch'
                  ? 'En cada línea, entregada más rechazada tiene que ser exactamente lo despachado en esta entrega.'
                  : result.reason === 'evidence-required'
                    ? 'Al menos un motivo de rechazo exige evidencia adjunta.'
                    : result.reason === 'rejected'
                      ? (result.detail ?? 'El servidor rechazó el registro de la entrega.')
                      : 'No se encontró la entrega.'
      toast.error(message)
    } catch {
      toast.error('No se pudo registrar la entrega.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Registrar entrega — ${delivery.id}`}
      size="lg"
      footer={
        <>
          <button
            type="button"
            className="registrar-entrega__cancel"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="registrar-entrega__confirm"
            onClick={handleConfirm}
            disabled={
              isSaving ||
              isLoadingOrder ||
              !order ||
              evidenceMissing ||
              (delivery.fromServer === true && (isLoadingDetail || !deliveryLines))
            }
            title={
              evidenceMissing
                ? 'Este rechazo exige evidencia adjunta antes de confirmar.'
                : undefined
            }
          >
            {isSaving ? 'Guardando...' : 'Confirmar entrega'}
          </button>
        </>
      }
    >
      {isLoadingOrder && <p>Cargando pedido...</p>}
      {!isLoadingOrder && !order && <p>No se encontró el pedido de esta entrega.</p>}
      {!isLoadingOrder && order && (
        <div className="registrar-entrega">
          <table className="registrar-entrega__table">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Pedida</th>
                <th>Entregada</th>
                <th>Pendiente</th>
                <th>Entregar ahora</th>
                <th>Rechazar ahora</th>
                <th>Motivo rechazo</th>
              </tr>
            </thead>
            <tbody>
              {rowItems.map(item => {
                const pending = pendingOf(item)
                const draft = drafts[item.id] ?? {
                  entregar: pending,
                  rechazar: 0,
                  motivoCodigo: '',
                  motivoOtroTexto: '',
                }
                return (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td>{item.quantity}</td>
                    <td>{item.cantidadEntregada}</td>
                    <td>{pending}</td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        max={pending}
                        value={draft.entregar}
                        onChange={e => updateDraft(item.id, { entregar: Number(e.target.value) })}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        max={pending}
                        value={draft.rechazar}
                        onChange={e => updateDraft(item.id, { rechazar: Number(e.target.value) })}
                      />
                    </td>
                    <td>
                      {draft.rechazar > 0 && (
                        <div className="registrar-entrega__motivo">
                          <select
                            value={draft.motivoCodigo}
                            onChange={e =>
                              updateDraft(item.id, {
                                motivoCodigo: e.target.value,
                                motivoOtroTexto: '',
                              })
                            }
                          >
                            <option value="">Seleccioná un motivo…</option>
                            {motivoCatalog.map(m => (
                              <option key={m.codigo} value={m.codigo}>
                                {m.descripcion}
                              </option>
                            ))}
                          </select>
                          {draft.motivoCodigo === MOTIVO_OTRO_CODIGO && (
                            <input
                              type="text"
                              placeholder="Especificar…"
                              value={draft.motivoOtroTexto}
                              onChange={e =>
                                updateDraft(item.id, { motivoOtroTexto: e.target.value })
                              }
                            />
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {hasAnyRejection && (
            <EvidenceUploader
              files={evidence.files}
              rejectedMessages={evidence.rejectedMessages}
              onAddFiles={evidence.addFiles}
              onRetry={evidence.retry}
              onRemove={evidence.remove}
            />
          )}
        </div>
      )}
    </Modal>
  )
}
