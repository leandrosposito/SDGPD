import { asClientId } from '@/shared/types/ids.types'
import type { ClientAccount } from '@/shared/types/client.types'
import { moneyFromNumber } from '@/shared/utils/money'
import { MOCK_PRICE_LIST_IDS } from '@/data/mock/priceLists.data'

// BE-3: el limite de credito es Money; el seed sigue escrito en pesos.
const ars = (value: number) => moneyFromNumber(value, 'ARS')

// ============================================================
// MOCK DATA — Clients (29 cuentas corrientes)
// Fechas de vencimiento relativas a "hoy" (new Date() del sistema),
// mismo criterio que logistics.data.ts, para que los tramos de aging
// (1-30/31-60/61-90/90+) sigan siendo validos sin importar cuando se
// ejecute la app.
//
// Casos de borde a proposito (3.2, ver DECISIONES_TECNICAS.md):
// - cli-001: factura recien vencida (2 dias) — borde del tramo 1-30.
// - cli-004, cli-009, cli-017, cli-022, cli-024: al dia (sin deuda
//   vencida) — no deben aparecer en "Clientes Morosos".
// - cli-006, cli-015, cli-023, cli-027: deuda en varios tramos a la
//   vez — el tramo mostrado debe ser el mas antiguo.
// - cli-007, cli-016: pago parcial — la factura queda abierta por el
//   saldo, no por el total ni en cero.
// - cli-008: saldo a favor (pago excede el total) — no debe aparecer
//   como moroso pese a tener una factura vencida.
// - cli-003, cli-010, cli-023: exceden el limite de credito.
// - cli-011, cli-026: factura NO vencida todavia — no deben aparecer
//   por esa factura (aunque cli-026 si tiene deuda "Con Deuda" legacy).
// - cli-019: ajuste de debito (recargo) que NO se imputa contra
//   ninguna factura ni entra en aging (M2) — la factura vencida de
//   ese cliente queda intacta, sin que el ajuste la reduzca.
// - cli-016: ademas de un pago parcial, un ajuste de credito (nota de
//   credito) que SI se imputa FIFO igual que un pago.
// - cli-030: deuda en DOS monedas a la vez (ARS y USD) mas un pago que
//   solo cubre una de las dos (C1, DECISIONES_TECNICAS.md) — sin este
//   caso el fix de imputacion por moneda no se puede probar. La
//   factura USD (70 dias, tramo 61-90) es mas vieja que la ARS (40
//   dias, tramo 31-60) despues de aplicar el pago parcial en ARS, asi
//   que de paso confirma que el tramo mas antiguo se calcula por
//   cliente y no se ve afectado por en que moneda esta cada factura.
// ============================================================

function shiftDays(date: Date, days: number): Date {
  const shifted = new Date(date)
  shifted.setDate(shifted.getDate() + days)
  return shifted
}

function isoAt(date: Date): string {
  const d = new Date(date)
  d.setHours(10, 0, 0, 0)
  return d.toISOString()
}

const TODAY = new Date()

// dueIn(-15) = vencio hace 15 dias. issuedFor(-15) = fecha de emision
// de una factura con vencimiento en -15 (termino estandar de 30 dias).
function dueIn(days: number): string {
  return isoAt(shiftDays(TODAY, days))
}
function issuedFor(dueDays: number, termDays = 30): string {
  return isoAt(shiftDays(TODAY, dueDays - termDays))
}

