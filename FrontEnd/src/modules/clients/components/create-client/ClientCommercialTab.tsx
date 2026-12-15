import { type FC } from 'react'
import type { PriceList } from '@/shared/types/priceList.types'
import { ENABLED_MODULES } from '@/shared/config/modulesConfig'

interface ClientCommercialTabProps {
  // BE-3: la lista de precios es una entidad de la empresa; el valor es su id.
  priceLists: PriceList[]
  listaPrecios: string
  setListaPrecios: (val: string) => void
  condicionVenta: string
  setCondicionVenta: (val: string) => void
  limiteCredito: number
  setLimiteCredito: (val: number) => void
  vendedor: string
  setVendedor: (val: string) => void
  direccionFiscal?: string
  setDireccionFiscal?: (val: string) => void
}

export const ClientCommercialTab: FC<ClientCommercialTabProps> = ({
  priceLists,
  listaPrecios,
  setListaPrecios,
  condicionVenta,
  setCondicionVenta,
  limiteCredito,
  setLimiteCredito,
  vendedor,
  setVendedor,
  direccionFiscal = '',
  setDireccionFiscal,
}) => {
  return (
    <div className="client-form-grid">
      {!ENABLED_MODULES.orders && setDireccionFiscal && (
        <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="client-form-label">Domicilio Fiscal / Ciudad</label>
          <input
            type="text"
            className="client-form-input"
            placeholder="Calle, Numero, Ciudad / Provincia"
            value={direccionFiscal}
            onChange={e => setDireccionFiscal(e.target.value)}
          />
        </div>
      )}

      {ENABLED_MODULES.orders && (
        <div className="client-form-group">
          <label className="client-form-label">Lista de Precios</label>
          <select
            className="client-form-select"
            value={listaPrecios}
            onChange={e => setListaPrecios(e.target.value)}
          >
            {priceLists.map(list => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="client-form-group">
        <label className="client-form-label">
          {ENABLED_MODULES.orders ? 'Condicion de Venta' : 'Condicion de Pago Habitual'}
        </label>
        <select
          className="client-form-select"
          value={condicionVenta}
          onChange={e => setCondicionVenta(e.target.value)}
        >
          <option value="Contado">Transferencia / Contado</option>
          <option value="50% Anticipo / 50% Entrega">50% Anticipo / 50% Entrega</option>
          <option value="Cuenta Corriente">Por Hitos / Mensual</option>
          <option value="Cheque">Otro Acuerdo</option>
        </select>
      </div>

      <div className="client-form-group">
        <label className="client-form-label">
          {ENABLED_MODULES.orders ? 'Limite de Credito ($)' : 'Presupuesto Base de Referencia ($)'}
        </label>
        <input
          type="number"
          className="client-form-input text-right"
          placeholder="0.00"
          value={limiteCredito}
          onChange={e => setLimiteCredito(Number(e.target.value))}
        />
      </div>

      <div className="client-form-group">
        <label className="client-form-label">Responsable Comercial</label>
        <select
          className="client-form-select"
          value={vendedor}
          onChange={e => setVendedor(e.target.value)}
        >
          <option value="Usuario de Demostracion">Usuario de Demostracion</option>
          <option value="Equipo INNOV">Equipo INNOV</option>
          <option value="Sin Asignar">Sin Asignar</option>
        </select>
      </div>
    </div>
  )
}
