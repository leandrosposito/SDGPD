// ============================================================
// Smoke script — BE-4 y BE-5 en el frontend (stock, lotes, kardex, ajustes, reposicion, sugerencias
// de compra y pedidos). Ejercita el codigo REAL de las piezas puras (las que no leen
// import.meta.env, asi que corren con `node`):
// - shared/api/serviceModes.ts: 'stock', 'replenishment' y 'orders' exigen 'auth' y los services de
//   los que dependen por id (A1 de PLAN_CONEXION_BE-4.md);
// - shared/api/stock/stock.wire.ts: StockItem -> fila de Stock Actual (stock = disponible, A2),
//   agregados, lotes ("sin lote", sin vencimiento), kardex (A3: que se muestra y como se tipa) y
//   sugerencias de compra;
// - modules/orders/api/orders.wire.ts: el cuerpo de POST /orders NUNCA lleva precios ni totales y lo
//   acepta createOrderRequestSchema; el pedido del servidor (centavos) pasa al dominio (pesos);
// - los schemas de @sdgpd/contracts aceptan lo que arma el frontend (ajuste, solicitud de reposicion);
// - computeOrderLine/computeOrderTotals (vista previa) dan lo que espera el servidor.
//
// Lo que NO cubre (pasa por httpClient, que lee import.meta.env): los caminos http de
// products.service / movements.service / purchase-suggestions.service / replenishment.service /
// stock-adjustments.service / orders.service. Esos se verifican con typecheck + lint + build y
// quedan SIN PROBAR contra un backend real (sdgpd sin migrar): ver PLAN_CONEXION_BE-4.md.
//
// Correr con: node scripts/smoke/be-4.smoke.mjs (desde FrontEnd/).
// ============================================================

import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

const srcBase = new URL('../../src/', import.meta.url).href;
const loaderSource = `
  export async function resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      let mapped = ${JSON.stringify(srcBase)} + specifier.slice(2);
      if (!/\\.(ts|tsx|js|jsx|mjs|json|css)$/i.test(mapped)) mapped += '.ts';
      return nextResolve(mapped, context);
    }
    return nextResolve(specifier, context);
  }
`;
register(`data:text/javascript,${encodeURIComponent(loaderSource)}`, pathToFileURL('./'));

let failures = 0;
function check(description, condition) {
  if (condition) {
    console.log(`OK   ${description}`);
  } else {
    console.error(`FAIL ${description}`);
    failures += 1;
  }
}

const { parseHttpServices, ServiceModesError } = await import('../../src/shared/api/serviceModes.ts');
const {
  stockedItemFromWire,
  stockAggregatesFromWire,
  lotFromWire,
  isVisibleMovement,
  movementFromWire,
  purchaseSuggestionFromWire,
  stockWireSortField,
  UNLABELED_LOT_LABEL,
} = await import('../../src/shared/api/stock/stock.wire.ts');
const {
  orderFromWire,
  orderSummaryFromWire,
  buildCreateOrderRequest,
  commercialStatusForLegacyFilter,
  orderAggregatesFromWire,
} = await import('../../src/modules/orders/api/orders.wire.ts');
const contracts = await import('@sdgpd/contracts');
const {
  createOrderRequestSchema,
  createStockAdjustmentRequestSchema,
  createReplenishmentRequestSchema,
  stockItemSchema,
  stockAggregatesSchema,
  orderSchema,
  computeOrderLine,
  computeOrderTotals,
} = contracts;

// ------------------------------------------------------------
// serviceModes
// ------------------------------------------------------------
function throwsModes(raw) {
  try {
    parseHttpServices(raw);
    return false;
  } catch (e) {
    return e instanceof ServiceModesError;
  }
}
check('stock sin auth: error', throwsModes('stock'));
check('stock sin products: error', throwsModes('auth,session,stock'));
check('stock con auth y products: ok', parseHttpServices('auth,session,products,stock').has('stock'));
check('replenishment sin stock: error', throwsModes('auth,session,products,replenishment'));
check(
  'replenishment con stock: ok',
  parseHttpServices('auth,session,products,stock,replenishment').has('replenishment')
);
check('orders sin clients/price-lists/stock: error', throwsModes('auth,session,products,orders'));
check(
  'orders con todo lo que referencia: ok',
  parseHttpServices('auth,session,products,clients,price-lists,stock,orders').has('orders')
);
check('sin la variable todo es mock', parseHttpServices(undefined).size === 0);

