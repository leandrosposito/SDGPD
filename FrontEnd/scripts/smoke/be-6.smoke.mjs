// ============================================================
// Smoke script — BE-6 en el frontend (entregas, remitos y devoluciones). Ejercita el codigo REAL:
// - shared/api/serviceModes.ts: 'deliveries' exige 'auth', 'orders' y 'motivos';
// - modules/logistics/services/deliveries.wire.ts (puro): la entrega del servidor al dominio (las
//   transiciones permitidas VIENEN del servidor: solo se traduce el reasonCode a texto), el cuerpo de
//   POST /deliveries, /reprogram, /register y /confirm-return, aceptados por los schemas de
//   @sdgpd/contracts;
// - el mock real de confirmacion de devolucion (registrarEntrega -> remito con mercaderia en retorno
//   -> confirmDeliveryNoteReturn, en partes, sin pasarse del pendiente).
//
// Lo que NO cubre (pasa por httpClient con service): los caminos http de deliveries.http.ts; se
// verifican con typecheck + lint + build y quedan SIN PROBAR contra un backend real.
//
// Correr con: node scripts/smoke/be-6.smoke.mjs (desde FrontEnd/).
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
    if (specifier.startsWith('.') && !/\\.(ts|tsx|js|jsx|mjs|json|css)$/i.test(specifier) && context.parentURL?.startsWith(${JSON.stringify(srcBase)})) {
      return nextResolve(specifier + '.ts', context);
    }
    return nextResolve(specifier, context);
  }
  export async function load(url, context, nextLoad) {
    const result = await nextLoad(url, context);
    if (url.startsWith(${JSON.stringify(srcBase)}) && result.source) {
      const text = typeof result.source === 'string' ? result.source : new TextDecoder().decode(result.source);
      if (text.includes('import.meta.env')) {
        const env = "({ VITE_API_MODE: 'mock', VITE_API_BASE_URL: '', VITE_MOCK_LATENCY_MS: '0', VITE_MOCK_FAILURE_RATE: '0', VITE_API_DEBUG: '' })";
        return { ...result, source: text.split('import.meta.env').join(env) };
      }
    }
    return result;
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
const wire = await import('../../src/modules/logistics/services/deliveries.wire.ts');
const service = await import('../../src/modules/logistics/services/deliveries.service.ts');
const { getMotivoCatalog } = await import('../../src/shared/api/motivos/motivos.service.ts');
const contracts = await import('@sdgpd/contracts');
const {
  createDeliveryRequestSchema,
  reprogramDeliveryRequestSchema,
  registerDeliveryRequestSchema,
  confirmReturnRequestSchema,
  deliverySchema,
  deliveryNoteSchema,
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
check('deliveries sin auth: error', throwsModes('deliveries'));
check('deliveries sin orders ni motivos: error', throwsModes('auth,session,deliveries'));
check(
  'deliveries con orders y motivos: ok',
  parseHttpServices('auth,session,products,clients,price-lists,stock,orders,motivos,deliveries').has('deliveries')
);

// ------------------------------------------------------------
// Entrega del servidor -> dominio
// ------------------------------------------------------------
const ids = {
  delivery: '0192f000-0000-7000-8000-0000000000d1',
  order: '0192f000-0000-7000-8000-0000000000e1',
  orderLine: '0192f000-0000-7000-8000-0000000000e2',
  orderLine2: '0192f000-0000-7000-8000-0000000000e3',
  branch: '0192f000-0000-7000-8000-000000000001',
  product: '0192f000-0000-7000-8000-0000000000a1',
  user: '0192f000-0000-7000-8000-0000000000f1',
  event: '0192f000-0000-7000-8000-0000000000f2',
  event2: '0192f000-0000-7000-8000-0000000000f3',
  note: '0192f000-0000-7000-8000-0000000000b1',
  noteLine: '0192f000-0000-7000-8000-0000000000b2',
  evidence: '0192f000-0000-7000-8000-0000000000c1',
};

const transitionsCreado = [
  { transition: 'EN_TRANSITO', allowed: true, reasonCode: null },
  { transition: 'FINALIZADO', allowed: false, reasonCode: 'not-dispatched' },
  { transition: 'REPROGRAMADO', allowed: true, reasonCode: null },
  { transition: 'CANCELADO', allowed: true, reasonCode: null },
];
const deliveryWire = {
  id: ids.delivery,
  orderId: ids.order,
  orderNumber: 'PED-000392',
  branchId: ids.branch,
  clientName: 'Almacen La Esquina',
  address: 'Av. Belgrano 1234',
  zone: 'Norte',
  date: '2026-11-26',
  estimatedWindow: '09:00 - 11:00',
  priority: 'high',
  status: 'CREADO',
  allowedTransitions: transitionsCreado,
  deliveryNoteId: null,
  tripId: null,
  stopId: null,
  version: 2,
  createdAt: '2026-11-25T10:00:00.000Z',
  lines: [
    { id: ids.event, orderLineId: ids.orderLine, productId: ids.product, sku: 'ACE-GIR-15', name: 'Aceite', dispatchedQuantity: 6 },
  ],
  history: [
    { id: ids.event, from: null, to: 'CREADO', at: '2026-11-25T10:00:00.000Z', userId: ids.user, userName: 'Lucia Fernandez', motivoCode: null, motivoText: '', previousDate: null, newDate: null },
    { id: ids.event2, from: 'CREADO', to: 'CREADO', at: '2026-11-25T11:00:00.000Z', userId: ids.user, userName: 'Lucia Fernandez', motivoCode: 'CLIENTE_AUSENTE', motivoText: '', previousDate: '2026-11-25', newDate: '2026-11-26' },
  ],
};
check('la entrega de ejemplo cumple deliverySchema', deliverySchema.safeParse(deliveryWire).success);
const delivery = wire.deliveryFromWire(deliveryWire);
check('estado en mayusculas, ventana y prioridad', delivery.status === 'CREADO' && delivery.estimatedTime === '09:00 - 11:00' && delivery.priority === 'high');
check('marca de servidor y version para los comandos', delivery.fromServer === true && delivery.version === 2);
check('el contrato no trae cobro: 0 y fromServer (la tabla muestra "—")', delivery.collectionAmount === 0 && delivery.fromServer === true);
check('lineas de la entrega con lo despachado', delivery.lines.length === 1 && delivery.lines[0].dispatchedQuantity === 6);
check('historial con quien y cuando', delivery.historial.length === 2 && delivery.historial[0].desde === null && delivery.historial[0].quien === 'Lucia Fernandez');
check('la reprogramacion sale de los eventos con previousDate/newDate', delivery.reprogramaciones.length === 1 && delivery.reprogramaciones[0].fechaAnterior === '2026-11-25' && delivery.reprogramaciones[0].fechaNueva === '2026-11-26' && delivery.reprogramaciones[0].motivoCodigo === 'CLIENTE_AUSENTE');

const allowed = (to) => delivery.allowedTransitions.find((t) => t.transicion === to);
check('transiciones permitidas: las que dice el servidor', allowed('EN_TRANSITO').permitida === true && allowed('CANCELADO').permitida === true && allowed('REPROGRAMADO').permitida === true);
check('una no permitida lleva el texto armado desde reasonCode', allowed('FINALIZADO').permitida === false && /salió a la calle/.test(allowed('FINALIZADO').motivo));
check('una permitida no lleva motivo', allowed('EN_TRANSITO').motivo === undefined);
check('reasonCode desconocido: texto generico, sin inventar la regla', /no está permitida/.test(wire.describeTransitionReason('algo-nuevo')));
check('reasonCode nulo: sin texto', wire.describeTransitionReason(null) === undefined);
check('los 7 codigos del servidor tienen texto propio', ['delivery-finalized', 'delivery-cancelled', 'delivery-reprogramming', 'not-dispatched', 'only-by-reprogram', 'reprogram-from-trip', 'use-register-delivery'].every((c) => !/no está permitida en el estado actual/.test(wire.describeTransitionReason(c))));

const { lines: dl, history: dh, ...summaryWire } = deliveryWire;
void dl;
void dh;
const summary = wire.deliverySummaryFromWire({ ...summaryWire, lineCount: 1 });
check('fila del listado: sin lineas ni historial', summary.lines === undefined && summary.historial.length === 0 && summary.orderNumber === 'PED-000392');
check('zona desconocida cae en Centro (el dominio tiene 3)', wire.deliverySummaryFromWire({ ...summaryWire, zone: 'Oeste', lineCount: 1 }).zone === 'Centro');

// ------------------------------------------------------------
// Cuerpos de los comandos
// ------------------------------------------------------------
const createInput = { branchId: ids.branch, date: '2026-11-26', estimatedTime: ' 09:00 - 11:00 ', zone: 'Norte', priority: 'medium', collectionAmount: 5000 };
const createReq = wire.buildCreateDeliveryRequest(ids.order, createInput);
check('POST /deliveries cumple createDeliveryRequestSchema', createDeliveryRequestSchema.safeParse(createReq).success);
check('POST /deliveries no manda zona ni monto a cobrar (el contrato no los tiene)', !('zone' in createReq) && !('collectionAmount' in createReq));
check('POST /deliveries sin lines = todo el pendiente de despachar', createReq.lines === undefined);
check('la ventana va recortada', createReq.estimatedWindow === '09:00 - 11:00');

const repReq = wire.buildReprogramRequest(2, { fechaNueva: '2026-11-27', motivoCodigo: 'OTRO', motivoOtroTexto: '  lluvia ', motivoTipo: 'reprogramacion', responsable: 'x' });
check('POST /reprogram cumple reprogramDeliveryRequestSchema', reprogramDeliveryRequestSchema.safeParse(repReq).success);
check('reprogramar lleva la version leida y el texto recortado', repReq.version === 2 && repReq.motivoText === 'lluvia');

const lines6 = [{ orderLineId: ids.orderLine, dispatchedQuantity: 6 }];
const okReg = wire.buildRegisterRequest(2, lines6, [{ orderLineId: ids.orderLine, cantidadEntregada: 4, cantidadRechazada: 2, motivoCodigo: 'DANADO', motivoOtroTexto: undefined }], ['ev-legado-1', ids.evidence]);
check('POST /register cumple registerDeliveryRequestSchema', okReg.ok && registerDeliveryRequestSchema.safeParse(okReg.request).success);
check('el rechazo lleva su motivo; la linea sin rechazo no', okReg.ok && okReg.request.lines[0].motivoCode === 'DANADO' && wire.buildRegisterRequest(2, lines6, [{ orderLineId: ids.orderLine, cantidadEntregada: 6, cantidadRechazada: 0, motivoCodigo: 'DANADO' }], []).request.lines[0].motivoCode === undefined);
check('los ids de evidencia que no son UUID se reemplazan; los UUID se conservan', okReg.ok && okReg.request.evidenceIds.length === 2 && okReg.request.evidenceIds[0] !== 'ev-legado-1' && /^[0-9a-f-]{36}$/.test(okReg.request.evidenceIds[0]) && okReg.request.evidenceIds[1] === ids.evidence);
const mismatch = wire.buildRegisterRequest(2, lines6, [{ orderLineId: ids.orderLine, cantidadEntregada: 4, cantidadRechazada: 1 }], []);
check('entregada + rechazada distinta de lo despachado: no se manda (ADR-BE-008)', mismatch.ok === false && mismatch.reason === 'quantity-mismatch');
const incomplete = wire.buildRegisterRequest(2, [...lines6, { orderLineId: ids.orderLine2, dispatchedQuantity: 3 }], [{ orderLineId: ids.orderLine, cantidadEntregada: 6, cantidadRechazada: 0 }], []);
check('falta una linea de la entrega: no se manda', incomplete.ok === false && incomplete.reason === 'incomplete-lines');
check('entrega sin lineas: no se manda', wire.buildRegisterRequest(2, [], [], []).reason === 'no-lines');

const returnLines = [
  { noteLineId: ids.noteLine, receivedQuantity: 1, destination: 'quarantine', missingQuantity: 1 },
  { noteLineId: ids.event2, receivedQuantity: 0, destination: 'stock', missingQuantity: 0 },
];
const returnReq = wire.buildConfirmReturnRequest(returnLines, '  llego roto ');
check('POST /confirm-return cumple confirmReturnRequestSchema', confirmReturnRequestSchema.safeParse(returnReq).success);
check('las lineas en 0/0 se descartan y las notas se recortan', returnReq.lines.length === 1 && returnReq.notes === 'llego roto');

const noteWire = {
  id: ids.note,
  noteNumber: 'REM-000001',
  deliveryId: ids.delivery,
  orderId: ids.order,
  orderNumber: 'PED-000392',
  branchId: ids.branch,
  createdAt: '2026-11-26T12:00:00.000Z',
  createdBy: ids.user,
  createdByName: 'Lucia Fernandez',
  evidenceIds: [ids.evidence],
  isTotalRejection: false,
  lines: [
    { id: ids.noteLine, orderLineId: ids.orderLine, sku: 'ACE-GIR-15', name: 'Aceite', offeredQuantity: 6, deliveredQuantity: 4, rejectedQuantity: 2, motivoCode: 'DANADO', motivoText: '', inReturnTransitQuantity: 2, pendingReturnQuantity: 2 },
  ],
};
check('el remito de ejemplo cumple deliveryNoteSchema', deliveryNoteSchema.safeParse(noteWire).success);
const note = wire.deliveryNoteFromWire(noteWire);
check('remito: numero, linea y lo pendiente de volver', note.noteNumber === 'REM-000001' && note.lines[0].id === ids.noteLine && note.lines[0].pendingReturnQuantity === 2 && note.lines[0].cantidadEnTransitoDeRetorno === 2);
check('remito: cantidades y motivo en el vocabulario del front', note.lines[0].cantidadOfrecida === 6 && note.lines[0].cantidadEntregada === 4 && note.lines[0].cantidadRechazada === 2 && note.lines[0].motivoRechazo === 'DANADO');

// ------------------------------------------------------------
// Confirmar la devolucion en el mock real (registrar -> remito con retorno -> confirmar en partes)
// ------------------------------------------------------------
const EMPRESA = 'company-001';
const catalog = await getMotivoCatalog(EMPRESA, 'rechazo');
const motivoRetorno = catalog.find((m) => m.disparaLogisticaInversa && m.codigo !== 'OTRO');
check('el catalogo de rechazo tiene un motivo que dispara logistica inversa', motivoRetorno !== undefined);

const { ORDERS_MOCK_DATA } = await import('../../src/data/mock/orders.data.ts');
const { LOGISTICS_MOCK_DATA } = await import('../../src/data/mock/logistics.data.ts');
const enRuta = LOGISTICS_MOCK_DATA.find((d) => d.status === 'EN_TRANSITO');
const orden = ORDERS_MOCK_DATA.find((o) => o.id === enRuta.orderId);
const linea = orden.items[0];
const pendiente = linea.quantity - linea.cantidadEntregada;
const rechazar = Math.min(3, pendiente);
const registrada = await service.registrarEntrega(
  EMPRESA,
  'key-be6-1',
  enRuta.id,
  [{ orderLineId: linea.id, cantidadEntregada: pendiente - rechazar, cantidadRechazada: rechazar, motivoCodigo: motivoRetorno.codigo }],
  [],
  'Smoke'
);
check('registrar con un rechazo que vuelve crea el remito', registrada.success === true && registrada.note !== undefined);
const mockNote = registrada.note;
check('el remito deja lo rechazado en transito de retorno', mockNote.lines[0].cantidadEnTransitoDeRetorno === rechazar);
const fetched = await service.fetchDeliveryNotesForDelivery(EMPRESA, enRuta.id);
check('el remito se lee por la funcion async de la pantalla', fetched.length === 1 && fetched[0].id === mockNote.id);

const keyOf = mockNote.lines[0].id ?? mockNote.lines[0].orderLineId;
const tooMuch = await service.confirmDeliveryNoteReturn(mockNote.id, [{ noteLineId: keyOf, receivedQuantity: rechazar, destination: 'stock', missingQuantity: 1 }], '');
check('confirmar mas que el pendiente de retorno se rechaza (over-return)', tooMuch.success === false && tooMuch.reason === 'over-return');
const part1 = await service.confirmDeliveryNoteReturn(mockNote.id, [{ noteLineId: keyOf, receivedQuantity: 1, destination: 'quarantine', missingQuantity: 0 }], 'parcial');
check('se confirma en partes: baja lo pendiente', part1.success === true && part1.note.lines[0].pendingReturnQuantity === rechazar - 1);
const part2 = await service.confirmDeliveryNoteReturn(mockNote.id, [{ noteLineId: keyOf, receivedQuantity: rechazar - 1, destination: 'stock', missingQuantity: 0 }], '');
check('al agotar el pendiente queda en 0', part2.success === true && part2.note.lines[0].pendingReturnQuantity === 0);
const part3 = await service.confirmDeliveryNoteReturn(mockNote.id, [{ noteLineId: keyOf, receivedQuantity: 1, destination: 'stock', missingQuantity: 0 }], '');
check('ya sin pendiente, otra confirmacion se rechaza', part3.success === false && part3.reason === 'over-return');
const missing = await service.confirmDeliveryNoteReturn('remito-inexistente', [{ noteLineId: keyOf, receivedQuantity: 1, destination: 'stock', missingQuantity: 0 }], '');
check('un remito que no existe: not-found', missing.success === false && missing.reason === 'not-found');
const detail = await service.fetchDeliveryDetail(enRuta.id);
check('el detalle de la entrega en mock sale del store (finalizada)', detail?.status === 'FINALIZADO');

console.log(failures === 0 ? '\nTodas las verificaciones pasaron.' : `\n${failures} verificacion(es) fallaron.`);
process.exitCode = failures === 0 ? 0 : 1;
