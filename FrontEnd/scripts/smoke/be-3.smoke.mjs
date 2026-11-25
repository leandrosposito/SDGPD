// ============================================================
// Smoke script — BE-3 (productos, clientes y listas de precios en el
// frontend). Ejercita el codigo REAL de las piezas puras que BE-3 agrego o
// cambio (las que no leen import.meta.env, asi que corren con `node`):
// - shared/utils/money.ts: el puente con el wire de @sdgpd/contracts
//   (`{ amount, currency }` <-> `{ centavos, moneda }`) y moneyToNumber;
// - shared/utils/creditLimit.ts: saldo (number, pesos) contra limite (Money);
// - shared/api/serviceModes.ts: 'products', 'clients' y 'price-lists' exigen 'auth';
// - los mappers de mock de productos y clientes: ida y vuelta con Money y alicuota;
// - modules/clients/clientStatusLabels.ts: el estado es un CODIGO y el texto sale de la tabla;
// - los datos semilla: Money en precios y limite de credito, alicuota 2100, estado codigo;
// - applyPriceList (@sdgpd/contracts): las 3 listas semilla reproducen el 1 / 0.9 / 0.8 que
//   estaba escrito a mano en OrderProductsSection;
// - los schemas del contrato aceptan el wire que arma el frontend.
//
// Lo que NO cubre (pasa por httpClient, que lee import.meta.env): los caminos http de
// products.service / clients.directory — se verifican con typecheck + lint + build.
//
// Correr con: node scripts/smoke/be-3.smoke.mjs (desde FrontEnd/).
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

const { moneyFromNumber, moneyFromWire, moneyToWire, moneyToNumber, multiplyMoney } = await import(
  '../../src/shared/utils/money.ts'
);
const { isOverCreditLimit } = await import('../../src/shared/utils/creditLimit.ts');
const { parseHttpServices, ServiceModesError } = await import(
  '../../src/shared/api/serviceModes.ts'
);
const { productFromDTO, productToDTO, productFormInputToDTO } = await import(
  '../../src/shared/api/products/mapper.ts'
);
const { clientFromDTO, clientToDTO, clientFormInputToDTO } = await import(
  '../../src/modules/clients/api/mapper.ts'
);
const { CLIENT_ACCOUNT_STATUS_LABEL, isClientAccountStatus } = await import(
  '../../src/modules/clients/clientStatusLabels.ts'
);
const { INVENTORY_MOCK_DATA } = await import('../../src/data/mock/inventory.data.ts');
const { CLIENTS_MOCK_DATA } = await import('../../src/data/mock/clients.data.ts');
const { PRICE_LISTS_MOCK_DATA } = await import('../../src/data/mock/priceLists.data.ts');
const contracts = await import('../../../packages/contracts/src/index.ts');

// ------------------------------------------------------------
// 1. Puente con el wire: Money.
// ------------------------------------------------------------
const wirePrice = { amount: 210000, currency: 'ARS' };
const domainPrice = moneyFromWire(wirePrice);
check('moneyFromWire: amount -> centavos, currency -> moneda', domainPrice.centavos === 210000 && domainPrice.moneda === 'ARS');
check('moneyToWire es la inversa de moneyFromWire', JSON.stringify(moneyToWire(domainPrice)) === JSON.stringify(wirePrice));
check('moneyToNumber: 210000 centavos = $2100', moneyToNumber(domainPrice) === 2100);
check('moneyToNumber(moneyFromNumber(1234.56)) no pierde centavos', moneyToNumber(moneyFromNumber(1234.56, 'ARS')) === 1234.56);
let unsupported = null;
try {
  moneyFromWire({ amount: 100, currency: 'EUR' });
} catch (e) {
  unsupported = e;
}
check('moneyFromWire rechaza una moneda que el frontend no modela (EUR)', unsupported instanceof Error);
check('el wire de Money pasa por moneySchema del contrato', contracts.moneySchema.safeParse(moneyToWire(domainPrice)).success);