// ------------------------------------------------------------
// Stock: StockItem -> fila
// ------------------------------------------------------------
const ids = {
  product: '0192f000-0000-7000-8000-0000000000a1',
  branch: '0192f000-0000-7000-8000-000000000001',
  client: '0192f000-0000-7000-8000-0000000000c1',
  list: '0192f000-0000-7000-8000-0000000000d1',
  order: '0192f000-0000-7000-8000-0000000000e1',
  line: '0192f000-0000-7000-8000-0000000000e2',
  user: '0192f000-0000-7000-8000-0000000000f1',
  lot: '0192f000-0000-7000-8000-0000000000b1',
};

const stockItemWire = {
  productId: ids.product,
  sku: 'ACE-GIR-15',
  barcode: '7791234567890',
  name: 'Aceite de Girasol 1.5L',
  category: 'Aceites',
  unitOfMeasure: 'Botella',
  cost: { amount: 120000, currency: 'ARS' },
  productStatus: 'active',
  branchId: ids.branch,
  physical: 50,
  reserved: 8,
  available: 42,
  inReturnTransit: 0,
  quarantine: 0,
  minStock: 20,
  isLowStock: false,
  balanceVersion: 3,
  openReplenishmentRequestId: null,
};
check('el wire de ejemplo cumple stockItemSchema', stockItemSchema.safeParse(stockItemWire).success);
const row = stockedItemFromWire(stockItemWire);
check('stock de la fila = disponible (A2), no el fisico', row.stock === 42 && row.physical === 50);
check('reservado y version del saldo viajan en la fila', row.reserved === 8 && row.balanceVersion === 3);
check('el costo es Money en centavos', row.cost.centavos === 120000 && row.cost.moneda === 'ARS');
check('el minimo y el estado salen del wire', row.minStock === 20 && row.status === 'active');
check('sin solicitud abierta: id nulo', row.openReplenishmentRequestId === null);

const aggWire = {
  totalProducts: 19,
  lowStockCount: 3,
  outOfStockCount: 2,
  valueByCurrency: [
    { amount: 50000000, currency: 'ARS' },
    { amount: 120000, currency: 'USD' },
  ],
};
check('los agregados cumplen stockAggregatesSchema', stockAggregatesSchema.safeParse(aggWire).success);
const agg = stockAggregatesFromWire(aggWire);
check(
  'agregados: conteos y valor por moneda (sin sumar monedas)',
  agg.totalProducts === 19 &&
    agg.lowStock === 3 &&
    agg.outOfStock === 2 &&
    agg.valueByCurrency.length === 2 &&
    agg.valueByCurrency[1].moneda === 'USD'
);

check('orden: sku y name pasan, stock = available', stockWireSortField('sku') === 'sku' && stockWireSortField('stock') === 'available');
check('orden: minStock/deficit no existen en el servidor', stockWireSortField('minStock') === undefined && stockWireSortField('deficit') === undefined);

// Lotes
const lotWire = (over) => ({
  id: ids.lot,
  branchId: ids.branch,
  productId: ids.product,
  lotNumber: 'L202405A',
  isUnlabeled: false,
  expirationDate: '2027-01-31',
  quantity: 12,
  createdAt: '2026-11-01T10:00:00.000Z',
  ...over,
});
check('lote con numero y vencimiento', lotFromWire(lotWire()).lotNumber === 'L202405A' && lotFromWire(lotWire()).expirationDate === '2027-01-31');
check(
  'lote tecnico "sin lote" con texto propio y sin vencimiento',
  lotFromWire(lotWire({ lotNumber: '', isUnlabeled: true, expirationDate: null })).lotNumber === UNLABELED_LOT_LABEL &&
    lotFromWire(lotWire({ lotNumber: '', isUnlabeled: true, expirationDate: null })).expirationDate === ''
);

