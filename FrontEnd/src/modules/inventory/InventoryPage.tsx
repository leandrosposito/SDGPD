import { useEffect, useState, type FC } from 'react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import type { InventoryItem } from '@/shared/types/inventory.types'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { usePermission } from '@/shared/auth/usePermission'
import { useCachedQuery, CACHE_STALE_TIME } from '@/shared/hooks/useCachedQuery'
import { cachedQueryKey } from '@/shared/api/queryKeys'
import { Tabs, type TabItem } from '@/shared/components/ui/Tabs'
import { Badge } from '@/shared/components/ui/Badge'
import { SkeletonTable } from '@/shared/components/ui/SkeletonLoader'
import { ProductFormModal } from './components/ProductFormModal'
import { PurchaseEntryModal } from './components/PurchaseEntryModal'
import { ProductLotsPanel } from './components/ProductLotsPanel'
import { TabStockCurrent } from './components/TabStockCurrent'
import { TabLowStock } from './components/TabLowStock'
import { TabMovements } from './components/TabMovements'
import { TabPurchases } from './components/TabPurchases'
import { TabAdjustments } from './components/TabAdjustments'
import { TabCategories } from './components/TabCategories'
import { TabPriceLists } from './components/TabPriceLists'
import { TabProductHistory } from './components/TabProductHistory'
import { TabImportExport } from './components/TabImportExport'
import {
  fetchProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getProductById,
} from '@/shared/api/products/products.service'
import { isHttpService } from '@/shared/api/httpClient'
import { fetchSuppliers } from '@/modules/suppliers/api/suppliers.service'
import {
  productFormValuesToServiceInput,
  type ProductFormValues,
} from './components/ProductFormModal.schema'
import './InventoryPage.css'

// ============================================================
// InventoryPage — Inventario Avanzado y Compras
// El maestro de Productos (RF-PRD-001) vive en la pestaña "Stock Actual"
// (TabStockCurrent + ProductFormModal); el resto de las pestañas
// corresponde a RF-INV-001/RF-CAT-001/RF-PRI-001 y no se modifica aca.
//
// Stock multi-sucursal (E1, DECISIONES_TECNICAS.md): el catalogo
// (`products`) es de EMPRESA, no de sucursal (Tanda 2.5, decision
// cerrada: el producto existe independientemente de donde haya stock).
// El stock (para TabStockCurrent) SI es por sucursal.
//
// Tanda 3e: TabStockCurrent ya no recibe `data` por props — se
// autoconsulta con usePagedQuery + products.service#getStockedProductsPage
// (mismo patron que TabLowStock, que ya se autoconsultaba desde antes).
// El padre dejo de cargar/repartir `stockedProducts` y la busqueda de
// Stock Actual (ambas viven ahora dentro de TabStockCurrent).
//
// Cache (Tanda 2.5, useCachedQuery — ver RELEVAMIENTO_CACHE.md y
// DECISIONES_TECNICAS.md): catalogo de productos y lista de proveedores
// usan queryName 'products'/'suppliers-list' — el MISMO queryName que
// usan ComprasPage y CreateOrderModal, asi que los 3 comparten una sola
// entrada de cache (dedupe entre modulos, no 3 fetches independientes).
// products.service ahora vive en shared/api/products/ (Tanda 3e, ver
// DECISIONES_TECNICAS.md): es un dominio transversal, no exclusivo de
// este modulo.
//
// Tanda 3g: TabMovements y TabProductHistory tambien pasan a
// autoconsultarse (usePagedQuery + modules/inventory/api/movements y
// modules/inventory/api/product-history — dominios EXCLUSIVOS de este
// modulo, a diferencia de products). El padre dejo de repartirles
// `data` por props.
//
// Tanda 3f (cierra la ultima tanda de migracion pendiente, ver
// AUDIT_2026-09-07_conexion-export-3fg.md): TabPurchases tambien pasa a
// autoconsultarse (usePagedQuery + modules/inventory/api/purchase-suggestions),
// asi que este archivo ya NO importa INVENTORY_MOCK_DATA para nada —
// los 4 dominios de inventory (products via shared/api/, movements,
// product-history, purchase-suggestions) se leen todos desde su propio
// service.
// ============================================================

