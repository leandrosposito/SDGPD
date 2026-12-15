import { type FC, useState, useMemo, useEffect } from 'react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { Modal } from '@/shared/components/ui/Modal'
import { useCachedQuery, CACHE_STALE_TIME } from '@/shared/hooks/useCachedQuery'
import { cachedQueryKey } from '@/shared/api/queryKeys'
import { useSessionStore } from '@/shared/state/useSessionStore'
import type { Order } from '@/shared/types/order.types'
import type { ClientAccount } from '@/shared/types/client.types'
import type { PriceList } from '@/shared/types/priceList.types'
import { fetchPriceLists } from '@/shared/api/price-lists/price-lists.service'
import { isOverCreditLimit } from '@/shared/utils/creditLimit'
import {
  createOrder,
  type OrderFormInput,
  type HttpOrderExtras,
} from '@/modules/orders/api/orders.service'
import { todayLocalDateString } from '@/shared/utils/date'
import { computeOrderLine, computeOrderTotals } from '@sdgpd/contracts'
import { describeCreateOrderReason } from '@/shared/utils/orderEligibility'

// Referencia estable: ver mismo patron en ComprasPage/InventoryPage.
const EMPTY_PRICE_LISTS: PriceList[] = []
import { OrderClientSection } from './OrderClientSection'
import { OrderDatesSection } from './OrderDatesSection'
import { OrderProductsSection, type OrderProductItem } from './OrderProductsSection'
import { OrderDeliverySection } from './OrderDeliverySection'
import { OrderTotalsSection } from './OrderTotalsSection'
import './CreateOrder.css'

// ============================================================
// CreateOrderModal — Unified full-screen order creation
// ============================================================

interface CreateOrderModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm?: (order: Order) => void
}

