# Plan de conexión de BE-4 (stock, lotes, kardex, ajustes, reposición) y BE-5 (pedidos)

> **EJECUTADO el 2026-11-25** (rama `avance-be4`, sin commit). El plan de abajo se escribió antes de tener el backend; esta sección dice qué se hizo y en qué difiere. **Todo corre detrás de `VITE_HTTP_SERVICES`** (`stock`, `replenishment`, `orders`) y **por defecto sigue en mock**: no se pudo probar nada contra un backend real porque `sdgpd` todavía no está migrado (BE-4/BE-5 solo pasaron contra `sdgpd_test`).
>
> **Servicios nuevos o cambiados** (ver `GUIA_CODIGO.md`): `shared/api/stock/{stock.wire,stock.http,stock-adjustments.service}.ts`, `shared/api/replenishment/replenishment.service.ts`, `modules/orders/api/orders.wire.ts`, y las ramas http de `products.service` (Stock Actual, Bajo Stock, exportaciones, `getProductById`, `getProductLots`), `movements.service`, `purchase-suggestions.service` y `orders.service` (lista, detalle, alta, cancelación).
>
> **Conectado:** Stock Actual y Bajo Stock Mínimo (`GET /stock`, con los agregados del servidor y el valor por moneda), lotes por sucursal (`GET /stock/lots`, cierra PENDIENTES #9), kardex (`GET /stock/movements`), ajustes (`POST /stock/adjustments`, la pantalla "Ajustes de Stock" ya funciona), reposición (`/replenishment-requests`: se borró `useReplenishmentStore`; la fila de Bajo Stock sale de `openReplenishmentRequestId` y se puede cancelar la solicitud), sugerencias de compra (`GET /stock/purchase-suggestions`, C4), y pedidos (`GET/POST /orders`, cancelación). `serviceModes.ts` exige `auth` y las dependencias por id (A1): `stock` necesita `products`; `replenishment`, `stock`; `orders`, `products`, `clients`, `price-lists` y `stock`.
>
> **Supuestos adoptados (revisables):** A1 sí; A2 `stock` de la fila = `available` (`physical` y `reserved` viajan en la fila); A3 un movimiento sin cambio de físico, reservado, tránsito de devolución ni cuarentena se oculta; **A4 NO como decía el plan:** en vez de "cargar más" por cursor, `movements.service` **emula la paginación numerada** guardando el cursor de cada página vista (la página N recorre desde la última conocida; `total` = lo visto + 1 si hay más). Es la desviación a revisar; evita tocar la tabla y el hook, pero cada salto a una página lejana cuesta N requests y el orden por producto o cantidad no existe en el servidor (la tabla lo ignora por http).
>
> **Pedidos:** el alta manda `clientId`, `branchId` (la sucursal activa), `priceListId`, `paymentMethod`, `source: 'manual'`, `deliveryAddress` si se cargó, `notes` y `lines[{productId, quantity, unitDiscount}]`, **nunca precios ni totales**; la vista previa del modal usa `computeOrderLine`/`computeOrderTotals` (IVA por línea con la alícuota del producto; antes era `* 0.21` fijo). Con `orders` por http no hay "Pasar a Preparando" (el estado legado lo derivan las entregas, BE-6); los filtros de vendedor y forma de pago no existen en el contrato y no se aplican; los agregados de las tarjetas llegaron después (C6) y están conectados.
>
> **C6 y BE-6 (2026-11-25, segunda tanda):** las tarjetas de Pedidos por http usan los `aggregates` de `GET /orders` (conteos y facturación de hoy por moneda, `orderAggregatesFromWire`); las líneas del pedido traen `pendingToDispatch` y `pendingToDeliver` (el detalle muestra "Pendiente" y, por http, "Por despachar"). **Entregas (`deliveries` en `VITE_HTTP_SERVICES`, exige `orders` y `motivos`):** `modules/logistics/services/deliveries.{wire,http}.ts` y ramas http en `deliveries.{queries,transitions,fulfillment,lookups}.ts`. Conectado: `GET /deliveries` (lista, detalle, por pedido, por ids), alta (`POST /deliveries`: `orderId`, `branchId`, `date`, `estimatedWindow`, `priority`; sin `lines` = todo el pendiente), despachar y cancelar (`POST …/dispatch|cancel`, con la `version` leída), reprogramar (solo desde CREADO), registrar (`POST …/register`: una línea por línea de la entrega con entregada + rechazada = despachada exacto; crea el remito REM-), `GET /delivery-notes` y **confirmar la devolución** (`POST /delivery-notes/{id}/confirm-return`, acción de depósito con `ConfirmReturnModal`: recibido a stock o cuarentena y faltante, en partes). **Las transiciones permitidas vienen del servidor** (`{transition, allowed, reasonCode}`): la UI solo traduce el `reasonCode` a texto (`describeTransitionReason`); no deduce reglas. Con `deliveries` por http no hay cancelar ni reprogramar desde la calle (EN_TRANSITO, hasta BE-7). **Límites y no verificado:** el contrato de entregas **no trae el cobro** (la columna "Cobro" y "Efectivo en la calle" muestran "—"), **no trae agregados** (contadores por estado y KPIs de Logística en "—": pedido C7), ni zona ni monto a cobrar en el alta (esos campos no se piden por http); los ids de evidencia se reemplazan por UUID propios (el contrato exige UUID y la UI sube a un mock; con BE-7, `files.ts`, hay que pasar a `POST /uploads`); `tripId`/`stopId` de la entrega no se mapean (los viajes siguen en mock). Todo sin probar contra un backend real: `deliveries.http.ts` (todos los caminos y la traducción de errores `over-delivery`, `evidence-required`, `over-return`, `insufficient-stock`, `order-locked`), el flujo de `version` al despachar/cancelar/reprogramar/registrar (se lee la entrega y se manda su versión), la confirmación de devolución contra stock real, el modo mixto con viajes en mock. En mock se verificó en Chrome registrar con rechazo que vuelve y confirmar la devolución; `be-6.smoke.mjs` cubre el wire y el mock.
>
> **Pedidos de contrato abiertos:** C3 (export por job, BE-10; mientras tanto las exportaciones recorren las páginas en el cliente, deuda de la regla 3.3) y **C7: `aggregates` en `GET /deliveries`** (conteo por estado, total y cobros pendientes). C6 (agregados de pedidos) ya está resuelto y conectado; además piden el cobro de la entrega (`collectionAmount`) o decidir que sale de la factura. Menores: `GET /stock` no filtra por `productId` (se busca por SKU y se confirma el id); el detalle de la fila de stock no trae proveedor, precio ni alícuota (la edición pide el producto con `getProductById`).
>
> **No verificado contra un backend real (todo lo anterior):** los caminos http completos; los códigos de error de negocio (`insufficient-stock`, `replenishment-already-requested`, `negative-stock`, `invalid-lot`, `order-locked`…) y su traducción a mensajes; el flujo de `version` al cancelar un pedido (se lee el pedido y se manda su versión) y al cancelar una solicitud de reposición (se lee la lista filtrada); la reserva de stock al confirmar un pedido y su liberación al cancelar; el comportamiento de los ids con productos de mock mezclados (por eso la dependencia A1); la paginación de kardex por cursor emulada; las exportaciones armadas en el cliente; el modo mixto (`stock` http con Compras/Entregas en mock). **En mock** se verificó en Chrome: Stock Actual, lotes, solicitar y cancelar reposición, ajuste y alta de pedido (total `$ 2.286,90`, igual que antes). El mock de ajustes **no escribe en el kardex** del mock.

---

## Plan original

**Escrito el 2026-11-25** contra los borradores (sin commitear) `packages/contracts/src/stock.ts` y `replenishment.ts`, y contra el frontend de la rama `avance-be4`. Es un plan, no código: los contratos pueden cambiar hasta que el backend cierre BE-4. Antes de ejecutar, releer ambos archivos y este plan contra ellos. No hay backend de stock todavía (`BackEnd/src` no tiene controller de stock ni de reposición).

## 1. Qué endpoints cubre el contrato y qué pantalla los usa

| Endpoint (borrador) | Pantalla / función del front hoy | Service a tocar |
|---|---|---|
| `GET /stock?branchId&search&category&productStatus&inStockOnly&lowStockOnly` (offset, orden `name/sku/category/physical/available`) | Stock Actual (`TabStockCurrent`) y Bajo Stock Mínimo (`TabLowStock`) | `shared/api/products/products.service.ts`: `getStockedProductsPage`, `getLowStockPage`, `exportStockedProducts`, `exportLowStock`, `getStockForBranch` |
| `PUT /stock/min-stock` (`{branchId, productId, minStock, version\|null}`) | no hay UI hoy (el mínimo vive en el seed) | nuevo `setMinStock` en `products.service.ts`; sin pantalla, ver §4 |
| `GET /stock/lots?branchId&productId` | `ProductLotsPanel` (hoy lee `InventoryItem.lots`, embebido, ver PENDIENTES #9 y #13) | nuevo `getStockLots` |
| `GET /stock/movements` (cursor, `occurredAt desc`) | `TabMovements` | `modules/inventory/api/movements/movements.service.ts` |
| `POST /stock/adjustments`, `GET /stock/adjustments` | `TabAdjustments` (UI sin handler, PENDIENTES #10) y `StockAdjustmentModal` (huérfano, #11) | nuevo `modules/inventory/api/adjustments/` |
| `POST /replenishment-requests`, `GET`, `POST /{id}/cancel` | botón "Solicitar reposición" de `TabLowStock` + `useReplenishmentStore` | nuevo `modules/inventory/api/replenishment/`; el store se retira |

Sin contrato de BE-4: **Historial de producto** (`ProductHistoryEvent`, `TabProductHistory`) y **Sugerencias de compra** (`PurchaseSuggestion`, `TabPurchases`: `suggestedQuantity`, `estimatedCost`). Siguen en mock hasta que se definan (ver §5).

## 2. `CONNECTABLE_SERVICES` y modo mixto

`shared/api/serviceModes.ts`: agregar `'stock'` y `'replenishment'`, y exigirles `auth` igual que `products` (el comentario de cabecera y el chequeo de dependencias de `parseHttpServices` hay que ampliarlos). Hay que sumar los casos a `scripts/smoke/be-1b.smoke.mjs` si ese smoke enumera los servicios válidos, y un `be-4.smoke.mjs` nuevo con el patrón de `be-3.smoke.mjs`.

Regla de modo mixto que hay que decidir (ver pregunta abierta A1): `stock` por http exige `products` por http, porque el contrato es por UUID de producto y los ids del mock (`inv-001`) no son UUID válidos (ya pasa con `getProductStatusByIds`, que trata el 400 como "no existe").

## 3. Diferencias entre los tipos del contrato y los del front

**Saldo (`StockItem` vs `StockedInventoryItem = InventoryItem & ProductStock`)**
- Contrato: `physical`, `reserved`, `available`, `inReturnTransit`, `quarantine`, `minStock`, `isLowStock`, `balanceVersion`, `openReplenishmentRequestId`, más `sku/name/category/unitOfMeasure/productStatus`. Front: `stock` y `minStock`. Mapeo: `stock = available` o `physical`; hay que decidir cuál (pregunta A2). Hoy "Stock Actual" muestra una sola cifra. `reserved` es siempre 0 hasta BE-5.
- `StockItem` no trae los campos de catálogo que `InventoryItem` exige (`barcode`, `supplierId`, `cost`, `price`, `taxRateBp`, `lots`). `StockedInventoryItem` tiene que pasar a ser un tipo propio (`StockedProductRow`) o la tabla debe resolver el costo por otro camino. `TabStockCurrent` usa `cost` para el valor del inventario y `ProductLotsPanel` se abre con el objeto `InventoryItem` completo.
- `balanceVersion` es nuevo: hay que guardarlo en la fila para `setMinStock`.
- `openReplenishmentRequestId` reemplaza al estado en memoria: el botón de `TabLowStock` se deshabilita si no es `null`.

**Agregados.** `stockPageSchema = offsetPageSchema(stockItemSchema)` **sin tipo de `aggregates`** (el parámetro por defecto es `z.never()`). El front exige `StockAggregates` (`totalProducts`, `lowStock`, `outOfStock`, `totalValue`) calculados server-side (regla 3.2). Hoy habría que sumarlos en el cliente o dejar los KPI en 0. **Pedido de contrato C1.**

**Valor del inventario.** `totalValue` necesita `cost` por producto y el contrato de stock no lo trae. **Pedido C1** (que el servidor calcule `totalValue`).

**Kardex (`InventoryMovement` contrato vs front)**
- Contrato: `occurredAt`, `kind` (7 valores), cuatro `…Delta` con signo, `physicalAfter`, `lotNumber`, `source {type,id}`, `userId`/`userName`, paginación **por cursor** `(occurredAt, id)`, solo orden `occurredAt desc`.
- Front: `date`, `type: 'in'|'out'|'adjustment'`, `quantity` sin signo, `user`, `notes`, paginación **por página** con orden por `date/productName/quantity` y `usePagedQuery`.
- Mapeo de `type`: `physicalDelta > 0` → `in`, `< 0` → `out`, `kind === 'adjustment'` → `adjustment`. `quantity = abs(physicalDelta)`. Un movimiento con `physicalDelta = 0` (p. ej. una reserva) no cabe en el modelo del front: decidir si se filtra o si se muestra (pregunta A3).
- Cursor: `usePagedQuery` es de offset. Hay que ver si la tabla se migra a "cargar más" (otro hook, p. ej. `useInfiniteQuery` envuelto, o un `useCursorQuery` nuevo en `shared/hooks/`) o si el servicio simula páginas. La regla 3.1 manda cursor para append-only. Es el trabajo más grande de la conexión. Sin orden por producto ni por cantidad en el servidor: se pierden esas dos columnas ordenables.
- Filtros de la URL de `TabMovements` (búsqueda por texto, rango de fechas): el contrato filtra por `productId`, `kind`, `from`/`to` (no hay `search`). La búsqueda por SKU/nombre habría que resolverla primero con `searchProducts` → `productId`, o pedirla (**Pedido C2**).
- Exportación (`exportMovements`): no hay endpoint de export en el contrato (regla 3.3 y ADR-004). **Pedido C3.**

**Lotes.** `StockLot` (por sucursal, `lotNumber`, `isUnlabeled`, `expirationDate` nullable, `quantity`) frente a `ProductLot` embebido en el catálogo (`expirationDate: string` obligatorio). Esto **cierra PENDIENTES #9** (lotes por sucursal) y vuelve irrelevante `mergeProductUpdate`/#13 para http. `ProductLotsPanel` pasa a pedir los lotes con `useCachedQuery` por `(branchId, productId)`. Hay que mostrar el lote técnico "sin lote" (`isUnlabeled`) con un texto propio y tolerar `expirationDate: null`. `ProductFormModal` no debería enviar `lots` por http.

**Ajustes.** El contrato es un documento con 1 a 50 líneas y modos `increase/decrease/set`, y un motivo de catálogo cerrado (`count-correction`, `damage`, `expiry`, `loss`, `theft`, `found`, `other`). El formulario de `TabAdjustments` tiene producto, cantidad, motivo (texto), lote, vencimiento y notas, para **una** línea: se mapea a un ajuste de 1 línea, o se rediseña para varias. Los motivos del front son texto libre/otros: hay que mapearlos al enum y armar el texto de display en la UI (mismo criterio que `clientStatusLabels`). Los errores 422 (`insufficient-stock`, `negative-stock`, `invalid-lot`, `invalid-product`, `adjustment-no-change`, `lot-not-found`) vienen con `serverCode` en `ApiError`: la UI muestra un mensaje por código. Lleva `Idempotency-Key` (POST). No se edita ni tiene `version`.

**Reposición.** Hoy `ReplenishmentStatus = 'not_requested' | 'requested'` en `useReplenishmentStore` (en memoria, se resetea al cambiar de sucursal). Contrato: entidad con `requested | cancelled | fulfilled`, `version`, `requestedByName`, una sola abierta por producto y sucursal (`replenishment-already-requested`, 422). Cambios: (1) el botón lee `openReplenishmentRequestId` del saldo, no el store; (2) `requestReplenishment` pasa a una mutación `POST` con `Idempotency-Key` y refresca la query de bajo stock; (3) se agrega "Cancelar solicitud" (`POST /{id}/cancel` con `{ version }`), que hoy no existe en la UI; (4) se borra `useReplenishmentStore` y su registro en `resettableStores.ts` (hay que actualizar `FrontEnd/CLAUDE.md`, que cuenta 2 stores, y `ARQUITECTURA.md`); (5) `v13`/smokes que lo usen. Esto cierra el hallazgo A19.

## 4. Orden de ejecución sugerido (una tanda por punto, cada una con sus 8 gates)

1. Infraestructura: `CONNECTABLE_SERVICES` + `be-4.smoke.mjs` + helpers de mapeo `stockItemFromWire`, `movementFromWire`, `lotFromWire` (con los schemas de `@sdgpd/contracts`, mismo camino que BE-3: `isHttpService` → `httpClient.request({service})` → `schema.parse` → dominio).
2. Stock Actual y Bajo Stock Mínimo por `GET /stock` (con el tipo nuevo de fila y los agregados, según C1). Quitar el cero forzado de `getLowStockPage` y de `getStockedProductsPage` por http (PENDIENTES #26 punto 1).
3. Lotes (`ProductLotsPanel`), cierra #9.
4. Reposición (store → mutaciones).
5. Ajustes (`TabAdjustments`; decidir si `StockAdjustmentModal` se borra o se monta, #11).
6. Kardex con cursor (la más costosa, la hago al final o cuando el hook de cursor esté decidido).
7. Mínimo de stock: no hay pantalla. Si el negocio quiere editarlo, hace falta UI nueva (columna editable en Stock Actual). Se registra como pendiente de producto, no se inventa.

## 5. Lo que no tiene contrato y sigue en mock con `stock` por http

- Historial de producto (`TabProductHistory`): sin endpoint. Debería derivarse del kardex o tener el suyo (decisión de producto/backend).
- Sugerencias de compra (`TabPurchases`, `getPurchaseSuggestionsPage`): `suggestedQuantity` y `estimatedCost` no están en ningún contrato. Con ids de mock no resuelven contra productos reales. En modo mixto hay que decidir si la pestaña se oculta o se deriva de `GET /stock?lowStockOnly=true` (sugerida = mínimo − disponible, costo desde el catálogo; sería un cálculo en el cliente, prohibido por 3.2: **Pedido C4**).
- Cosas que dependen de otros BE: `reserved` (BE-5), `inReturnTransit`/`quarantine` (BE-6), `purchase-receipt` y `fulfilled` (BE-8).

## 6. Preguntas abiertas y pedidos de contrato

Pedidos de contrato (no los toco, `packages/contracts/` no es mío):
- **C1.** `aggregates` en `stockPageSchema`: `totalProducts`, `lowStock`, `outOfStock`, `totalValue` (este último necesita el costo).
- **C2.** Filtro `search` en `GET /stock/movements` (SKU, nombre) o aceptar la resolución previa por `productId`.
- **C3.** Exportación server-side de stock, kardex y reposición (ADR-004).
- **C4.** Sugerencias de compra del servidor, o confirmar que quedan fuera de BE-4.
- **C5.** `StockItem` sin `barcode` ni `cost`: confirmar que la fila de stock no los necesita, o agregarlos.

**Supuestos adoptados (2026-11-25, por indicación del coordinador; revisables).** C1-C5 ya fueron enviados al agente de backend.
- A1: `stock` por http exige `products` por http.
- A2: la cifra de Stock Actual es `available` (`physical` en el detalle).
- A3: un movimiento con `physicalDelta = 0` se muestra solo si cambia `reservedDelta`, `returnTransitDelta` o `quarantineDelta`; si no, se oculta.
- A4: Movimientos pasa a "cargar más" por cursor.

Decisiones que se tomaron arriba (texto original de las preguntas):
- **A1.** ¿`stock` por http exige `products` por http? (propuesta: sí).
- **A2.** ¿La cifra de Stock Actual es `physical` o `available`? (propuesta: `available`, con `physical` en el detalle; hasta BE-5 son iguales).
- **A3.** Movimientos con `physicalDelta = 0` en el kardex: ¿se muestran?
- **A4.** ¿"Cargar más" (cursor) en lugar de paginación numerada en Movimientos?

## 7. Qué se rompe si se conecta sin esto

- Los ids de mock no son UUID: con `stock` por http y el resto en mock, cualquier flujo que mezcle ambos (alta de pedido con SKU de mock, OC con producto de mock) devuelve 400/404. Mismo caso que PENDIENTES #26 punto 4.
- `TabStockCurrent` y el valor del inventario dependen de `cost`; sin C1/C5 los KPI muestran 0.
- Los 5 smokes/verificaciones que asumen `fetchProducts`/stock mock (`tanda-3f`, `v11`, `v15`, `v16`, `be-3`) no deberían cambiar mientras el modo http no esté activo; son los que hay que correr después de cada tanda.