// BE-1b: USER_ROLE (un 'ADMIN' fijo) desaparecio. Los botones se ocultan por
// permiso de la sesion (usePermission): crear (Registrar Compra, Nuevo
// Producto) y editar (Editar en el stock). Solo oculta: la autorizacion
// la hace el servidor.
export const InventoryPage: FC = () => {
  const canCreate = usePermission('inventory', 'crear')
  const canEdit = usePermission('inventory', 'editar')
  const roleName = useSessionStore(s => s.session?.role.name)
  const [activeTab, setActiveTab] = useState<string>('stock')
  const [isProductModalOpen, setIsProductModalOpen] = useState(false)
  const [isPurchaseEntryModalOpen, setIsPurchaseEntryModalOpen] = useState(false)
  const [isLotsPanelOpen, setIsLotsPanelOpen] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<InventoryItem | null>(null)

  const session = useSessionStore(s => s.session)
  const activeBranchId = useSessionStore(s => s.activeBranchId)
  const activeBranchName = session?.branches.find(b => b.id === activeBranchId)?.name ?? ''
  const queryClient = useQueryClient()
  const empresaId = session?.company.id

  // Catalogo de productos (empresa, no sucursal) — queryName 'products',
  // compartido con ComprasPage/CreateOrderModal (dedupe real entre los 3).
  const { data: productsData, error: productsError } = useCachedQuery(
    'products',
    undefined,
    signal => fetchProducts(empresaId ?? '', signal),
    {
      staleTime: CACHE_STALE_TIME.CATALOG,
    }
  )
  const products = productsData ?? []

  useEffect(() => {
    if (productsError) toast.error('No se pudo cargar el listado de productos.')
  }, [productsError])

  // Lista completa de proveedores (empresa) — queryName 'suppliers-list',
  // compartido con ComprasPage. Distinto de fetchSuppliersPage
  // (SuppliersPage, paginado, ya cacheado por usePagedQuery/Tanda 2).
  const { data: suppliersData, error: suppliersError } = useCachedQuery(
    'suppliers-list',
    undefined,
    signal => fetchSuppliers(empresaId ?? '', signal),
    { staleTime: CACHE_STALE_TIME.CATALOG, enabled: Boolean(empresaId) }
  )
  const suppliers = suppliersData ?? []

  useEffect(() => {
    if (suppliersError) toast.error('No se pudo cargar el listado de proveedores.')
  }, [suppliersError])

  const handleOpenLotsPanel = (product: InventoryItem) => {
    setSelectedProduct(product)
    setIsLotsPanelOpen(true)
  }

  const handleOpenProductModal = (product: InventoryItem | null = null) => {
    setSelectedProduct(product)
    setIsProductModalOpen(true)
  }

  // Con 'stock' por http la fila de Stock Actual no trae proveedor, precio de venta ni alicuota
  // (StockItem solo trae lo de la fila): para editar se pide el producto completo.
  const handleEditProduct = async (row: InventoryItem) => {
    if (!isHttpService('stock')) {
      handleOpenProductModal(row)
      return
    }
    try {
      const full = await getProductById(empresaId ?? '', row.id)
      if (!full) {
        toast.error('El producto ya no existe.')
        return
      }
      handleOpenProductModal(full)
    } catch {
      toast.error('No se pudo cargar el producto para editarlo.')
    }
  }

  // Invalidacion por mutacion (Tanda 2.5, tabla completa en
  // DECISIONES_TECNICAS.md, actualizada en Tanda 3e): crear/editar/
  // borrar un producto invalida el catalogo de productos (useCachedQuery,
  // sin cambios de esta tanda) y los DOS listados paginados que dependen
  // del join catalogo x stock — quirurgica por prefijo de key, nunca
  // toca 'suppliers-list' ni 'clients' ni ningun otro dato.
  function invalidateProductCaches() {
    if (!empresaId) return
    void queryClient.invalidateQueries({
      queryKey: cachedQueryKey({ queryName: 'products', empresaId }),
    })
    // BE-3: los selectores de producto (alta de pedido y de OC) buscan server-side.
    void queryClient.invalidateQueries({
      queryKey: cachedQueryKey({ queryName: 'products-search', empresaId }),
    })
    // Stock Actual (Tanda 3e: paso de useCachedQuery 'stock-by-branch' a
    // usePagedQuery#getStockedProductsPage) — se invalida por el mismo
    // prefijo [queryName, empresaId] que ya usa TabPurchases para
    // invalidar Compras (ver DECISIONES_TECNICAS.md): alcanza TODAS las
    // sucursales/paginas/busquedas de este listado, el producto puede
    // tener stock en mas de una sucursal.
    void queryClient.invalidateQueries({ queryKey: ['paged', 'getStockedProductsPage', empresaId] })
    // Bajo Stock Minimo: ya vivia en su propio usePagedQuery desde antes
    // de esta tanda, pero la invalidacion de 'stock-by-branch' NUNCA lo
    // alcanzaba (era una key de useCachedQuery distinta) — se agrega
    // aca explicitamente para que un alta/edicion/baja de producto se
    // refleje ahi sin depender del staleTime por defecto (30s,
    // queryClient.ts) si el usuario cambia de tab antes.
    void queryClient.invalidateQueries({ queryKey: ['paged', 'getLowStockPage', empresaId] })
    // Lotes del panel (BE-4: por sucursal; en mock, los del producto).
    void queryClient.invalidateQueries({
      queryKey: cachedQueryKey({ queryName: 'product-lots', empresaId }),
    })
  }

  // RF-PRD-001: Alta / Modificacion de producto contra el service
  // (persiste en memoria durante la sesion, ver shared/api/products/products.service.ts).
  const handleSaveProduct = async (values: ProductFormValues, productId?: string) => {
    if (!empresaId) throw new Error('Todavia no hay una sesion activa.')
    if (productId) {
      // BE-3: la version que leyo la lista (409 version-conflict si cambio). Solo la usa http.
      const version = products.find(p => p.id === productId)?.version
      const updated = await updateProduct(
        empresaId,
        productId,
        productFormValuesToServiceInput(values),
        version
      )
      invalidateProductCaches()
      return updated
    }
    const created = await createProduct(empresaId, productFormValuesToServiceInput(values))
    invalidateProductCaches()
    return created
  }

  // RF-PRD-001: Baja de producto (ABM completo — antes el boton "Eliminar" solo cerraba el modal).
  // Tanda 12: deleteProduct pasa a baja LOGICA (estado inactive, sin
  // borrar del store) — ver el comentario completo en
  // shared/api/products/products.service.ts#deleteProduct.
  const handleDeleteProduct = async (productId: string) => {
    if (!empresaId) throw new Error('Todavia no hay una sesion activa.')
    await deleteProduct(empresaId, productId, products.find(p => p.id === productId)?.version)
    invalidateProductCaches()
  }

  const tabs: TabItem[] = [
    {
      id: 'stock',
      label: 'Stock Actual',
      // TabStockCurrent se autoconsulta (paginado, Tanda 3e): solo hace
      // falta el gate de "todavia no hay sucursal activa", mismo
      // criterio que TabLowStock.
      content: !activeBranchId ? (
        <SkeletonTable rows={5} cols={9} />
      ) : (
        <TabStockCurrent
          branchId={activeBranchId}
          branchName={activeBranchName}
          onOpenLots={handleOpenLotsPanel}
          onEditProduct={handleEditProduct}
          canEdit={canEdit}
        />
      ),
    },
    {
      id: 'low-stock',
      label: 'Bajo Stock Minimo',
      // TabLowStock se autoconsulta (paginado): solo hace falta el gate
      // de "todavia no hay sucursal activa" (sesion cargando), no
      // isLoadingStock — ese estado es interno del propio componente.
      content: !activeBranchId ? (
        <SkeletonTable rows={5} cols={6} />
      ) : (
        <TabLowStock branchId={activeBranchId} branchName={activeBranchName} />
      ),
    },
    {
      id: 'movements',
      label: 'Movimientos',
      // TabMovements se autoconsulta (paginado, Tanda 3g): mismo gate
      // que TabStockCurrent/TabLowStock.
      content: !activeBranchId ? (
        <SkeletonTable rows={5} cols={7} />
      ) : (
        <TabMovements branchId={activeBranchId} branchName={activeBranchName} />
      ),
    },
    {
      id: 'purchases',
      label: 'Reposicion',
      // TabPurchases se autoconsulta (paginado, Tanda 3f): mismo gate
      // que TabStockCurrent/TabLowStock/TabMovements.
      content: !activeBranchId ? (
        <SkeletonTable rows={3} cols={6} />
      ) : (
        <TabPurchases
          branchName={activeBranchName}
          branchId={activeBranchId}
          products={products}
          suppliers={suppliers}
        />
      ),
    },
    {
      id: 'adjustments',
      label: 'Ajustes de Stock',
      content: !activeBranchId ? (
        <SkeletonTable rows={3} cols={4} />
      ) : (
        <TabAdjustments branchId={activeBranchId} branchName={activeBranchName} canEdit={canEdit} />
      ),
    },
    {
      id: 'categories',
      label: 'Categorias',
      content: <TabCategories />,
    },
    {
      id: 'pricelists',
      label: 'Listas de Precios',
      content: <TabPriceLists />,
    },
    {
      id: 'history',
      label: 'Historial del Producto',
      // TabProductHistory se autoconsulta (paginado, Tanda 3g): mismo
      // gate que TabStockCurrent/TabLowStock.
      content: !activeBranchId ? (
        <SkeletonTable rows={5} cols={6} />
      ) : (
        <TabProductHistory branchId={activeBranchId} branchName={activeBranchName} />
      ),
    },
    {
      id: 'importexport',
      label: 'Importar / Exportar',
      content: <TabImportExport />,
    },
  ]

  return (
    <div className="inventory-page page-enter">
      <header className="page-header">
        <div>
          <div className="page-header__title-group">
            <h2 className="page-header__title">Inventario y Compras</h2>
            {roleName && <Badge label={`Rol: ${roleName}`} variant="accent" />}
          </div>
          <p className="page-header__subtitle">Control de stock, movimientos y reposicion</p>
        </div>
        <div
          className="inventory-page__header-actions"
          style={{ display: 'flex', gap: 'var(--space-3)' }}
        >
          {canCreate && (
            <button
              className="client-modal-btn client-modal-btn--outline"
              onClick={() => setIsPurchaseEntryModalOpen(true)}
            >
              Registrar Compra
            </button>
          )}
          {canCreate && (
            <button
              className="client-modal-btn client-modal-btn--primary"
              onClick={() => handleOpenProductModal()}
            >
              Nuevo Producto
            </button>
          )}
        </div>
      </header>

      <div className="inventory-page__content">
        <Tabs tabs={tabs} activeTabId={activeTab} onChange={setActiveTab} />
      </div>

      <ProductFormModal
        isOpen={isProductModalOpen}
        onClose={() => setIsProductModalOpen(false)}
        product={selectedProduct}
        existingProducts={products}
        suppliers={suppliers}
        onSave={handleSaveProduct}
        onDelete={handleDeleteProduct}
      />

      <PurchaseEntryModal
        isOpen={isPurchaseEntryModalOpen}
        onClose={() => setIsPurchaseEntryModalOpen(false)}
      />

      {activeBranchId && (
        <ProductLotsPanel
          isOpen={isLotsPanelOpen}
          onClose={() => setIsLotsPanelOpen(false)}
          product={selectedProduct}
          branchId={activeBranchId}
        />
      )}
    </div>
  )
}