export const CreateOrderModal: FC<CreateOrderModalProps> = ({ isOpen, onClose, onConfirm }) => {
  const empresaId = useSessionStore(s => s.session?.company.id)
  const activeBranchId = useSessionStore(s => s.activeBranchId)
  const queryClient = useQueryClient()
  const [isSaving, setIsSaving] = useState(false)

  // BE-3 (ADR-016): los selectores de cliente (OrderClientSection) y de producto
  // (OrderProductsSection) hacen busqueda server-side acotada (searchClients /
  // searchProducts, con tope de resultados): este modal ya no baja el catalogo
  // completo de clientes ni de productos. Solo pide las listas de precios (3 filas,
  // alcance empresa).
  const { data: priceListsData, error: priceListsError } = useCachedQuery(
    'price-lists',
    undefined,
    signal => fetchPriceLists(empresaId ?? '', signal),
    { staleTime: CACHE_STALE_TIME.CATALOG }
  )
  const priceLists = priceListsData ?? EMPTY_PRICE_LISTS

  useEffect(() => {
    if (priceListsError) toast.error('No se pudo cargar el listado de listas de precios.')
  }, [priceListsError])

  // Client Section State — selectedClient es la relacion tipada real
  // (Order.clientId), no texto libre (Tanda 5).
  const [selectedClient, setSelectedClient] = useState<ClientAccount | null>(null)
  const [seller, setSeller] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  // Id de la lista de precios elegida a mano. Vacio = todavia no eligio: vale la lista del cliente
  // elegido o, si no hay cliente, 'Mayorista' (el default de siempre) o la primera. Derivado al
  // renderizar, sin efecto.
  const [chosenPriceListId, setChosenPriceListId] = useState('')
  const priceListId =
    chosenPriceListId ||
    selectedClient?.priceListId ||
    (priceLists.find(list => list.name === 'Mayorista') ?? priceLists[0])?.id ||
    ''
  const priceListPercentBp = priceLists.find(list => list.id === priceListId)?.percentBp

  // Alerta de deuda derivada del cliente REAL elegido (antes era un
  // match de texto contra lo que el usuario tipeaba, sin relacion con
  // ningun dato real) — currentBalance/creditLimit ya existen en
  // ClientAccount (client.types.ts).
  const hasDebtAlert = selectedClient
    ? isOverCreditLimit(selectedClient.currentBalance, selectedClient.creditLimit)
    : false

  // Dates Section State
  const [orderDate, setOrderDate] = useState(todayLocalDateString())
  const [deliveryDate, setDeliveryDate] = useState('')
  const [initialStatus, setInitialStatus] = useState('pending')

  // Products Section State
  const [items, setItems] = useState<OrderProductItem[]>([])

  // Delivery & Notes State
  const [address, setAddress] = useState('')
  const [locality, setLocality] = useState('')
  const [contact, setContact] = useState('')
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')

  // Vista previa de los totales: la misma cuenta que hace el servidor (computeOrderLine /
  // computeOrderTotals de @sdgpd/contracts, BE-5: IVA por linea, redondeo al centavo). La pantalla
  // trabaja en pesos y la cuenta en centavos: se convierte solo aca. El servidor recalcula todo con
  // el precio de la lista de precios: esto es solo para mostrar.
  const totals = useMemo(() => {
    try {
      const lines = items.map(item =>
        computeOrderLine({
          quantity: item.quantity,
          unitPrice: Math.round(item.price * 100),
          unitDiscount: Math.round(item.discount * 100),
          taxRateBp: item.taxRateBp,
        })
      )
      const result = computeOrderTotals(lines)
      return {
        subtotal: result.subtotal / 100,
        discount: result.discount / 100,
        tax: result.tax / 100,
        total: result.total / 100,
      }
    } catch {
      // un descuento por encima del precio o una cantidad invalida: sin vista previa hasta corregirlo
      return { subtotal: 0, discount: 0, tax: 0, total: 0 }
    }
  }, [items])

  const handleClose = () => {
    // Reset state on close
    setSelectedClient(null)
    setSeller('')
    setPaymentMethod('')
    setChosenPriceListId('')
    setOrderDate(todayLocalDateString())
    setDeliveryDate('')
    setInitialStatus('pending')
    setItems([])
    setAddress('')
    setLocality('')
    setContact('')
    setPhone('')
    setNotes('')
    onClose()
  }

  // Tanda 3a: el pedido se crea contra orders.service.ts (httpClient +
  // store en memoria del service) en vez de armarse a mano acá con un
  // id/fecha falsos — el service genera esos campos, igual que
  // suppliers.service.ts#createSupplier. `onConfirm` recibe el Order
  // real devuelto por el service, no un objeto construido en el
  // cliente.
  const handleConfirm = async () => {
    if (!empresaId) {
      toast.error('Todavia no hay una sesion activa.')
      return
    }

    if (!selectedClient) {
      toast.error('Elegi un cliente antes de confirmar el pedido.')
      return
    }

    const input: OrderFormInput = {
      clientId: selectedClient.id,
      clientName: selectedClient.clientName,
      clientAddress: selectedClient.address,
      clientZone: selectedClient.zone,
      sellerName: seller,
      paymentMethod: paymentMethod as Order['paymentMethod'],
      subtotal: totals.subtotal,
      discount: totals.discount,
      tax: totals.tax,
      totalAmount: totals.total,
      notes,
      items: items.map(item => ({
        sku: item.sku,
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.price,
        subtotal: item.subtotal,
      })),
    }

    setIsSaving(true)
    try {
      // Solo lo usa 'orders' por http: sucursal de origen (de ahi sale la reserva de stock), lista de
      // precios y los ids/descuentos por unidad de cada linea. Nunca precios ni totales.
      const httpExtras: HttpOrderExtras | undefined = activeBranchId
        ? {
            branchId: activeBranchId,
            priceListId: priceListId || undefined,
            deliveryAddress: address,
            lines: items.map(item => ({
              productId: item.id,
              unitDiscount: Math.round(item.discount * 100),
            })),
          }
        : undefined
      const result = await createOrder(empresaId, input, httpExtras)
      if (!result.success) {
        toast.error(describeCreateOrderReason(result.reason, result.detail))
        // El rechazo server-side significa que el catalogo cacheado
        // (hasta CACHE_STALE_TIME.CATALOG) quedo viejo: se refresca para
        // que el selector deje de ofrecer lo que el servidor rechaza.
        if (result.reason === 'inactive-client' || result.reason === 'client-not-found') {
          setSelectedClient(null)
          void queryClient.invalidateQueries({
            queryKey: cachedQueryKey({ queryName: 'clients-search', empresaId }),
          })
        } else if (result.reason === 'inactive-product' || result.reason === 'product-not-found') {
          void queryClient.invalidateQueries({
            queryKey: cachedQueryKey({ queryName: 'products-search', empresaId }),
          })
        }
        return
      }
      onConfirm?.(result.order)
      toast.success('Pedido guardado con exito!')
      handleClose()
    } catch {
      toast.error('No se pudo guardar el pedido.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Nuevo Pedido" size="xl">
      <div className="create-order">
        <OrderClientSection
          selectedClient={selectedClient}
          onSelectClient={client => {
            setSelectedClient(client)
            // Elegir un cliente vuelve a su lista de precios (puede cambiarla despues a mano).
            setChosenPriceListId('')
          }}
          onClearClient={() => setSelectedClient(null)}
          seller={seller}
          onSellerChange={setSeller}
          paymentMethod={paymentMethod}
          onPaymentMethodChange={setPaymentMethod}
          priceLists={priceLists}
          priceListId={priceListId}
          onPriceListChange={setChosenPriceListId}
          hasDebtAlert={hasDebtAlert}
        />

        <OrderDatesSection
          orderDate={orderDate}
          onOrderDateChange={setOrderDate}
          deliveryDate={deliveryDate}
          onDeliveryDateChange={setDeliveryDate}
          initialStatus={initialStatus}
          onInitialStatusChange={setInitialStatus}
        />

        <OrderProductsSection
          items={items}
          onItemsChange={setItems}
          priceListPercentBp={priceListPercentBp}
        />

        <OrderTotalsSection
          subtotal={totals.subtotal}
          discount={totals.discount}
          tax={totals.tax}
          total={totals.total}
        />

        <OrderDeliverySection
          address={address}
          onAddressChange={setAddress}
          locality={locality}
          onLocalityChange={setLocality}
          contact={contact}
          onContactChange={setContact}
          phone={phone}
          onPhoneChange={setPhone}
          notes={notes}
          onNotesChange={setNotes}
        />

        {/* Section 7: Final Actions Footer */}
        <div className="co-footer">
          <button className="co-btn co-btn--ghost" onClick={handleClose}>
            Cancelar
          </button>
          <div className="co-footer__actions">
            <button className="co-btn co-btn--outline" onClick={handleClose}>
              Guardar Borrador
            </button>
            <button
              className="co-btn co-btn--primary"
              onClick={handleConfirm}
              disabled={items.length === 0 || !selectedClient || isSaving}
            >
              {isSaving ? 'Guardando...' : 'Confirmar Pedido'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
