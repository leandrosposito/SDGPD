// ============================================================
// Smoke script — Cierre de Caja (RF-TES-004, 2026-11-25). Ejercita el codigo REAL:
// - shared/utils/cashClosing.ts: la diferencia contado - sistema en centavos (sin errores de float),
//   sobrante / faltante / sin diferencia, y la validacion del monto contado;
// - modules/cash/api/cash.service.ts (mock): closeCash genera solo el ajuste (ingreso por sobrante,
//   egreso por faltante, de la diferencia exacta), el cierre es definitivo (un segundo cierre se
//   rechaza), bloquea los movimientos nuevos, y no deja el saldo inconsistente.
//
// Correr con: node scripts/smoke/cash-closing.smoke.mjs (desde FrontEnd/).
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
    // Imports relativos sin extension dentro de src/ (ej. httpClient.ts
    // -> './ApiError'): Vite los resuelve, Node no.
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

const { computeCashClosingDifference, isValidCountedAmount } = await import(
  '../../src/shared/utils/cashClosing.ts'
);
const service = await import('../../src/modules/cash/api/cash.service.ts');

// ------------------------------------------------------------
// La cuenta pura
// ------------------------------------------------------------
const balanced = computeCashClosingDifference(170000, 170000);
check('sin diferencia', balanced.kind === 'balanced' && balanced.difference === 0);
const surplus = computeCashClosingDifference(170000, 170500.5);
check('sobrante: positivo y exacto al centavo', surplus.kind === 'surplus' && surplus.difference === 500.5);
const shortage = computeCashClosingDifference(170000, 169000);
check('faltante: negativo', shortage.kind === 'shortage' && shortage.difference === -1000);
check(
  'el float no inventa una diferencia (0.1 + 0.2 contra 0.3)',
  computeCashClosingDifference(0.1 + 0.2, 0.3).kind === 'balanced'
);
check('monto valido: cero y dos decimales', isValidCountedAmount(0) && isValidCountedAmount(12.34));
check(
  'monto invalido: negativo, NaN, infinito y tres decimales',
  !isValidCountedAmount(-1) &&
    !isValidCountedAmount(Number.NaN) &&
    !isValidCountedAmount(Number.POSITIVE_INFINITY) &&
    !isValidCountedAmount(1.234)
);

// ------------------------------------------------------------
// El servicio (mock real)
// ------------------------------------------------------------
const EMPRESA = 'company-001';
const filters = { empresaId: EMPRESA };
const page = async () => service.getCashTransactionsPage({ page: 1, pageSize: 100, filters });

check('antes de cerrar no hay cierre', (await service.getCashClosing(EMPRESA)) === null);
const before = await page();
const systemBalance = before.aggregates.currentBalance;
const countBefore = before.total;

const invalid = await service.closeCash(EMPRESA, { countedAmount: -5, notes: '' });
check('un monto invalido se rechaza y no cierra', invalid.success === false && invalid.reason === 'invalid-amount' && (await service.getCashClosing(EMPRESA)) === null);

// Faltante de 1000
const result = await service.closeCash(EMPRESA, { countedAmount: systemBalance - 1000, notes: ' faltaron billetes ' });
check('el cierre con faltante se acepta', result.success === true);
check(
  'el cierre guarda sistema, contado y diferencia',
  result.success && result.closing.systemBalance === systemBalance && result.closing.countedAmount === systemBalance - 1000 && result.closing.difference === -1000
);
check('las observaciones se recortan', result.success && result.closing.notes === 'faltaron billetes');
const after = await page();
check('genera UN movimiento de ajuste', after.total === countBefore + 1);
const adjustment = after.items.find(t => t.id === (result.success ? result.closing.adjustmentId : ''));
check(
  'el ajuste por faltante es un EGRESO de la diferencia exacta',
  adjustment !== undefined && adjustment.type === 'expense' && adjustment.amount === 1000 && adjustment.category === 'otros_egresos'
);
check(
  'despues del ajuste el saldo del sistema coincide con lo contado',
  after.aggregates.currentBalance === systemBalance - 1000
);
check('el cierre queda consultable', (await service.getCashClosing(EMPRESA))?.difference === -1000);

const again = await service.closeCash(EMPRESA, { countedAmount: 0, notes: '' });
check('el cierre es definitivo: un segundo cierre se rechaza', again.success === false && again.reason === 'already-closed');

let blocked = false;
try {
  await service.createCashTransaction(EMPRESA, {
    type: 'income',
    category: 'cobro',
    amount: 100,
    description: '',
    entity: 'x',
    linkedVoucher: '',
    time: '10:00',
  });
} catch (error) {
  blocked = error?.status === 409;
}
check('la caja cerrada rechaza movimientos nuevos (409)', blocked);
check('el rechazo no agrego ningun movimiento', (await page()).total === countBefore + 1);

console.log(failures === 0 ? '\nTodas las verificaciones pasaron.' : `\n${failures} verificacion(es) fallaron.`);
process.exitCode = failures === 0 ? 0 : 1;
