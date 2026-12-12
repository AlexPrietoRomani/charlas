# Buscaminas Zero-Install

> **Autor:** Alex Prieto `<alexprieto1997@gmail.com>`

Juego clásico de Buscaminas 100% client-side, diseñado bajo arquitectura **Zero-Install**: sin servidor local, sin Node.js obligatorio para jugar, sin *bundlers* y sin dependencias externas.

## Cómo jugar (doble clic y listo)

1. Abre la carpeta del proyecto.
2. Haz **doble clic** en [`index.html`](index.html) para abrirlo en tu navegador web (funciona directamente sobre `file://`).

## Características

- **Dificultades estándar:**
  - **Fácil:** 9×9 con 10 minas
  - **Medio:** 16×16 con 40 minas
  - **Difícil:** 16×30 con 99 minas
- **Tablero personalizado:** Configurable entre `5–30` filas, `5–40` columnas y `1` hasta `(filas × columnas) - 9` minas, con validación en vivo.
- **Primer clic seguro garantizado:** La celda inicial y su vecindad 3×3 nunca contienen minas.
- **Chording y expansión BFS iterativa:** Soporte completo incluso en tableros máximos de 30×40.
- **Récords y preferencias locales:** Guarda mejores tiempos (`easy`, `medium`, `hard`) y tema visual en `localStorage` (con *fallback* transparente en memoria si el navegador restringe el almacenamiento).
- **Tema Oscuro / Claro:** Detecta `prefers-color-scheme` y permite alternar manualmente.

## Controles

| Acción | Ratón | Teclado |
|---|---|---|
| Revelar celda / Chording | Clic izquierdo | `Enter` o `Espacio` |
| Colocar / quitar bandera | Clic derecho | `F` |
| Moverse por el tablero | — | `Flechas` (`↑` `↓` `←` `→`) |
| Reiniciar partida | Botón central (`🙂`) | `R` |
| Cerrar modal abierto | Botón `✕` / fondo | `Escape` |

## Pruebas automatizadas

No requiere `npm install`. Con Node.js (v18+):

```powershell
node --test tests/unit/*.test.js
```

También puedes abrir [`tests/test-runner.html`](tests/test-runner.html) con doble clic en tu navegador para ejecutar la verificación visual sobre `file://`.