export const CLIENTS_MOCK_DATA: ClientAccount[] = [
  // --- Tramo 1-30, borde: vencio hace 2 dias ---
  {
    id: asClientId('cli-001'),
    clientName: 'Almacen La Esquina',
    cuit: '30-71234567-8',
    address: 'Av. Belgrano 1234',
    phone: '11 4321-8765',
    zone: 'Norte',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(100000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 45000,
    totalCredit: 0,
    currentBalance: 45000,
    daysOverdue: 2,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-0101',
        date: issuedFor(-2),
        type: 'invoice',
        dueDate: dueIn(-2),
        description: 'Factura A-0001',
        debit: 45000,
        credit: 0,
        balance: 45000,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 31-60 ---
  {
    id: asClientId('cli-002'),
    clientName: 'Distribuidora San Martin',
    cuit: '30-87654321-9',
    address: 'San Martin 567',
    phone: '11 5555-4444',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(200000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 120000,
    totalCredit: 0,
    currentBalance: 120000,
    daysOverdue: 45,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-0201',
        date: issuedFor(-45),
        type: 'invoice',
        dueDate: dueIn(-45),
        description: 'Factura A-0002',
        debit: 120000,
        credit: 0,
        balance: 120000,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 61-90 + excede limite de credito ---
  {
    id: asClientId('cli-003'),
    clientName: 'Kiosco El Paso (Excedido)',
    cuit: '27-12345678-0',
    address: 'Rivadavia 890',
    phone: '11 2233-4455',
    zone: 'Sur',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(50000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 130000,
    totalCredit: 0,
    currentBalance: 130000,
    daysOverdue: 75,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-0301',
        date: issuedFor(-75),
        type: 'invoice',
        dueDate: dueIn(-75),
        description: 'Factura A-0003',
        debit: 130000,
        credit: 0,
        balance: 130000,
        currency: 'ARS',
      },
    ],
  },
  // --- Al dia: factura vieja, totalmente pagada ---
  {
    id: asClientId('cli-004'),
    clientName: 'Supermercado Lider',
    cuit: '30-11223344-5',
    address: 'San Martin 567',
    phone: '11 5555-4444',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(200000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 150000,
    totalCredit: 150000,
    currentBalance: 0,
    daysOverdue: 0,
    status: 'al-dia',
    transactions: [
      {
        id: 'tx-0401',
        date: issuedFor(-60),
        type: 'invoice',
        dueDate: dueIn(-60),
        description: 'Factura A-0004',
        debit: 150000,
        credit: 0,
        balance: 150000,
        currency: 'ARS',
      },
      {
        id: 'tx-0402',
        date: dueIn(-55),
        type: 'payment',
        description: 'Transferencia Bancaria',
        debit: 0,
        credit: 150000,
        balance: 0,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 90+ ---
  {
    id: asClientId('cli-005'),
    clientName: 'Almacen Don Pedro',
    cuit: '20-22334455-6',
    address: 'Av. Colon 220',
    phone: '11 3344-5566',
    zone: 'Sur',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(80000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 95000,
    totalCredit: 0,
    currentBalance: 95000,
    daysOverdue: 120,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-0501',
        date: issuedFor(-120),
        type: 'invoice',
        dueDate: dueIn(-120),
        description: 'Factura A-0005',
        debit: 95000,
        credit: 0,
        balance: 95000,
        currency: 'ARS',
      },
    ],
  },
  // --- Deuda en varios tramos a la vez (1-30 y 61-90) ---
  {
    id: asClientId('cli-006'),
    clientName: 'Despensa Los Pinos',
    cuit: '30-33445566-7',
    address: 'Sarmiento 111',
    phone: '11 4455-6677',
    zone: 'Norte',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(150000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 90000,
    totalCredit: 0,
    currentBalance: 90000,
    daysOverdue: 75,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-0601',
        date: issuedFor(-75),
        type: 'invoice',
        dueDate: dueIn(-75),
        description: 'Factura A-0006',
        debit: 60000,
        credit: 0,
        balance: 60000,
        currency: 'ARS',
      },
      {
        id: 'tx-0602',
        date: issuedFor(-15),
        type: 'invoice',
        dueDate: dueIn(-15),
        description: 'Factura A-0007',
        debit: 30000,
        credit: 0,
        balance: 90000,
        currency: 'ARS',
      },
    ],
  },
  // --- Pago parcial: la factura queda abierta por el saldo ---
  {
    id: asClientId('cli-007'),
    clientName: 'Kiosco Central',
    cuit: '27-44556677-8',
    address: '25 de Mayo 45',
    phone: '11 5566-7788',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(100000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 60000,
    totalCredit: 20000,
    currentBalance: 40000,
    daysOverdue: 15,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-0701',
        date: issuedFor(-15),
        type: 'invoice',
        dueDate: dueIn(-15),
        description: 'Factura A-0008',
        debit: 60000,
        credit: 0,
        balance: 60000,
        currency: 'ARS',
      },
      {
        id: 'tx-0702',
        date: dueIn(-10),
        type: 'payment',
        description: 'Recibo X-0008 (pago parcial)',
        debit: 0,
        credit: 20000,
        balance: 40000,
        currency: 'ARS',
      },
    ],
  },
  // --- Saldo a favor: el pago excede el total de la factura ---
  {
    id: asClientId('cli-008'),
    clientName: 'Maxikiosco Norte',
    cuit: '30-55667788-9',
    address: 'Mitre 432',
    phone: '11 6677-8899',
    zone: 'Norte',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(100000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 40000,
    totalCredit: 55000,
    currentBalance: -15000,
    daysOverdue: 0,
    status: 'al-dia',
    transactions: [
      {
        id: 'tx-0801',
        date: issuedFor(-10),
        type: 'invoice',
        dueDate: dueIn(-10),
        description: 'Factura A-0009',
        debit: 40000,
        credit: 0,
        balance: 40000,
        currency: 'ARS',
      },
      {
        id: 'tx-0802',
        date: dueIn(-5),
        type: 'payment',
        description: 'Transferencia Bancaria (excede el saldo)',
        debit: 0,
        credit: 55000,
        balance: -15000,
        currency: 'ARS',
      },
    ],
  },
  // --- Al dia: cliente nuevo, sin transacciones ---
  {
    id: asClientId('cli-009'),
    clientName: 'Minimarket Don Jose',
    cuit: '20-66778899-0',
    address: 'Alem 300',
    phone: '11 7788-9900',
    zone: 'Norte',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(60000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 0,
    totalCredit: 0,
    currentBalance: 0,
    daysOverdue: 0,
    status: 'al-dia',
    transactions: [],
  },
  // --- Tramo 90+ + excede limite de credito ---
  {
    id: asClientId('cli-010'),
    clientName: 'Almacen Sur',
    cuit: '30-77889900-1',
    address: 'Peron 998',
    phone: '11 8899-0011',
    zone: 'Sur',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(40000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 90000,
    totalCredit: 0,
    currentBalance: 90000,
    daysOverdue: 150,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-1001',
        date: issuedFor(-150),
        type: 'invoice',
        dueDate: dueIn(-150),
        description: 'Factura A-0010',
        debit: 90000,
        credit: 0,
        balance: 90000,
        currency: 'ARS',
      },
    ],
  },
  // --- Factura NO vencida todavia: no debe aparecer como moroso ---
  {
    id: asClientId('cli-011'),
    clientName: 'Autoservicio La Familia',
    cuit: '27-88990011-2',
    address: 'Urquiza 77',
    phone: '11 9900-1122',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(80000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 35000,
    totalCredit: 0,
    currentBalance: 35000,
    daysOverdue: 0,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-1101',
        date: issuedFor(20),
        type: 'invoice',
        dueDate: dueIn(20),
        description: 'Factura A-0011',
        debit: 35000,
        credit: 0,
        balance: 35000,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 31-60 ---
  {
    id: asClientId('cli-012'),
    clientName: 'Distribuidora del Centro',
    cuit: '30-99001122-3',
    address: 'Av. Rivadavia 2200',
    phone: '11 1122-3344',
    zone: 'Centro',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(150000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 75000,
    totalCredit: 0,
    currentBalance: 75000,
    daysOverdue: 50,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-1201',
        date: issuedFor(-50),
        type: 'invoice',
        dueDate: dueIn(-50),
        description: 'Factura A-0012',
        debit: 75000,
        credit: 0,
        balance: 75000,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 1-30 ---
  {
    id: asClientId('cli-013'),
    clientName: 'Kiosco 24hs',
    cuit: '27-00112233-4',
    address: 'Independencia 456',
    phone: '11 2233-1122',
    zone: 'Sur',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(40000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 22000,
    totalCredit: 0,
    currentBalance: 22000,
    daysOverdue: 8,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-1301',
        date: issuedFor(-8),
        type: 'invoice',
        dueDate: dueIn(-8),
        description: 'Factura A-0013',
        debit: 22000,
        credit: 0,
        balance: 22000,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 61-90 ---
  {
    id: asClientId('cli-014'),
    clientName: 'Almacen Norte',
    cuit: '30-11002233-5',
    address: 'Av. Belgrano 3400',
    phone: '11 3322-1100',
    zone: 'Norte',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(90000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 54000,
    totalCredit: 0,
    currentBalance: 54000,
    daysOverdue: 68,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-1401',
        date: issuedFor(-68),
        type: 'invoice',
        dueDate: dueIn(-68),
        description: 'Factura A-0014',
        debit: 54000,
        credit: 0,
        balance: 54000,
        currency: 'ARS',
      },
    ],
  },
  // --- Deuda en varios tramos a la vez (31-60 y 90+) ---
  {
    id: asClientId('cli-015'),
    clientName: 'Supermercado El Sol',
    cuit: '30-22003344-6',
    address: 'San Martin 890',
    phone: '11 4433-2211',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(150000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 110000,
    totalCredit: 0,
    currentBalance: 110000,
    daysOverdue: 110,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-1501',
        date: issuedFor(-110),
        type: 'invoice',
        dueDate: dueIn(-110),
        description: 'Factura A-0015',
        debit: 70000,
        credit: 0,
        balance: 70000,
        currency: 'ARS',
      },
      {
        id: 'tx-1502',
        date: issuedFor(-40),
        type: 'invoice',
        dueDate: dueIn(-40),
        description: 'Factura A-0016',
        debit: 40000,
        credit: 0,
        balance: 110000,
        currency: 'ARS',
      },
    ],
  },
  // --- Pago parcial + ajuste de credito (ambos se imputan FIFO) ---
  {
    id: asClientId('cli-016'),
    clientName: 'Despensa Rivadavia',
    cuit: '27-33004455-7',
    address: 'Rivadavia 1500',
    phone: '11 5544-3322',
    zone: 'Sur',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(100000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 80000,
    totalCredit: 40000,
    currentBalance: 40000,
    daysOverdue: 25,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-1601',
        date: issuedFor(-25),
        type: 'invoice',
        dueDate: dueIn(-25),
        description: 'Factura A-0017',
        debit: 80000,
        credit: 0,
        balance: 80000,
        currency: 'ARS',
      },
      {
        id: 'tx-1602',
        date: dueIn(-18),
        type: 'payment',
        description: 'Recibo X-0017 (pago parcial)',
        debit: 0,
        credit: 30000,
        balance: 50000,
        currency: 'ARS',
      },
      {
        id: 'tx-1603',
        date: dueIn(-12),
        type: 'adjustment',
        description: 'Nota de Credito NC-0002 (descuento por volumen)',
        debit: 0,
        credit: 10000,
        balance: 40000,
        currency: 'ARS',
      },
    ],
  },
  // --- Al dia: factura vieja totalmente pagada ---
  {
    id: asClientId('cli-017'),
    clientName: 'Kiosco Belgrano',
    cuit: '30-44005566-8',
    address: 'Av. Belgrano 800',
    phone: '11 6655-4433',
    zone: 'Norte',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(70000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 60000,
    totalCredit: 60000,
    currentBalance: 0,
    daysOverdue: 0,
    status: 'al-dia',
    transactions: [
      {
        id: 'tx-1701',
        date: issuedFor(-100),
        type: 'invoice',
        dueDate: dueIn(-100),
        description: 'Factura A-0018',
        debit: 60000,
        credit: 0,
        balance: 60000,
        currency: 'ARS',
      },
      {
        id: 'tx-1702',
        date: dueIn(-95),
        type: 'payment',
        description: 'Efectivo',
        debit: 0,
        credit: 60000,
        balance: 0,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 1-30 ---
  {
    id: asClientId('cli-018'),
    clientName: 'Distribuidora Mitre',
    cuit: '27-55006677-9',
    address: 'Mitre 200',
    phone: '11 7766-5544',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(120000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 38000,
    totalCredit: 0,
    currentBalance: 38000,
    daysOverdue: 20,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-1801',
        date: issuedFor(-20),
        type: 'invoice',
        dueDate: dueIn(-20),
        description: 'Factura A-0019',
        debit: 38000,
        credit: 0,
        balance: 38000,
        currency: 'ARS',
      },
    ],
  },
  // --- Ajuste de debito (recargo) que NO se imputa ni entra en aging ---
  {
    id: asClientId('cli-019'),
    clientName: 'Almacen Alberdi',
    cuit: '30-66007788-0',
    address: 'Alberdi 640',
    phone: '11 8877-6655',
    zone: 'Sur',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(100000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 75000,
    totalCredit: 0,
    currentBalance: 75000,
    daysOverdue: 50,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-1901',
        date: issuedFor(-50),
        type: 'invoice',
        dueDate: dueIn(-50),
        description: 'Factura A-0020',
        debit: 70000,
        credit: 0,
        balance: 70000,
        currency: 'ARS',
      },
      {
        id: 'tx-1902',
        date: dueIn(-30),
        type: 'adjustment',
        description: 'Nota de Debito ND-0001 (recargo administrativo)',
        debit: 5000,
        credit: 0,
        balance: 75000,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 61-90 ---
  {
    id: asClientId('cli-020'),
    clientName: 'Minimarket Urquiza',
    cuit: '27-77008899-1',
    address: 'Urquiza 990',
    phone: '11 9988-7766',
    zone: 'Norte',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(60000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 48000,
    totalCredit: 0,
    currentBalance: 48000,
    daysOverdue: 80,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-2001',
        date: issuedFor(-80),
        type: 'invoice',
        dueDate: dueIn(-80),
        description: 'Factura A-0021',
        debit: 48000,
        credit: 0,
        balance: 48000,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 90+, monto grande ---
  {
    id: asClientId('cli-021'),
    clientName: 'Kiosco Sarmiento',
    cuit: '30-88009900-2',
    address: 'Sarmiento 1200',
    phone: '11 0099-8877',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(300000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 250000,
    totalCredit: 0,
    currentBalance: 250000,
    daysOverdue: 200,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-2101',
        date: issuedFor(-200),
        type: 'invoice',
        dueDate: dueIn(-200),
        description: 'Factura A-0022',
        debit: 250000,
        credit: 0,
        balance: 250000,
        currency: 'ARS',
      },
    ],
  },
  // --- Al dia: sin transacciones ---
  {
    id: asClientId('cli-022'),
    clientName: 'Autoservicio Moreno',
    cuit: '27-99001100-3',
    address: 'Moreno 340',
    phone: '11 1100-9988',
    zone: 'Sur',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(50000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 0,
    totalCredit: 0,
    currentBalance: 0,
    daysOverdue: 0,
    status: 'al-dia',
    transactions: [],
  },
  // --- Multi-tramo (1-30 y 31-60) + excede limite de credito ---
  {
    id: asClientId('cli-023'),
    clientName: 'Distribuidora Alem',
    cuit: '30-00112200-4',
    address: 'Alem 780',
    phone: '11 2211-0099',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(60000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 75000,
    totalCredit: 0,
    currentBalance: 75000,
    daysOverdue: 40,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-2301',
        date: issuedFor(-40),
        type: 'invoice',
        dueDate: dueIn(-40),
        description: 'Factura A-0023',
        debit: 45000,
        credit: 0,
        balance: 45000,
        currency: 'ARS',
      },
      {
        id: 'tx-2302',
        date: issuedFor(-10),
        type: 'invoice',
        dueDate: dueIn(-10),
        description: 'Factura A-0024',
        debit: 30000,
        credit: 0,
        balance: 75000,
        currency: 'ARS',
      },
    ],
  },
  // --- Al dia: factura vieja pagada al contado ---
  {
    id: asClientId('cli-024'),
    clientName: 'Almacen Peron',
    cuit: '27-11223300-5',
    address: 'Peron 450',
    phone: '11 3300-2211',
    zone: 'Norte',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(80000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 50000,
    totalCredit: 50000,
    currentBalance: 0,
    daysOverdue: 0,
    status: 'al-dia',
    transactions: [
      {
        id: 'tx-2401',
        date: issuedFor(-90),
        type: 'invoice',
        dueDate: dueIn(-90),
        description: 'Factura A-0025',
        debit: 50000,
        credit: 0,
        balance: 50000,
        currency: 'ARS',
      },
      {
        id: 'tx-2402',
        date: dueIn(-88),
        type: 'payment',
        description: 'Efectivo',
        debit: 0,
        credit: 50000,
        balance: 0,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 31-60 ---
  {
    id: asClientId('cli-025'),
    clientName: 'Kiosco Independencia',
    cuit: '30-22334400-6',
    address: 'Independencia 900',
    phone: '11 4400-3322',
    zone: 'Sur',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(60000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 41000,
    totalCredit: 0,
    currentBalance: 41000,
    daysOverdue: 55,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-2501',
        date: issuedFor(-55),
        type: 'invoice',
        dueDate: dueIn(-55),
        description: 'Factura A-0026',
        debit: 41000,
        credit: 0,
        balance: 41000,
        currency: 'ARS',
      },
    ],
  },
  // --- Al dia, con factura NO vencida ademas de una vieja ya pagada ---
  {
    id: asClientId('cli-026'),
    clientName: 'Supermercado Rivadavia',
    cuit: '27-33445500-7',
    address: 'Rivadavia 2100',
    phone: '11 5500-4433',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(150000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 140000,
    totalCredit: 80000,
    currentBalance: 60000,
    daysOverdue: 0,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-2601',
        date: issuedFor(-60),
        type: 'invoice',
        dueDate: dueIn(-60),
        description: 'Factura A-0027',
        debit: 80000,
        credit: 0,
        balance: 80000,
        currency: 'ARS',
      },
      {
        id: 'tx-2602',
        date: dueIn(-55),
        type: 'payment',
        description: 'Transferencia Bancaria',
        debit: 0,
        credit: 80000,
        balance: 0,
        currency: 'ARS',
      },
      {
        id: 'tx-2603',
        date: issuedFor(15),
        type: 'invoice',
        dueDate: dueIn(15),
        description: 'Factura A-0028',
        debit: 60000,
        credit: 0,
        balance: 60000,
        currency: 'ARS',
      },
    ],
  },
  // --- Deuda en varios tramos a la vez (61-90 y 90+) ---
  {
    id: asClientId('cli-027'),
    clientName: 'Distribuidora Belgrano',
    cuit: '30-44556600-8',
    address: 'Av. Belgrano 5500',
    phone: '11 6600-5544',
    zone: 'Norte',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(120000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 100000,
    totalCredit: 0,
    currentBalance: 100000,
    daysOverdue: 130,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-2701',
        date: issuedFor(-130),
        type: 'invoice',
        dueDate: dueIn(-130),
        description: 'Factura A-0029',
        debit: 65000,
        credit: 0,
        balance: 65000,
        currency: 'ARS',
      },
      {
        id: 'tx-2702',
        date: issuedFor(-70),
        type: 'invoice',
        dueDate: dueIn(-70),
        description: 'Factura A-0030',
        debit: 35000,
        credit: 0,
        balance: 100000,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 1-30 ---
  {
    id: asClientId('cli-028'),
    clientName: 'Almacen San Martin (Sur)',
    cuit: '27-55667700-9',
    address: 'San Martin 3300',
    phone: '11 7700-6655',
    zone: 'Sur',
    sellerName: 'Ramirez, Carlos',
    creditLimit: ars(40000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 18000,
    totalCredit: 0,
    currentBalance: 18000,
    daysOverdue: 5,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-2801',
        date: issuedFor(-5),
        type: 'invoice',
        dueDate: dueIn(-5),
        description: 'Factura A-0031',
        debit: 18000,
        credit: 0,
        balance: 18000,
        currency: 'ARS',
      },
    ],
  },
  // --- Tramo 1-30 ---
  {
    id: asClientId('cli-029'),
    clientName: 'Kiosco La Paz',
    cuit: '30-66778800-0',
    address: 'La Paz 210',
    phone: '11 8800-7766',
    zone: 'Centro',
    sellerName: 'Gonzalez, Maria',
    creditLimit: ars(50000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 27000,
    totalCredit: 0,
    currentBalance: 27000,
    daysOverdue: 12,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-2901',
        date: issuedFor(-12),
        type: 'invoice',
        dueDate: dueIn(-12),
        description: 'Factura A-0032',
        debit: 27000,
        credit: 0,
        balance: 27000,
        currency: 'ARS',
      },
    ],
  },
  // --- Deuda en dos monedas a la vez (ARS y USD), pago que solo cubre
  // una de las dos (C1: prueba que la imputacion no cruza monedas) ---
  {
    id: asClientId('cli-030'),
    clientName: 'Comercial Multimoneda SRL',
    cuit: '30-90112233-4',
    address: 'Av. Libertador 4400',
    phone: '11 2200-3311',
    zone: 'Centro',
    sellerName: 'Ramirez, Carlos',
    // totalDebit/totalCredit/currentBalance son campos legacy de la
    // cuenta (M8, sin split por moneda) — se dejan como suma nominal,
    // igual que en el resto del mock; no representan un monto real en
    // una moneda especifica, tal cual ya funcionaban antes de esta
    // tarea.
    creditLimit: ars(90000),
    priceListId: MOCK_PRICE_LIST_IDS.mayorista,
    saleCondition: 'Contado',
    // Tanda 16 (PENDIENTES.md item 15): mismo criterio que el backfill
    // de priceList/saleCondition en Tanda 12 — valores uniformes en
    // los 30 registros semilla, iguales a los defaults del formulario
    // (no hay dato de negocio real detras para variarlos).
    tradeName: '',
    ivaCondition: 'Responsable Inscripto',
    email: '',
    googleMapsLink: '',
    deliveryAddressSameAsFiscal: true,
    deliveryAddress: '',
    deliveryReferences: '',
    businessCategory: 'Kiosco',
    notes: '',
    isActive: true,
    totalDebit: 51000,
    totalCredit: 20000,
    currentBalance: 31000,
    daysOverdue: 70,
    status: 'con-deuda',
    transactions: [
      {
        id: 'tx-3001',
        date: issuedFor(-70),
        type: 'invoice',
        dueDate: dueIn(-70),
        description: 'Factura A-0033 (exportacion)',
        debit: 1000,
        credit: 0,
        balance: 1000,
        currency: 'USD',
      },
      {
        id: 'tx-3002',
        date: issuedFor(-40),
        type: 'invoice',
        dueDate: dueIn(-40),
        description: 'Factura A-0034',
        debit: 50000,
        credit: 0,
        balance: 51000,
        currency: 'ARS',
      },
      {
        id: 'tx-3003',
        date: dueIn(-30),
        type: 'payment',
        description: 'Transferencia Bancaria (ARS, pago parcial — no toca la factura en USD)',
        debit: 0,
        credit: 20000,
        balance: 31000,
        currency: 'ARS',
      },
    ],
  },
]
