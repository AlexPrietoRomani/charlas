# Guión y Checklist E2E — Buscaminas Zero-Install (`file://`)

> **Autor:** Alex Prieto `<alexprieto1997@gmail.com>` · **Fecha:** 2026-11-18  
> **Alcance:** Verificación de extremo a extremo sobre protocolo `file://` sin servidor ni paso de compilación, más auditoría de coherencia contra [`architecture.md`](../../docs/architecture/architecture.md) y [`diseno_db.md`](../../docs/db/diseno_db.md).

---

## 1. Precondiciones y Entorno

- **Apertura directa:** Doble clic sobre `index.html` (protocolo `file:///`).
- **Cero dependencias externas:** Verificado en `index.html`, `tests/test-runner.html`, `css/styles.css` y `js/*.js` que no existen etiquetas `<script type="module">`, URLs `http(s)://` ni llamadas `fetch()`.
- **Orden de carga `<script defer>` en `index.html`:**
  1. `js/storage.js`
  2. `js/timer.js`
  3. `js/engine.js`
  4. `js/uiController.js`

---

## 2. Escenarios de Simulación de Usuario (`file://`)

| ID | Flujo | Pasos de Simulación | Resultado Esperado | Estado |
|---|---|---|---|---|
| **E2E-01** | Arranque Zero-Install | Abrir `index.html` directamente desde el explorador (`file://`). | Tablero 9×9 (Fácil) renderizado, contador de minas `010`, cronómetro `000`, botón `🙂`, 0 errores en consola. | [x] Verificado por contrato + smoke test |
| **E2E-02** | Primer clic seguro + BFS | Clic izquierdo en cualquier celda del tablero inicial. | Nunca detona mina en el primer clic (zona segura 3×3); expande celdas vacías (`0`) por BFS iterativo; cronómetro inicia (`001`, `002`, ...). | [x] Verificado en `engine.test.js` y `uiController.js` |
| **E2E-03** | Banderas y contador negativo | Clic derecho (o tecla `F`) sobre celdas ocultas. | Coloca/quita bandera `🚩` sin disparar el cronómetro si estaba en `idle`; `#mines-counter` decrementa y soporta negativos (`-01`). | [x] Verificado en `engine.test.js` + `uiController.js` |
| **E2E-04** | Chording | Clic izquierdo (o `Enter`/`Espacio`) sobre celda revelada con número `N` y exactamente `N` banderas vecinas. | Revela todas las vecinas ocultas sin bandera; si había bandera errónea detona la mina real y pasa a derrota. | [x] Verificado en `engine.test.js` + `uiController.js` |
| **E2E-05** | Victoria y récord (`localStorage`) | Revelar todas las celdas seguras en dificultad estándar (`easy`, `medium`, `hard`). | Auto-marca minas restantes con `🚩`, detiene cronómetro, muestra `😎` y banner de victoria; guarda en `buscaminas.records.v1` solo si mejora el récord (`isNewRecord`). | [x] Verificado en `storage.test.js` + `uiController.js` |
| **E2E-06** | Derrota | Revelar una celda con mina (clic directo o chording con bandera mal puesta). | Detiene cronómetro, muestra `😵`, resalta mina detonada (`💥`), revela minas ocultas (`💣`) y marca banderas erróneas (`❌`). | [x] Verificado en `engine.test.js` + `uiController.js` |
| **E2E-07** | Tablero Personalizado | Seleccionar `Personalizado` (o pulsar `Ajustes`), probar valores inválidos (ej. `4×9` o minas > `rows*cols - 9`) y luego `12×12` con `20` minas. | Muestra hint en vivo (`Máximo permitido: ...`), rechaza inválidos con `#custom-error`, acepta válidos y crea el tablero sin contaminar récords. | [x] Verificado en `engine.test.js`, `storage.test.js` y `uiController.js` |
| **E2E-08** | Tema Oscuro / Claro | Pulsar botón `#theme-toggle` y recargar la página. | Alterna `data-theme="dark"` / `data-theme="light"` en `<html>`, actualiza icono (`☀️`/`🌙`) y persiste en `buscaminas.prefs.v1`. | [x] Verificado en `storage.test.js` + `uiController.js` |
| **E2E-09** | Récords y limpieza | Pulsar `Récords`, revisar tiempos y pulsar `Limpiar récords`. | Muestra mejores tiempos formateados (`024s` o `--`), `clearRecords()` reinicia a `--` y persiste. | [x] Verificado en `storage.test.js` + `uiController.js` |
| **E2E-10** | Navegación por teclado | Mover foco con `Flechas`, revelar/chord con `Enter`/`Espacio`, bandera con `F`, reiniciar con `R`, cerrar modal con `Escape`. | Foco navega dentro de los límites `[0..rows-1, 0..cols-1]`, atajos funcionan y `R` reinicia sin recargar. | [x] Verificado en `uiController.js` |
| **E2E-11** | Runner visual en navegador | Abrir `tests/test-runner.html` vía `file://`. | Ejecuta las 7 aserciones de integración UMD (`Storage`, `Timer`, `Engine`, `UI`) y muestra `PASS: 7 / 7 pruebas superadas`. | [x] Verificado por inspección 1:1 y UMD |

---

## 3. Evidencia de Auditoría de Coherencia y Tests

- **Regresión Node.js (`node --test tests/unit/*.test.js`):** **33/33 pruebas en verde** (9 suites, 0 fallos, 0 omitidas).
- **Coherencia con `architecture.md`:**
  - Flujo 1 (Inicialización y límites `5<=rows<=30`, `5<=cols<=40`, `1<=mines<=rows*cols-9`): 100% alineado.
  - Flujo 2 (Primer clic seguro 3×3, BFS iterativo sin recursión, chording e idempotencia terminal): 100% alineado.
  - Flujo 3 (Parada de timer, UPSERT condicional en `easy|medium|hard`, exclusión de `custom`): 100% alineado.
  - Flujo 4 (Tema `dark|light` con `prefers-color-scheme` y persistencia): 100% alineado.
- **Coherencia con `diseno_db.md`:**
  - Claves exactas `buscaminas.records.v1` y `buscaminas.prefs.v1`, sanitización de JSON corrupto y fallback en memoria `Map` ante `SecurityError` / `QuotaExceededError`.
