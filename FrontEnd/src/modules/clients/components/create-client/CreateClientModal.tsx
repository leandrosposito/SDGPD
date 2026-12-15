import { useEffect, useState, type FC } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/shared/components/ui/Modal'
import { ENABLED_MODULES } from '@/shared/config/modulesConfig'
import { useCachedQuery, CACHE_STALE_TIME } from '@/shared/hooks/useCachedQuery'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { fetchPriceLists } from '@/shared/api/price-lists/price-lists.service'
import type { PriceList } from '@/shared/types/priceList.types'
import { moneyFromNumber, moneyToNumber } from '@/shared/utils/money'
import type { ClientAccount } from '@/shared/types/client.types'
import type { ClientFormInput } from '@/modules/clients/api/clients.service'
import { ClientGeneralTab } from './ClientGeneralTab'
import { ClientLogisticsTab } from './ClientLogisticsTab'
import { ClientCommercialTab } from './ClientCommercialTab'
import { ClientSettingsTab } from './ClientSettingsTab'
import '@/shared/components/ui/ModalForm.css'

interface CreateClientModalProps {
  isOpen: boolean
  onClose: () => void
  client?: ClientAccount | null
  onSave?: (input: ClientFormInput, clientId?: string) => Promise<ClientAccount>
}

type TabType = 'general' | 'logistica' | 'comercial' | 'ajustes'

// Referencia estable (mismo patron que EMPTY_PRODUCTS en ComprasPage).
const EMPTY_PRICE_LISTS: PriceList[] = []

