import { type FC } from 'react'
import { SidePanel } from '@/shared/components/ui/SidePanel'
import { Table } from '@/shared/components/ui/Table'
import { Badge } from '@/shared/components/ui/Badge'
import type { InventoryItem } from '@/shared/types/inventory.types'
import type { Branch } from '@/shared/types/session.types'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { useCachedQuery, CACHE_STALE_TIME } from '@/shared/hooks/useCachedQuery'
import { getProductLots } from '@/shared/api/products/products.service'
import { LoadingState } from '@/shared/components/ui/LoadingState'
import { ErrorState } from '@/shared/components/ui/ErrorState'
import { isExpired, isExpiringSoon } from '@/shared/utils/lotExpiration'
import { formatDate } from '@/shared/utils/format'

// ============================================================
// ProductLotsPanel — Visualiza los lotes de un producto
// ============================================================

interface ProductLotsPanelProps {
  isOpen: boolean
  onClose: () => void
  product: InventoryItem | null
  // BE-4: los lotes son por sucursal (cierra PENDIENTES #9). En mock son los del producto.
  branchId: Branch['id']
}

export const ProductLotsPanel: FC<ProductLotsPanelProps> = ({
  isOpen,
  onClose,
  product,
  branchId,
}) => {
  const empresaId = useSessionStore(s => s.session?.company.id)
  const { data, isLoading, error, refetch } = useCachedQuery(
    'product-lots',
    { productId: product?.id, branchId },
    signal => getProductLots(empresaId ?? '', product as InventoryItem, branchId, signal),
    { enabled: isOpen && product !== null, staleTime: CACHE_STALE_TIME.OPERATIONAL }
  )

  if (!product) return null

  const lots = data ?? []

  return (
    <SidePanel
      isOpen={isOpen}
      onClose={onClose}
      title="Detalle de Lotes"
      subtitle={`${product.sku} - ${product.name}`}
    >
      <div style={{ marginBottom: 'var(--space-6)' }}>
        <p className="text-secondary text-sm mb-4">
          Visualiza la composicion del stock de este producto según sus lotes activos. El despacho
          se realizara bajo la regla FEFO (First Expired, First Out).
        </p>

        {isLoading && <LoadingState message="Cargando lotes de la sucursal..." />}
        {error && <ErrorState message="No se pudieron cargar los lotes." onRetry={refetch} />}

        <Table
          data={lots}
          keyExtractor={lot => lot.id}
          columns={[
            {
              header: 'N° Lote',
              accessor: lot => <span className="font-mono text-xs">{lot.lotNumber}</span>,
            },
            {
              header: 'Cantidad',
              align: 'right',
              accessor: lot => <span className="font-medium">{lot.quantity}</span>,
            },
            {
              header: 'Vencimiento',
              accessor: lot => (
                <span className="text-tertiary text-sm">
                  {lot.expirationDate === '' ? '—' : formatDate(lot.expirationDate)}
                </span>
              ),
            },
            {
              header: 'Estado',
              align: 'center',
              accessor: lot => {
                if (lot.expirationDate === '')
                  return <Badge label="Sin vencimiento" variant="neutral" />
                if (isExpired(lot.expirationDate)) return <Badge label="VENCIDO" variant="danger" />
                if (isExpiringSoon(lot.expirationDate))
                  return <Badge label="Proximo a vencer" variant="warning" />
                return <Badge label="OK" variant="success" />
              },
            },
          ]}
        />

        {!isLoading && !error && lots.length === 0 && (
          <div className="table-empty" style={{ marginTop: 'var(--space-4)' }}>
            Este producto no tiene lotes registrados actualmente.
          </div>
        )}
      </div>
    </SidePanel>
  )
}
