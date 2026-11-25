import type { Money } from '@/shared/utils/money'
import { moneyFromNumber } from '@/shared/utils/money'

// ============================================================
// creditLimit — ¿el saldo de la cuenta supera el limite de credito?
//
// BE-3 (ADR-BE-006): `ClientAccount.creditLimit` es Money (centavos +
// moneda) pero `currentBalance` sigue siendo `number` en pesos hasta que la
// cuenta corriente pase al backend (BE-9). Esta funcion es el UNICO lugar
// que compara los dos: pasa el saldo a centavos (en la moneda del limite,
// con el redondeo unico de money()) y compara enteros, nunca floats.
// ============================================================

export function isOverCreditLimit(currentBalance: number, creditLimit: Money): boolean {
  return moneyFromNumber(currentBalance, creditLimit.moneda).centavos > creditLimit.centavos
}