// ------------------------------------------------------------
// 2. Limite de credito: saldo (pesos) contra Money.
// ------------------------------------------------------------
const limit = moneyFromNumber(100000, 'ARS');
check('isOverCreditLimit: saldo igual al limite NO excede', isOverCreditLimit(100000, limit) === false);
check('isOverCreditLimit: un centavo de mas excede', isOverCreditLimit(100000.01, limit) === true);
check('isOverCreditLimit: saldo menor no excede', isOverCreditLimit(45000, limit) === false);
check('isOverCreditLimit: el float 1.005 no se cuela (se redondea a centavo, una sola vez)', isOverCreditLimit(0.1 + 0.2, moneyFromNumber(0.3, 'ARS')) === false);

// ------------------------------------------------------------
// 3. serviceModes.
// ------------------------------------------------------------
const base = 'auth,session';
for (const name of ['products', 'clients', 'price-lists']) {
  check(`parseHttpServices acepta '${name}' con auth`, parseHttpServices(`${base},${name}`).has(name));
  let err = null;
  try {
    parseHttpServices(name);
  } catch (e) {
    err = e;
  }
  check(`parseHttpServices rechaza '${name}' sin auth`, err instanceof ServiceModesError);
}
check('parseHttpServices sigue aceptando todos los de BE-2 + BE-3 juntos', parseHttpServices(`${base},users,roles,branches,suppliers,vehicles,drivers,motivos,products,clients,price-lists`).size === 12);

// ------------------------------------------------------------
// 4. Productos: seed y mapper del mock.
// ------------------------------------------------------------
const items = INVENTORY_MOCK_DATA.items;
check('seed: los 19 productos tienen cost/price Money en ARS', items.length === 19 && items.every(p => p.cost.moneda === 'ARS' && p.price.moneda === 'ARS' && Number.isInteger(p.cost.centavos) && Number.isInteger(p.price.centavos)));
check('seed: todos los productos existentes llevan alicuota 2100 (21 %)', items.every(p => p.taxRateBp === 2100));
const inv1 = items.find(p => p.id === 'inv-001');
check('seed: inv-001 sigue costando $1500 / $2100 (el seed se escribe en pesos)', inv1.cost.centavos === 150000 && inv1.price.centavos === 210000);
const inv1Back = productFromDTO(productToDTO(inv1));
check(
  'mapper: ida y vuelta dominio -> DTO -> dominio conserva Money y alicuota',
  inv1Back.cost.centavos === inv1.cost.centavos &&
    inv1Back.price.centavos === inv1.price.centavos &&
    inv1Back.price.moneda === 'ARS' &&
    inv1Back.taxRateBp === inv1.taxRateBp &&
    inv1Back.sku === inv1.sku &&
    inv1Back.supplierId === inv1.supplierId
);
check('mapper: el DTO del mock sigue en pesos y lleva la alicuota', productToDTO(inv1).costo === 1500 && productToDTO(inv1).precio === 2100 && productToDTO(inv1).alicuota_iva_bp === 2100);
const { lots: _l, id: _id, ...inv1Form } = inv1;
check('mapper: productFormInputToDTO convierte Money a pesos y manda la alicuota', productFormInputToDTO({ ...inv1Form, taxRateBp: 1050 }).alicuota_iva_bp === 1050 && productFormInputToDTO(inv1Form).precio === 2100);
check('multiplyMoney(costo, stock): valor de stock exacto en centavos', multiplyMoney(inv1.cost, 7).centavos === 1050000);

