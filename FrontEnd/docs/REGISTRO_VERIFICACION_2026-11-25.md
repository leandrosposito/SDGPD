# Registro de verificación en navegador — 2026-11-25

**Qué es:** la primera corrida en Chrome (extensión Claude in Chrome, `vite` en puerto 5199 sobre un worktree de la rama `avance-be4` con los cambios sin commitear; modo mock, sin `VITE_HTTP_SERVICES`) de puntos de `VERIFICACION_PENDIENTE_UNIFICADA.md`. Los resultados por punto están en la tabla de ese archivo. Acá quedan lo que se encontró y lo que se corrigió. No es la corrida completa: son 5 de los 42 puntos más el alta de pedido; el resto sigue "No ejecutado".

## Barrido de rutas
Las 13 rutas (`/`, `/pedidos`, `/inventario`, `/clientes`, `/proveedores`, `/compras`, `/logistica`, `/viajes`, `/vehiculos`, `/choferes`, `/caja`, `/analitica`, `/settings`) renderizan sin pantalla de error del `ErrorBoundary`. No se leyó la consola de cada una.

## Hallazgos y correcciones (ambos preexistentes, no de BE-3 ni de ADR-016)

1. **Botones y selects de modal sin estilo si no se visitó `/clientes`.** 16 archivos de 7 módulos (compras, pedidos, inventario, proveedores, settings, caja, clientes) usan `client-modal-btn*` y `client-form-*`, pero esas reglas vivían en `modules/clients/components/create-client/CreateClient.css`, que solo se carga con el chunk lazy de clientes (code-splitting de la Tanda 10A). En `/compras` recién cargada, "Cancelar / Guardar Borrador / Emitir Orden de Compra" salían con `color: rgb(0,0,0)` sobre fondo oscuro y sin borde, y los `<select>` del modal de OC salían nativos. **Corrección:** el archivo pasó a `src/shared/components/ui/ModalForm.css` (`git mv`), importado desde `AppShell.tsx` (carga eager) y desde `CreateClientModal.tsx`. Verificado después: color `rgb(155,142,196)` y el primario con fondo violeta. Gate 8: `ARQUITECTURA.md` debe reflejar la ubicación nueva (ver más abajo).
2. **Resultados de búsqueda ilegibles (cliente en el alta de pedido, producto en el alta de OC).** `.co-client-matches__item` y `.po-product-matches__item` son `<button>` sin `color`, y `reset.css` no lo heredaba: texto negro sobre el desplegable oscuro. **Corrección:** `button { color: inherit }` en `src/styles/reset.css`. Verificado en pantalla.

## Observaciones sin corregir
- El alta de pedido permite confirmar con Vendedor y Forma de pago en "Seleccionar…": el pedido nuevo (PED-000392) quedó con esas celdas vacías. Es de producto (¿obligatorios?). Se anota como pendiente nuevo.
- El número de las OC creadas desde el front es `po-<timestamp>` (por ejemplo `po-1795629578779`), no un correlativo como el de pedidos (`PED-000392`, ADR-014). Preexistente, mock.
- Con el contraste de algunos textos terciarios (teléfonos en Proveedores, botones "Generar OC" en gris) no se llegó a una conclusión: no se midió.

## Gates tras las correcciones (worktree fuera de OneDrive)
`tsc -b` limpio, `eslint .` limpio, `vite build` exitoso.

---

# Segunda corrida (2026-11-25): P-06 a P-42 del checklist unificado

Mismo método (Chrome + `vite` sobre el worktree, mock; escenarios B, C y D del `.env.local.ejemplo-verificacion` con reinicio del servidor). Los resultados por punto están en la tabla de `VERIFICACION_PENDIENTE_UNIFICADA.md`: 30 en "OK" o "OK parcial", 1 "No ejecutado" (P-31, no se puede ver un frame de datos viejos con capturas). Varios son "parcial" porque el original pide recorrer todos los listados o dejar un archivo descargado, y no se hizo.

## Bugs encontrados y corregidos (todos preexistentes)

3. **Caja: un ingreso se guardaba con categoría de egreso.** `NewTransactionModal` arrancaba con `category = 'gasto'` y tipo Ingreso; el select mostraba "Cobro a Cliente" (primera opción del tipo) pero se guardaba `gasto`. Tampoco se reponía la categoría al cambiar de tipo. **Corrección:** categoría por defecto por tipo (`DEFAULT_CATEGORY`), `handleTypeChange` y reposición al abrir. Verificado: "COBRO A CLIENTE".
4. **Caja: "Guardar y Cargar Otro" cerraba el modal.** `CashPage.handleSaveTransaction` cerraba siempre. **Corrección:** `onSave(data, { keepOpen })`. Verificado: el modal queda abierto y limpio.
5. **Caja: "Análisis de Gastos" mostraba códigos crudos** (supplier, advance, expense). **Corrección:** `modules/cash/cashCategoryLabels.ts` (etiqueta y variante de cada categoría), usado por la tabla del Libro Diario y por el widget (se borró el `switch` duplicado de la tabla).
6. **Tokens de CSS que nunca se definieron** (`--border-color` 24 usos, `--color-accent-primary` 14, `--text-secondary`, `--accent`, `--bg-subtle`, `--surface-hover`, `--shadow-xl`, `--font-mono`, `--warning`…). Sin definición, el navegador usa el fallback claro que traen o ninguno: la lista de archivos de evidencia en "Registrar entrega" tenía texto claro sobre fondo `#f4f4f5`, y los modales no tenían sombra. **Corrección:** alias en `styles/variables.css` hacia los tokens reales (`--color-*`), que siguen al tema. Sin tocar los CSS de cada módulo. **No se definió `--color-bg-overlay`** (usado por `Modal.css` y `SidePanel.css`): hoy el fondo se ve atenuado por otro medio y definirlo cambiaría el aspecto; queda anotado en PENDIENTES.
7. **Búsqueda de clientes por CUIT: con guiones no encontraba un CUIT guardado sin guiones** (el contrato acepta ambos formatos y "se guarda como se escribió"). **Corrección:** `cuitMatches` en `clients.filters.ts` compara solo dígitos; lo usan Directorio, selector de cliente, Cuentas Corrientes y Morosos.

## Observaciones sin corregir
- El Dashboard ("Pedidos recientes") usa un dataset distinto al de Pedidos (PED-00377 a 00384 contra PED-00386 a 00391): dos mocks que no se cruzan. Preexistente.
- "Registrar entrega": los inputs numéricos son blancos (sin estilo) y la tabla desborda en horizontal con una columna de motivo. Cosmético.
- La matriz de permisos solo persiste con "Guardar" (BE-1b); el checklist original (P-38) lo daba por automático.
- P-22 (secuencia de estados de un pedido) está desactualizado: tras Preparando el pedido lo mueven las entregas.
- Las OC creadas desde el front tienen id `po-<timestamp>`, no un correlativo.
- El `console.warn` de `oc_branch` inválido se repite 4 veces.
- Los puntos del checklist que piden ver el objeto de `logError` o `afterMs`/`causeCode` no se pueden leer con la herramienta de consola (muestra `Object`).

## Qué NO se verificó
Descargas reales de archivos (P-39), polling en segundo plano (P-29), selector con 0 y 1 sucursal (P-34), reintento de un archivo en rojo y el límite de 10 MB (P-26), la edición de clientes (P-36), un frame de datos viejos al cambiar de sucursal (P-31).