// Kardex (A3)
const mov = (over) => ({
  id: ids.line,
  occurredAt: '2026-11-25T12:00:00.000Z',
  branchId: ids.branch,
  productId: ids.product,
  sku: 'ACE-GIR-15',
  productName: 'Aceite de Girasol 1.5L',
  lotId: null,
  lotNumber: null,
  kind: 'adjustment',
  physicalDelta: 0,
  reservedDelta: 0,
  returnTransitDelta: 0,
  quarantineDelta: 0,
  physicalAfter: 50,
  source: { type: 'stock-adjustment', id: null },
  notes: '',
  userId: ids.user,
  userName: 'Lucia Fernandez',
  ...over,
});
check('A3: un movimiento que no cambia nada se oculta', isVisibleMovement(mov({})) === false);
check('A3: cambia el fisico: se muestra', isVisibleMovement(mov({ physicalDelta: -3 })) === true);
check('A3: solo cambia reservado: se muestra', isVisibleMovement(mov({ kind: 'reservation', reservedDelta: 4 })) === true);
check('A3: solo cambia cuarentena: se muestra', isVisibleMovement(mov({ kind: 'return-confirmation', quarantineDelta: 2 })) === true);
check('kardex: fisico positivo en una compra = ingreso', movementFromWire(mov({ kind: 'purchase-receipt', physicalDelta: 10 })).type === 'in');
check('kardex: despacho = egreso con cantidad sin signo', movementFromWire(mov({ kind: 'dispatch', physicalDelta: -6 })).type === 'out' && movementFromWire(mov({ kind: 'dispatch', physicalDelta: -6 })).quantity === 6);
check('kardex: un ajuste es ajuste aunque baje el fisico', movementFromWire(mov({ physicalDelta: -2 })).type === 'adjustment' && movementFromWire(mov({ physicalDelta: -2 })).quantity === 2);
check('kardex: una reserva (fisico 0) se muestra como ajuste con la cantidad reservada', movementFromWire(mov({ kind: 'reservation', reservedDelta: 4 })).type === 'adjustment' && movementFromWire(mov({ kind: 'reservation', reservedDelta: 4 })).quantity === 4);
check('kardex: usuario y fecha del wire', movementFromWire(mov({})).user === 'Lucia Fernandez' && movementFromWire(mov({})).date === '2026-11-25T12:00:00.000Z');

// Sugerencias
const sug = purchaseSuggestionFromWire({
  productId: ids.product,
  sku: 'ACE-GIR-15',
  productName: 'Aceite',
  supplierId: ids.client,
  supplierName: 'Molinos',
  branchId: ids.branch,
  currentStock: 5,
  minStock: 20,
  suggestedQuantity: 35,
  unitCost: { amount: 120000, currency: 'ARS' },
  estimatedCost: { amount: 4200000, currency: 'ARS' },
});
check('sugerencia: costo estimado en pesos', sug.estimatedCost === 42000 && sug.suggestedQuantity === 35 && sug.currentStock === 5);

// ------------------------------------------------------------
// Lo que el frontend manda: ajuste y reposicion
// ------------------------------------------------------------
check(
  'el ajuste que arma TabAdjustments cumple createStockAdjustmentRequestSchema',
  createStockAdjustmentRequestSchema.safeParse({
    branchId: ids.branch,
    reason: 'count-correction',
    notes: '',
    lines: [{ productId: ids.product, mode: 'set', quantity: 0 }],
  }).success
);
check(
  'un ajuste "restar" de 0 unidades lo rechaza el contrato',
  !createStockAdjustmentRequestSchema.safeParse({
    branchId: ids.branch,
    reason: 'loss',
    notes: '',
    lines: [{ productId: ids.product, mode: 'decrease', quantity: 0 }],
  }).success
);
check(
  'la solicitud de reposicion cumple createReplenishmentRequestSchema',
  createReplenishmentRequestSchema.safeParse({ branchId: ids.branch, productId: ids.product, notes: '' }).success
);