export const CreateClientModal: FC<CreateClientModalProps> = ({
  isOpen,
  onClose,
  client,
  onSave,
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('general')
  const [showErrors, setShowErrors] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // BE-3: las listas de precios son una entidad de la empresa (antes, 3 <option> escritas a mano).
  const empresaId = useSessionStore(s => s.session?.company.id)
  const { data: priceListsData, error: priceListsError } = useCachedQuery(
    'price-lists',
    undefined,
    signal => fetchPriceLists(empresaId ?? '', signal),
    { staleTime: CACHE_STALE_TIME.CATALOG }
  )
  const priceLists = priceListsData ?? EMPTY_PRICE_LISTS

  // Form State
  const [cuit, setCuit] = useState('')
  const [razonSocial, setRazonSocial] = useState('')
  const [nombreFantasia, setNombreFantasia] = useState('')
  const [condicionIva, setCondicionIva] = useState('Responsable Inscripto')
  const [telefono, setTelefono] = useState('')
  const [email, setEmail] = useState('')

  const [direccionFiscal, setDireccionFiscal] = useState('')
  const [zona, setZona] = useState('Norte')
  const [googleMapsLink, setGoogleMapsLink] = useState('')
  const [isEntregaIgualFiscal, setIsEntregaIgualFiscal] = useState(true)
  const [direccionEntrega, setDireccionEntrega] = useState('')
  const [referenciasEntrega, setReferenciasEntrega] = useState('')

  // Id de la lista elegida. Vacio = todavia no eligio: vale la lista 'Mayorista' (el default de
  // siempre) o, si no existe, la primera. Derivado al renderizar, sin efecto.
  const [listaPreciosElegida, setListaPrecios] = useState('')
  const listaPrecios =
    listaPreciosElegida ||
    (priceLists.find(list => list.name === 'Mayorista') ?? priceLists[0])?.id ||
    ''
  const [condicionVenta, setCondicionVenta] = useState('Contado')
  const [limiteCredito, setLimiteCredito] = useState(0)
  const [vendedor, setVendedor] = useState('Usuario de Demostracion')

  const [categoria, setCategoria] = useState('Empresa / PyME')
  const [notas, setNotas] = useState('')
  const [isActive, setIsActive] = useState(true)

  const resetForm = () => {
    setActiveTab('general')
    setShowErrors(false)
    setCuit('')
    setRazonSocial('')
    setNombreFantasia('')
    setCondicionIva('Responsable Inscripto')
    setTelefono('')
    setEmail('')
    setDireccionFiscal('')
    setZona('Norte')
    setGoogleMapsLink('')
    setIsEntregaIgualFiscal(true)
    setDireccionEntrega('')
    setReferenciasEntrega('')
    setListaPrecios('')
    setCondicionVenta('Contado')
    setLimiteCredito(0)
    setVendedor('Usuario de Demostracion')
    setCategoria('Empresa / PyME')
    setNotas('')
    setIsActive(true)
  }

  // Precarga los campos que persiste ClientAccount al abrir el modal en modo edicion.
  useEffect(() => {
    if (isOpen) {
      if (client) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setActiveTab('general')
        setShowErrors(false)
        setCuit(client.cuit)
        setRazonSocial(client.clientName)
        setTelefono(client.phone)
        setDireccionFiscal(client.address)
        setZona(client.zone)
        setVendedor(client.sellerName)
        setLimiteCredito(moneyToNumber(client.creditLimit))
        // Tanda 12 (hallazgo propio): faltaban en el precargado de
        // edicion, ademas de faltar en buildClientInput — los dos
        // huecos del mismo bug (el modal editaba un cliente real y
        // mostraba los defaults de un cliente nuevo en esta tab).
        setListaPrecios(client.priceListId)
        setCondicionVenta(client.saleCondition)
        // Tanda 16 (PENDIENTES.md item 15): mismos dos huecos que
        // arriba, para los otros 10 campos que buildClientInput
        // tampoco incluia.
        setNombreFantasia(client.tradeName)
        setCondicionIva(client.ivaCondition)
        setEmail(client.email)
        setGoogleMapsLink(client.googleMapsLink)
        setIsEntregaIgualFiscal(client.deliveryAddressSameAsFiscal)
        setDireccionEntrega(client.deliveryAddress)
        setReferenciasEntrega(client.deliveryReferences)
        setCategoria(client.businessCategory)
        setNotas(client.notes)
        setIsActive(client.isActive)
      } else {
        resetForm()
      }
    }
  }, [isOpen, client])

  // El error de carga se avisa una sola vez, no en cada render.
  useEffect(() => {
    if (priceListsError) toast.error('No se pudo cargar el listado de listas de precios.')
  }, [priceListsError])

  const validateAndClose = () => {
    if (!listaPrecios) {
      toast.error('Elegi una lista de precios (todavia no se cargaron).')
      setActiveTab('comercial')
      return false
    }
    if (!cuit || !razonSocial || cuit === '30-11111111-1') {
      setShowErrors(true)
      setActiveTab('general')
      return false
    }
    return true
  }

  const buildClientInput = (): ClientFormInput => ({
    clientName: razonSocial,
    cuit,
    address: direccionFiscal,
    phone: telefono,
    zone: zona,
    sellerName: vendedor,
    // BE-3: el formulario trabaja en pesos; el dominio y el wire, en Money.
    creditLimit: moneyFromNumber(limiteCredito, 'ARS'),
    // Tanda 12 (hallazgo propio): listaPrecios/condicionVenta se
    // cargaban en ClientCommercialTab pero nunca llegaban a este
    // objeto — el usuario los completaba y el modal los descartaba en
    // silencio al guardar. Conectados ahora de punta a punta (ver
    // ClientFormInput/ClientAccount/ClientAccountDTO).
    priceListId: listaPrecios,
    saleCondition: condicionVenta,
    // Tanda 16 (PENDIENTES.md item 15): los otros 10 campos "fantasma"
    // de ClientGeneralTab/ClientLogisticsTab/ClientSettingsTab, mismo
    // criterio que priceList/saleCondition arriba — conectados de
    // punta a punta en vez de quitados del formulario, porque ya
    // tenian UI real y funcional (ver ClientAccount en
    // shared/types/client.types.ts para el razonamiento completo).
    tradeName: nombreFantasia,
    ivaCondition: condicionIva,
    email,
    googleMapsLink,
    deliveryAddressSameAsFiscal: isEntregaIgualFiscal,
    deliveryAddress: direccionEntrega,
    deliveryReferences: referenciasEntrega,
    businessCategory: categoria,
    notes: notas,
    isActive,
  })

  const handleSave = async () => {
    if (!validateAndClose()) return
    if (!onSave) {
      onClose()
      resetForm()
      return
    }
    setIsSubmitting(true)
    try {
      await onSave(buildClientInput(), client?.id)
      toast.success(client ? 'Cliente actualizado correctamente.' : 'Cliente creado correctamente.')
      onClose()
      resetForm()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar el cliente.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSaveAndOrder = async () => {
    if (!validateAndClose()) return
    if (!onSave) {
      onClose()
      resetForm()
      toast.success('Simulando apertura del Nuevo Pedido para el cliente recién creado.')
      return
    }
    setIsSubmitting(true)
    try {
      await onSave(buildClientInput(), client?.id)
      onClose()
      resetForm()
      toast.success('Cliente guardado. Simulando apertura del Nuevo Pedido...')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar el cliente.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleClose = () => {
    resetForm()
    onClose()
  }

  const footer = (
    <div className="client-modal-footer">
      <button
        className="client-modal-btn client-modal-btn--outline"
        onClick={handleClose}
        disabled={isSubmitting}
      >
        Cancelar
      </button>
      <button
        className="client-modal-btn client-modal-btn--primary"
        onClick={handleSave}
        disabled={isSubmitting}
      >
        {isSubmitting ? 'Guardando...' : 'Guardar'}
      </button>
      {ENABLED_MODULES.orders && (
        <button
          className="client-modal-btn client-modal-btn--special"
          onClick={handleSaveAndOrder}
          disabled={isSubmitting}
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Guardar y Nuevo Pedido
        </button>
      )}
    </div>
  )

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={client ? 'Editar Cliente' : 'Nuevo Cliente'}
      size="xl"
      footer={footer}
    >
      <div className="client-tabs" style={{ marginTop: 0, marginBottom: '1.5rem' }}>
        <button
          className={`client-tab ${activeTab === 'general' ? 'active' : ''}`}
          onClick={() => setActiveTab('general')}
        >
          Informacion General
        </button>
        {ENABLED_MODULES.orders && (
          <button
            className={`client-tab ${activeTab === 'logistica' ? 'active' : ''}`}
            onClick={() => setActiveTab('logistica')}
          >
            Logistica y Ubicacion
          </button>
        )}
        <button
          className={`client-tab ${activeTab === 'comercial' ? 'active' : ''}`}
          onClick={() => setActiveTab('comercial')}
        >
          {ENABLED_MODULES.orders ? 'Configuracion Comercial' : 'Facturacion y Comercial'}
        </button>
        <button
          className={`client-tab ${activeTab === 'ajustes' ? 'active' : ''}`}
          onClick={() => setActiveTab('ajustes')}
        >
          Segmentacion y Notas
        </button>
      </div>

      <div className="create-client-content">
        {activeTab === 'general' && (
          <ClientGeneralTab
            cuit={cuit}
            setCuit={setCuit}
            razonSocial={razonSocial}
            setRazonSocial={setRazonSocial}
            nombreFantasia={nombreFantasia}
            setNombreFantasia={setNombreFantasia}
            condicionIva={condicionIva}
            setCondicionIva={setCondicionIva}
            telefono={telefono}
            setTelefono={setTelefono}
            email={email}
            setEmail={setEmail}
            showErrors={showErrors}
          />
        )}
        {activeTab === 'logistica' && (
          <ClientLogisticsTab
            direccionFiscal={direccionFiscal}
            setDireccionFiscal={setDireccionFiscal}
            zona={zona}
            setZona={setZona}
            googleMapsLink={googleMapsLink}
            setGoogleMapsLink={setGoogleMapsLink}
            isEntregaIgualFiscal={isEntregaIgualFiscal}
            setIsEntregaIgualFiscal={setIsEntregaIgualFiscal}
            direccionEntrega={direccionEntrega}
            setDireccionEntrega={setDireccionEntrega}
            referenciasEntrega={referenciasEntrega}
            setReferenciasEntrega={setReferenciasEntrega}
          />
        )}
        {activeTab === 'comercial' && (
          <ClientCommercialTab
            priceLists={priceLists}
            listaPrecios={listaPrecios}
            setListaPrecios={setListaPrecios}
            condicionVenta={condicionVenta}
            setCondicionVenta={setCondicionVenta}
            limiteCredito={limiteCredito}
            setLimiteCredito={setLimiteCredito}
            vendedor={vendedor}
            setVendedor={setVendedor}
            direccionFiscal={direccionFiscal}
            setDireccionFiscal={setDireccionFiscal}
          />
        )}
        {activeTab === 'ajustes' && (
          <ClientSettingsTab
            categoria={categoria}
            setCategoria={setCategoria}
            notas={notas}
            setNotas={setNotas}
            isActive={isActive}
            setIsActive={setIsActive}
          />
        )}
      </div>
    </Modal>
  )
}