// ------------------------------------------------------------
// 5. Clientes: seed, mapper y estado como codigo.
// ------------------------------------------------------------
check('seed: los 30 clientes tienen creditLimit Money', CLIENTS_MOCK_DATA.length === 30 && CLIENTS_MOCK_DATA.every(c => c.creditLimit.moneda === 'ARS' && Number.isInteger(c.creditLimit.centavos)));
check('seed: cli-001 limite $100.000 = 10.000.000 centavos', CLIENTS_MOCK_DATA[0].creditLimit.centavos === 10_000_000);
check('seed: el estado de los 30 clientes es un codigo (al-dia / con-deuda), nunca texto', CLIENTS_MOCK_DATA.every(c => isClientAccountStatus(c.status)));
check('seed: ningun cliente conserva el texto viejo "Al dia" / "Con Deuda"', CLIENTS_MOCK_DATA.every(c => c.status !== 'Al dia' && c.status !== 'Con Deuda'));
const priceListIds = new Set(PRICE_LISTS_MOCK_DATA.map(l => l.id));
check('seed: todos los clientes apuntan a una lista de precios que existe (priceListId)', CLIENTS_MOCK_DATA.every(c => priceListIds.has(c.priceListId)));
check('clientStatusLabels: el texto sale de la tabla', CLIENT_ACCOUNT_STATUS_LABEL['al-dia'] === 'Al dia' && CLIENT_ACCOUNT_STATUS_LABEL['con-deuda'] === 'Con Deuda');
check('isClientAccountStatus rechaza un link viejo con "Al dia"', isClientAccountStatus('Al dia') === false && isClientAccountStatus('con-deuda') === true);
const cli1 = CLIENTS_MOCK_DATA[0];
const cli1Back = clientFromDTO(clientToDTO(cli1));
check('mapper: ida y vuelta de un cliente conserva Money, lista de precios y estado codigo', cli1Back.creditLimit.centavos === cli1.creditLimit.centavos && cli1Back.priceListId === cli1.priceListId && cli1Back.status === cli1.status);
check('mapper: el DTO del mock guarda el limite en pesos y la lista por id', clientToDTO(cli1).cuenta.limite_credito === 100000 && clientToDTO(cli1).cuenta.lista_precios_id === cli1.priceListId);
check('mapper: clientFormInputToDTO manda lista_precios_id', clientFormInputToDTO(cli1).lista_precios_id === cli1.priceListId);

// ------------------------------------------------------------
// 6. Listas de precios: applyPriceList reproduce el 1 / 0.9 / 0.8 de antes.
// ------------------------------------------------------------
const byName = Object.fromEntries(PRICE_LISTS_MOCK_DATA.map(l => [l.name, l.percentBp]));
const base2100 = 210000;
check('Minorista (10000 bp) = precio base', contracts.applyPriceList(base2100, byName.Minorista) === 210000);
check('Mayorista (9000 bp) = 0.9 de antes ($2100 -> $1890)', contracts.applyPriceList(base2100, byName.Mayorista) === 189000);
check('Distribuidor (8000 bp) = 0.8 de antes ($2100 -> $1680)', contracts.applyPriceList(base2100, byName.Distribuidor) === 168000);
check('las 3 listas semilla coinciden con las que siembra el backend (nombres)', ['Minorista', 'Mayorista', 'Distribuidor'].every(n => n in byName));

// ------------------------------------------------------------
// 7. Los schemas del contrato aceptan lo que arma el frontend.
// ------------------------------------------------------------
const uuid = '0190c0de-0000-7000-8000-000000000001';
const createProductWire = {
  sku: 'ACE-GIR-15',
  barcode: '7791234567890',
  name: 'Aceite',
  description: '',
  category: 'Aceites',
  unitOfMeasure: 'Botella',
  supplierId: uuid,
  cost: moneyToWire(inv1.cost),
  price: moneyToWire(inv1.price),
  taxRateBp: 2100,
  status: 'active',
};
check('createProductRequestSchema acepta el cuerpo del alta de producto', contracts.createProductRequestSchema.safeParse(createProductWire).success);
check('createProductRequestSchema rechaza costo y precio en monedas distintas', !contracts.createProductRequestSchema.safeParse({ ...createProductWire, price: { amount: 100, currency: 'USD' } }).success);
const createClientWire = {
  clientName: 'Almacen La Esquina',
  cuit: '30-71234567-8',
  priceListId: uuid,
  creditLimit: moneyToWire(cli1.creditLimit),
};
check('createClientRequestSchema acepta el cuerpo minimo del alta de cliente', contracts.createClientRequestSchema.safeParse(createClientWire).success);
check('clientSearchQuerySchema: isActive=true llega como booleano', contracts.clientSearchQuerySchema.parse({ q: 'alm', isActive: 'true', limit: '8' }).isActive === true);
check('productSearchQuerySchema: limit por encima de MAX_SEARCH_LIMIT se rechaza', !contracts.productSearchQuerySchema.safeParse({ q: 'a', limit: String(contracts.MAX_SEARCH_LIMIT + 1) }).success);

if (failures > 0) {
  console.error(`\n${failures} verificacion(es) fallaron.`);
  process.exitCode = 1;
} else {
  console.log('\nTodas las verificaciones pasaron.');
}