// ------------------------------------------------------------
// Pedidos
// ------------------------------------------------------------
const formInput = {
  clientId: ids.client,
  clientName: 'Almacen La Esquina',
  clientAddress: 'Av. Belgrano 1234',
  clientZone: 'Norte',
  sellerName: 'Gonzalez, Maria',
  paymentMethod: 'Cuenta Corriente',
  subtotal: 1000,
  discount: 0,
  tax: 210,
  totalAmount: 1210,
  notes: '  entregar de tarde ',
  items: [{ sku: 'ACE-GIR-15', name: 'Aceite', quantity: 3, unitPrice: 333.33, subtotal: 999.99 }],
};
const request = buildCreateOrderRequest(formInput, {
  branchId: ids.branch,
  priceListId: ids.list,
  deliveryAddress: '  Calle 1 ',
  lines: [{ productId: ids.product, unitDiscount: 500 }],
});
check('POST /orders cumple createOrderRequestSchema', createOrderRequestSchema.safeParse(request).success);
check(
  'POST /orders NUNCA manda precios, subtotales ni totales',
  !JSON.stringify(request).match(/unitPrice|subtotal|totalAmount|"total"|"tax"|"price"/i)
);
check('forma de pago en el vocabulario del contrato', request.paymentMethod === 'cuenta-corriente');
check('la linea lleva productId, cantidad y descuento por unidad en centavos', request.lines[0].productId === ids.product && request.lines[0].quantity === 3 && request.lines[0].unitDiscount === 500);
check('la direccion de entrega va recortada y las notas tambien', request.deliveryAddress === 'Calle 1' && request.notes === 'entregar de tarde');
check('sin direccion de entrega la clave no viaja (el servidor usa la del cliente)', buildCreateOrderRequest(formInput, { branchId: ids.branch, lines: [{ productId: ids.product, unitDiscount: 0 }] }).deliveryAddress === undefined);
check('sin lista de precios la clave no viaja (el servidor usa la del cliente)', buildCreateOrderRequest(formInput, { branchId: ids.branch, lines: [{ productId: ids.product, unitDiscount: 0 }] }).priceListId === undefined);
check(
  'efectivo y transferencia mapean',
  buildCreateOrderRequest({ ...formInput, paymentMethod: 'Efectivo' }, { branchId: ids.branch, lines: [{ productId: ids.product, unitDiscount: 0 }] }).paymentMethod === 'efectivo' &&
    buildCreateOrderRequest({ ...formInput, paymentMethod: 'Transferencia' }, { branchId: ids.branch, lines: [{ productId: ids.product, unitDiscount: 0 }] }).paymentMethod === 'transferencia'
);

// Vista previa = cuenta del servidor
const lineAmounts = computeOrderLine({ quantity: 3, unitPrice: 33333, unitDiscount: 500, taxRateBp: 2100 });
const totals = computeOrderTotals([lineAmounts]);
check(
  'computeOrderLine: bruto, descuento, neto, IVA y total en centavos',
  lineAmounts.gross === 99999 && lineAmounts.discount === 1500 && lineAmounts.net === 98499 && lineAmounts.tax === 20685 && lineAmounts.total === 119184
);
check('computeOrderTotals suma los componentes', totals.subtotal === 99999 && totals.discount === 1500 && totals.tax === 20685 && totals.total === 119184);
check(
  'un descuento por unidad mayor al precio lanza RangeError (la vista previa lo atrapa)',
  (() => {
    try {
      computeOrderLine({ quantity: 1, unitPrice: 100, unitDiscount: 101, taxRateBp: 2100 });
      return false;
    } catch (e) {
      return e instanceof RangeError;
    }
  })()
);

