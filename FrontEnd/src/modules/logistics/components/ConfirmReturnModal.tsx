import { useState, type FC } from 'react'
import { toast } from 'sonner'
import { RETURN_DESTINATIONS, type ReturnDestination } from '@sdgpd/contracts'
import { Modal } from '@/shared/components/ui/Modal'
import type { DeliveryNote, DeliveryNoteLine } from '@/shared/types/deliveryNote.types'
import { confirmDeliveryNoteReturn } from '../services/deliveries.service'
import type { ConfirmReturnLineInput } from '../services/deliveries.service'
import './ConfirmReturnModal.css'

// ============================================================
// ConfirmReturnModal — BE-6: accion de DEPOSITO sobre un remito con mercaderia rechazada que volvio
// (logistica inversa, ADR-BE-009 sub-decision 6). Por cada linea con pendiente de retorno se carga lo
// recibido (y adonde va: stock disponible o cuarentena) y/o lo que falta (no volvio). Se puede
// confirmar en partes, hasta agotar el pendiente. En mock solo baja lo pendiente del remito; con
// 'deliveries' por http mueve el stock de la sucursal. Sin verificar contra un backend real.
// ============================================================

const DESTINATION_LABEL: Record<ReturnDestination, string> = {
  stock: 'A stock disponible',
  quarantine: 'A cuarentena',
}

interface LineDraft {
  received: number
  destination: ReturnDestination
  missing: number
}

// El id de linea que espera el servidor; en mock las lineas no tienen id y se usa su orderLineId.
function lineKey(line: DeliveryNoteLine): string {
  return line.id ?? line.orderLineId
}

function pendingOf(line: DeliveryNoteLine): number {
  return line.pendingReturnQuantity ?? line.cantidadEnTransitoDeRetorno ?? 0
}

function toDestination(value: string): ReturnDestination {
  return RETURN_DESTINATIONS.find(d => d === value) ?? 'stock'
}

interface ConfirmReturnModalProps {
  isOpen: boolean
  onClose: () => void
  note: DeliveryNote | null
  onConfirmed: () => void
}

export const ConfirmReturnModal: FC<ConfirmReturnModalProps> = ({
  isOpen,
  onClose,
  note,
  onConfirmed,
}) => {
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({})
  const [notes, setNotes] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [lastNoteId, setLastNoteId] = useState<string | null>(null)

  // Ajuste de estado durante el render al abrir otro remito (sin useEffect, PROTOCOLO 6.5).
  const openTrigger = isOpen && note ? note.id : null
  if (openTrigger !== null && openTrigger !== lastNoteId) {
    setLastNoteId(openTrigger)
    setNotes('')
    setDrafts(
      Object.fromEntries(
        (note?.lines ?? [])
          .filter(line => pendingOf(line) > 0)
          .map(line => [
            lineKey(line),
            { received: pendingOf(line), destination: 'stock' as const, missing: 0 },
          ])
      )
    )
  }

  if (!note) return null
  const pendingLines = note.lines.filter(line => pendingOf(line) > 0)

  const update = (key: string, patch: Partial<LineDraft>) =>
    setDrafts(prev => ({ ...prev, [key]: { ...prev[key], ...patch } }))

  const invalidLine = pendingLines.find(line => {
    const draft = drafts[lineKey(line)]
    if (!draft) return true
    return (
      draft.received < 0 ||
      draft.missing < 0 ||
      draft.received + draft.missing > pendingOf(line) ||
      !Number.isInteger(draft.received) ||
      !Number.isInteger(draft.missing)
    )
  })
  const hasAnything = pendingLines.some(line => {
    const draft = drafts[lineKey(line)]
    return draft !== undefined && draft.received + draft.missing >= 1
  })

  async function handleConfirm() {
    if (!note || invalidLine || !hasAnything) return
    const lines: ConfirmReturnLineInput[] = pendingLines.map(line => {
      const draft = drafts[lineKey(line)]
      return {
        noteLineId: lineKey(line),
        receivedQuantity: draft?.received ?? 0,
        destination: draft?.destination ?? 'stock',
        missingQuantity: draft?.missing ?? 0,
      }
    })
    setIsSaving(true)
    try {
      const result = await confirmDeliveryNoteReturn(note.id, lines, notes)
      if (result.success) {
        toast.success('Devolución confirmada.')
        onConfirmed()
        onClose()
        return
      }
      toast.error(
        result.reason === 'over-return'
          ? 'Se confirma más de lo que está pendiente de volver.'
          : result.reason === 'not-found'
            ? 'No se encontró el remito.'
            : (result.detail ?? 'No se pudo confirmar la devolución.')
      )
    } catch {
      toast.error('No se pudo confirmar la devolución.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Confirmar devolución — ${note.noteNumber ?? note.id}`}
      size="lg"
      footer={
        <>
          <button
            type="button"
            className="confirm-return__cancel"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="confirm-return__confirm"
            onClick={() => void handleConfirm()}
            disabled={isSaving || invalidLine !== undefined || !hasAnything}
          >
            {isSaving ? 'Confirmando...' : 'Confirmar devolución'}
          </button>
        </>
      }
    >
      <div className="confirm-return">
        <p className="confirm-return__help">
          Cargá lo que llegó al depósito y adónde va, y lo que no volvió (faltante). Podés confirmar
          en partes: lo que no cargues sigue pendiente.
        </p>
        <table className="confirm-return__table">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Pendiente</th>
              <th>Recibido</th>
              <th>Destino</th>
              <th>Faltante</th>
            </tr>
          </thead>
          <tbody>
            {pendingLines.map(line => {
              const key = lineKey(line)
              const draft = drafts[key] ?? { received: 0, destination: 'stock', missing: 0 }
              return (
                <tr key={key}>
                  <td>{line.name ?? line.sku ?? line.orderLineId}</td>
                  <td>{pendingOf(line)}</td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      max={pendingOf(line)}
                      value={draft.received}
                      onChange={e => update(key, { received: Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <select
                      value={draft.destination}
                      onChange={e => update(key, { destination: toDestination(e.target.value) })}
                    >
                      {RETURN_DESTINATIONS.map(d => (
                        <option key={d} value={d}>
                          {DESTINATION_LABEL[d]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      max={pendingOf(line)}
                      value={draft.missing}
                      onChange={e => update(key, { missing: Number(e.target.value) })}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {invalidLine && (
          <p className="confirm-return__error" role="alert">
            Recibido más faltante no puede superar lo pendiente de cada línea.
          </p>
        )}
        <label className="confirm-return__field">
          Observaciones (opcional)
          <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} />
        </label>
      </div>
    </Modal>
  )
}
