// El CUIT se guarda como se escribio (con o sin guiones, contrato de clients), asi que la busqueda
// compara solo los digitos: "20-12345678-6" encuentra "20123456786" y al reves. Un solo lugar:
// lo usan el Directorio, el selector de cliente, Cuentas Corrientes y Morosos.
export function cuitMatches(cuit: string, search: string): boolean {
  const digits = search.replace(/\D/g, '')
  return (
    cuit.toLowerCase().includes(search) ||
    (digits !== '' && cuit.replace(/\D/g, '').includes(digits))
  )
}

export function matchesSearch(text: string, cuit: string, search: string | undefined): boolean {
  if (!search || !search.trim()) return true
  const q = search.trim().toLowerCase()
  return text.toLowerCase().includes(q) || cuitMatches(cuit, q)
}
