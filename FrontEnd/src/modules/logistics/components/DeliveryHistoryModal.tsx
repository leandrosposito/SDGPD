import { useState, type FC } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Modal } from '@/shared/components/ui/Modal'
import { Badge } from '@/shared/components/ui/Badge'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { useCachedQuery, CACHE_STALE_TIME } from '@/shared/hooks/useCachedQuery'
import { cachedQueryKey } from '@/shared/api/queryKeys'
import type { Delivery } from '@/shared/types/logistics.types'
import { isRechazoTotal, type DeliveryNote } from '@/shared/types/deliveryNote.types'
import { DELIVERY_STATUS_LABEL } from '../deliveryStatusLabels'
import { fetchDeliveryDetail, fetchDeliveryNotesForDelivery } from '../services/deliveries.service'
import { ConfirmReturnModal } from './ConfirmReturnModal'
import './DeliveryHistoryModal.css'

// ============================================================
// DeliveryHistoryModal — historial append-only de una entrega (ADR-002): transiciones de estado,
// reprogramaciones y remitos aplicados. De solo lectura, salvo la accion de DEPOSITO "Confirmar
// devolucion" sobre un remito con mercaderia rechazada que todavia no se confirmo (BE-6).
//
// Con 'deliveries' por http el listado trae solo la fila: el historial sale de GET /deliveries/{id} y
// los remitos de GET /delivery-notes (por eso se piden aca, no se leen del store).
// isRechazoTotal conectada aca (Tanda 8/ADR-002).
// ============================================================

interface DeliveryHistoryModalProps {
  isOpen: boolean
  onClose: () => void
  delivery: Delivery | null
}

export const DeliveryHistoryModal: FC<DeliveryHistoryModalProps> = ({
  isOpen,
  onClose,
  delivery,
}) => {
  const empresaId = useSessionStore(s => s.session?.company.id)
  const queryClient = useQueryClient()
  const [returnNote, setReturnNote] = useState<DeliveryNote | null>(null)

  const enabled = isOpen && delivery !== null
  // La fila de la lista no trae historial con 'deliveries' por http: se pide la entrega completa.
  const { data: detail } = useCachedQuery(
    'delivery-detail',
    delivery?.id ?? null,
    signal => {
      if (!delivery) throw new Error('DeliveryHistoryModal: detalle sin entrega.')
      return fetchDeliveryDetail(delivery.id, signal)
    },
    { enabled: enabled && delivery?.fromServer === true, staleTime: CACHE_STALE_TIME.OPERATIONAL }
  )
  const { data: notes = [], refetch: refetchNotes } = useCachedQuery(
    'delivery-notes',
    delivery?.id ?? null,
    signal => {
      if (!delivery) throw new Error('DeliveryHistoryModal: remitos sin entrega.')
      return fetchDeliveryNotesForDelivery(empresaId ?? '', delivery.id, signal)
    },
    { enabled: enabled && Boolean(empresaId), staleTime: CACHE_STALE_TIME.OPERATIONAL }
  )

  if (!delivery) return null
  const shown = detail ?? delivery

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title={`Historial — ${delivery.id}`} size="md">
        <div className="delivery-history">
          <section>
            <h4>Transiciones de estado</h4>
            <ul className="delivery-history__list">
              {shown.historial.map(event => (
                <li key={event.id}>
                  {event.desde ? DELIVERY_STATUS_LABEL[event.desde] : 'Alta'} →{' '}
                  {DELIVERY_STATUS_LABEL[event.hasta]}
                  {' — '}
                  {event.quien} ({new Date(event.cuando).toLocaleString('es-AR')})
                </li>
              ))}
            </ul>
          </section>

          {shown.reprogramaciones.length > 0 && (
            <section>
              <h4>Reprogramaciones</h4>
              <ul className="delivery-history__list">
                {shown.reprogramaciones.map((r, i) => (
                  <li key={i}>
                    {r.fechaAnterior} → {r.fechaNueva} — {r.motivo} ({r.responsable},{' '}
                    {new Date(r.timestamp).toLocaleString('es-AR')})
                  </li>
                ))}
              </ul>
            </section>
          )}

          {notes.length > 0 && (
            <section>
              <h4>Remitos</h4>
              <ul className="delivery-history__list">
                {notes.map(note => {
                  const hasPendingReturn = note.lines.some(
                    line =>
                      (line.pendingReturnQuantity ?? line.cantidadEnTransitoDeRetorno ?? 0) > 0
                  )
                  return (
                    <li key={note.id}>
                      {note.noteNumber ?? note.id} — {note.lines.length} línea(s), {note.creadoPor}{' '}
                      ({new Date(note.creadoEn).toLocaleString('es-AR')})
                      {note.evidenciaIds.length > 0 &&
                        ` — ${note.evidenciaIds.length} evidencia(s)`}
                      {(note.isTotalRejection ?? isRechazoTotal(note.lines)) && (
                        <>
                          {' '}
                          <Badge label="Rechazo total" variant="danger" />
                        </>
                      )}
                      {hasPendingReturn && (
                        <>
                          {' '}
                          <button
                            type="button"
                            className="delivery-history__return-btn"
                            onClick={() => setReturnNote(note)}
                          >
                            Confirmar devolución
                          </button>
                        </>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </div>
      </Modal>
      <ConfirmReturnModal
        isOpen={returnNote !== null}
        onClose={() => setReturnNote(null)}
        note={returnNote}
        onConfirmed={() => {
          refetchNotes()
          if (empresaId) {
            // La devolucion mueve stock (a disponible o a cuarentena): se refrescan esos listados.
            for (const queryName of ['getStockedProductsPage', 'getLowStockPage']) {
              void queryClient.invalidateQueries({ queryKey: ['paged', queryName, empresaId] })
            }
            void queryClient.invalidateQueries({
              queryKey: cachedQueryKey({ queryName: 'delivery-notes', empresaId }),
            })
          }
        }}
      />
    </>
  )
}