// Pedido del servidor -> dominio
const orderWire = {
  id: ids.order,
  orderNumber: 'PED-000392',
  createdAt: '2026-11-25T15:44:00.000Z',
  date: '2026-11-25',
  branchId: ids.branch,
  clientId: ids.client,
  clientName: 'Almacen La Esquina',
  clientCuit: '30-71234567-8',
  clientIvaCondition: 'Responsable Inscripto',
  clientZone: 'Norte',
  sellerName: 'Gonzalez, Maria',
  deliveryAddress: 'Av. Belgrano 1234',
  deliveryReferences: '',
  priceListId: ids.list,
  priceListName: 'Mayorista',
  paymentMethod: 'transferencia',
  source: 'manual',
  currency: 'ARS',
  subtotal: 99999,
  discount: 1500,
  tax: 20685,
  total: 119184,
  notes: '',
  commercialStatus: 'confirmed',
  status: 'pending',
  version: 1,
  lines: [
    {
      id: ids.line,
      productId: ids.product,
      sku: 'ACE-GIR-15',
      name: 'Aceite de Girasol 1.5L',
      quantity: 3,
      unitPrice: 33333,
      unitDiscount: 500,
      taxRateBp: 2100,
      gross: 99999,
      discount: 1500,
      net: 98499,
      tax: 20685,
      total: 119184,
      deliveredQuantity: 0,
      pendingToDispatch: 3,
      pendingToDeliver: 3,
    },
  ],
  history: [
    {
      id: ids.user,
      date: '2026-11-25T15:44:00.000Z',
      status: 'pending',
      description: 'Pedido confirmado',
      userId: ids.user,
      userName: 'Lucia Fernandez',
    },
  ],
};
check('el pedido de ejemplo cumple orderSchema', orderSchema.safeParse(orderWire).success);
const order = orderFromWire(orderWire);
check('pedido: importes de centavos a pesos', order.subtotal === 999.99 && order.discount === 15 && order.tax === 206.85 && order.totalAmount === 1191.84);
check('pedido: forma de pago y estado comercial en el vocabulario del front', order.paymentMethod === 'Transferencia' && order.comercial === 'Confirmado' && order.status === 'pending');
check('pedido: la direccion de entrega es la del pedido', order.clientAddress === 'Av. Belgrano 1234');
check('pedido: linea con precio en pesos, neto y entregado', order.items[0].unitPrice === 333.33 && order.items[0].subtotal === 984.99 && order.items[0].cantidadEntregada === 0);
check('pedido: historial con su descripcion', order.history.length === 1 && order.history[0].description === 'Pedido confirmado');
const { lines, history, ...summaryWire } = orderWire;
void lines;
void history;
const summary = orderSummaryFromWire({ ...summaryWire, lineCount: 1 });
check('fila del listado: sin lineas ni historial', summary.items.length === 0 && summary.history.length === 0 && summary.totalAmount === 1191.84);
check('cancelado: comercial Cancelado', orderFromWire({ ...orderWire, commercialStatus: 'cancelled', status: 'cancelled' }).comercial === 'Cancelado');

// Filtro de estado legado -> contrato
check('filtro pending -> confirmed', commercialStatusForLegacyFilter('pending').commercialStatus === 'confirmed');
check('filtro cancelled -> cancelled', commercialStatusForLegacyFilter('cancelled').commercialStatus === 'cancelled');
check('filtro preparing: todavia no existe en el servidor (BE-6), no matchea nada', commercialStatusForLegacyFilter('preparing').matchesNothing === true);
check('sin filtro: no restringe', commercialStatusForLegacyFilter(undefined).matchesNothing === false && commercialStatusForLegacyFilter(undefined).commercialStatus === undefined);

// Tarjetas de Pedidos (C6)
const aggWireOrders = { todayCount: 3, pendingCount: 2, preparingCount: 1, dispatchedCount: 0, todayRevenueByCurrency: [{ amount: 1500000, currency: 'ARS' }, { amount: 20000, currency: 'USD' }] };
check('los agregados de pedidos cumplen orderAggregatesSchema', contracts.orderAggregatesSchema.safeParse(aggWireOrders).success);
const aggOrders = orderAggregatesFromWire(aggWireOrders);
check('agregados de pedidos: conteos', aggOrders.todayCount === 3 && aggOrders.pendingCount === 2 && aggOrders.preparingCount === 1 && aggOrders.dispatchedCount === 0);
check('agregados de pedidos: facturacion de hoy por moneda, sin sumar monedas', aggOrders.todayBillingByCurrency.length === 2 && aggOrders.todayBillingByCurrency[1].moneda === 'USD' && aggOrders.todayBilling === 0);
check('la linea del pedido trae lo pendiente de despachar y de entregar', orderFromWire({ ...orderWire, lines: [{ ...orderWire.lines[0], pendingToDispatch: 2, pendingToDeliver: 3 }] }).items[0].pendingToDispatch === 2 && orderFromWire({ ...orderWire, lines: [{ ...orderWire.lines[0], pendingToDispatch: 2, pendingToDeliver: 3 }] }).items[0].pendingToDeliver === 3);

console.log(failures === 0 ? '\nTodas las verificaciones pasaron.' : `\n${failures} verificacion(es) fallaron.`);
process.exitCode = failures === 0 ? 0 : 1;
