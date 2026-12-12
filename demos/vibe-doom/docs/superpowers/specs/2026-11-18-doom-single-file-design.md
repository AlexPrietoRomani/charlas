# Especificación de Diseño: DOOM Autónomo en Un Solo Archivo HTML

**Fecha:** 2026-11-18  
**Entregable principal:** `doom.html` (archivo HTML único, 100% autónomo, sin dependencias externas, ejecutable con doble clic vía `file://`).

---

## 1. Objetivo y Restricciones

Construir un shooter en primera persona estilo DOOM (1993) completamente jugable que corra sin instalar nada, sin servidor web y sin conexión a internet.

### Restricciones técnicas obligatorias
- **Un único archivo**: todo el HTML, CSS y JavaScript reside en `doom.html`.
- **Cero recursos externos**: sin CDN, sin fuentes web, sin imágenes ni archivos de audio externos (`http://`, `https://`, `fetch`).
- **Compatible con `file://`**: debe funcionar abriéndolo directamente con doble clic en navegadores modernos (Chrome, Edge, Firefox).
- **Respaldo de controles sin Pointer Lock**: si el navegador restringe Pointer Lock bajo `file://` o el usuario no usa ratón, los controles por teclado (`← →` para girar, `↑ ↓` o `W A S D` para moverse, `F` / `Ctrl` para disparar) deben permitir jugar de principio a fin.

---

## 2. Arquitectura Interna

Aunque todo el código vive en `doom.html`, el JavaScript se estructura en módulos claramente separados por responsabilidad, comunicados a través del estado del juego (`GameState`):

| Módulo | Responsabilidad | Dependencias |
| :--- | :--- | :--- |
| `Config` | Constantes de resolución (`480x300`), FOV, velocidades, códigos de celda del mapa y balance de armas/enemigos. | Ninguna |
| `Assets` | Generación procedural en memoria de texturas de pared (`64x64`, `Uint32Array`) y sprites pixel-art (`64x64` con canal alfa) para enemigos, pickups, proyectiles, armas y rostro del HUD. | `Config` |
| `AudioFX` | Sintetizador Web Audio API para disparos, impactos, muertes, puertas, pickups, daño y victoria. Inicialización diferida al primer gesto del usuario y degradación silenciosa si no hay soporte. | Ninguna |
| `Levels` | Definiciones declarativas e inmutables de los 3 niveles (grilla 2D, punto de aparición, enemigos, ítems, llaves, puertas, tema visual de techo/suelo/niebla). | `Config` |
| `World` | Instanciación y actualización del estado mutable del nivel activo: jugador, puertas deslizantes (`0..1`), enemigos, proyectiles, pickups, mensajes en pantalla y detección de colisiones deslizantes. | `Config`, `Levels`, `AudioFX` |
| `AI` | Lógica de enemigos: línea de visión por raycast simple, activación por vista o ruido de disparo cercano, persecución esquivando paredes y ataques (*hitscan* o proyectiles). | `World`, `AudioFX` |
| `Renderer` | Motor raycaster 2.5D DDA sobre un único `ImageData` (`480x300`) con sombreado direccional, niebla por distancia, puertas deslizantes, Z-buffer por columna para sprites ordenados de lejos a cerca, arma en primera persona con retroceso/balanceo, minimapa superpuesto y HUD inferior clásico. | `Config`, `Assets`, `World` |
| `Input` | Gestión de teclado, ratón con Pointer Lock opcional, rueda del ratón para cambiar de arma y limpieza automática al perder el foco (`blur`). | Ninguna |
| `Game` | Máquina de estados (`TITLE`, `PLAYING`, `PAUSED`, `LEVEL_CLEAR`, `GAME_OVER`, `VICTORY`) y bucle principal `requestAnimationFrame` con `dt` acotado a `0.05s`. | Todos |

---

## 3. Diseño de Renderizado y Audio

### Raycaster 2.5D (`Renderer`)
- **Resolución interna**: `480×300` (relación 16:10), escalada por CSS para ocupar la ventana con `image-rendering: pixelated`.
- **Paredes y puertas**:
  - Algoritmo DDA por columna con corrección de ojo de pez (distancia perpendicular).
  - Celdas de puerta (`D`, `Y`, `R`) retrocedidas a mitad de celda (`0.5`) con desplazamiento horizontal basado en su estado de apertura `openAmount` (`0` cerrada a `1` abierta).
  - Sombreado diferenciado para caras Norte/Sur vs Este/Oeste + atenuación progresiva hacia el color de niebla del nivel según la distancia.
- **Techo y suelo**: gradiente vertical sombreado hacia el horizonte según el tema de cada nivel (industrial metálico, planta nuclear verdosa, ciudadela infernal rojiza).
- **Sprites y Z-buffer**:
  - Cada columna guarda la distancia de la pared en `zBuffer[x]`.
  - Enemigos, proyectiles y pickups se ordenan de mayor a menor distancia al jugador y se proyectan recortando columnas detrás de `zBuffer[x]`.
- **Feedback visual**:
  - Destello rojo translúcido al recibir daño.
  - Destello dorado breve al recoger objetos o llaves.
  - Balanceo sinusoidal del arma al caminar y animación de retroceso + fogonazo al disparar.

### Texturas y Sprites Procedurales (`Assets`)
- **Paredes (64×64)**:
  1. Panel metálico UAC con remaches.
  2. Piedra/concreto industrial desgastado.
  3. Ladrillo infernal con vetas oscuras/rojas.
  4. Puerta metálica estándar.
  5. Puerta con franja amarilla (requiere llave amarilla).
  6. Puerta con franja roja (requiere llave roja).
  7. Interruptor de salida (`EXIT`) iluminado.
- **Sprites (64×64)**:
  - 3 tipos de enemigos con estados visuales: inactivo/caminar, ataque, herido (destello) y cadáver en el suelo.
  - Pickups: botiquín (`+25 HP`), armadura (`+25 ARM`), caja de munición, escopeta, rifle de plasma, llave amarilla y llave roja.
  - Proyectiles: bola de fuego (Imp), esfera infernal (Barón) y plasma azul (jugador).
- **Armas en primera persona**: pistola, escopeta y rifle de plasma dibujados en alta nitidez pixel-art en la parte inferior central.

### Audio Procedural (`AudioFX`)
- Ruido blanco filtrado + osciladores en Web Audio API para: disparo de pistola, escopeta, rifle de plasma, puerta deslizándose, pickup, llave obtenida, alerta/daño/muerte de enemigo, daño al jugador, puerta bloqueada y nivel completado.
- Toggle de silencio con `M` (indicador en HUD).

---

## 4. Diseño de Jugabilidad

### Progresión de 3 Niveles
1. **Nivel 1 — Hangar UAC**: Pasillos metálicos amplios, 5 Soldados Zombi, puerta normal, botiquines, armadura, munición y salida clara. Introduce movimiento, disparo y puertas.
2. **Nivel 2 — Planta Nuclear**: Laberinto más denso con temática nuclear, **llave amarilla** requerida para la puerta de salida, escopeta recogible, Soldados Zombi e Imps (6–7 enemigos).
3. **Nivel 3 — Ciudadela Infernal**: Temática de ladrillo y sangre, **llave roja** requerida para la cámara final, rifle de plasma recogible, combinación de Soldados, Imps y 2 Demonios Mayores (Barones) custodiando la salida final.

Al completar el Nivel 1 o 2 se conserva el inventario de armas, vida (con mínimo de 50 HP si estaba más baja), armadura y munición. Al completar el Nivel 3 se muestra la pantalla `VICTORY` con estadísticas totales (enemigos eliminados, tiempo, precisión/puntaje) y opción de jugar de nuevo.

### Armas (`Weapons`)
| Tecla | Arma | Tipo | Daño | Cadencia | Munición | Disponibilidad |
| :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| `1` | Pistola | Hitscan | 20 | Media (0.32s) | Infinita (`∞`) | Desde Nivel 1 |
| `2` | Escopeta | Hitscan (5 perdigones) | 14 × 5 | Lenta (0.75s) | 1 cartucho (`shells`, máx. 50) | Recogible en Nivel 2 |
| `3` | Rifle de Plasma | Proyectil rápido | 28 | Rápida (0.14s) | 1 celda (`cells`, máx. 100) | Recogible en Nivel 3 |

La pistola tiene munición infinita de respaldo para garantizar que el jugador nunca quede bloqueado; la escopeta y el rifle de plasma consumen su propia munición y cambian automáticamente a la pistola si se agotan al intentar disparar.

### Enemigos (`Entities`)
| Enemigo | Vida | Velocidad | Ataque | Comportamiento |
| :--- | :---: | :---: | :--- | :--- |
| **Soldado Zombi** | 45 | 1.6 u/s | Hitscan (6–10 daño) | Se acerca a distancia media, hace pausa breve y dispara. |
| **Imp** | 75 | 2.0 u/s | Bola de fuego (12 daño) | Persigue y lanza proyectiles esquivables. |
| **Demonio Mayor (Barón)** | 180 | 1.5 u/s | Esfera infernal rápida (20 daño) | Tanque de alto daño, custodia áreas clave del Nivel 3. |

### Controles
- **Movimiento**: `W A S D` o `↑ ↓` (avanzar/retroceder) + `Shift` (correr).
- **Giro**: Ratón (Pointer Lock al hacer clic sobre el juego) o teclas `← →`.
- **Disparo**: Clic izquierdo del ratón, `F` o `Ctrl`.
- **Interactuar (puertas / interruptor de salida)**: `E` o `Espacio`.
- **Armas**: `1`, `2`, `3` o rueda del ratón.
- **Utilidades**: `Tab` (mostrar/ocultar minimapa), `M` (silenciar sonido), `P` o `Esc` (pausa), `R` (reiniciar nivel en pantalla de Game Over).

### HUD Clásico Inferior
Barra inferior fija dentro del canvas (`480×44` de los `300` px de alto, dejando `480×256` para la vista 3D):
- **Munición** del arma equipada (`∞` para pistola, número para escopeta/plasma).
- **Salud** (`0–100%`).
- **Rostro del Marine** pixel-art en el centro: 4 estados según salud (`>75%`, `50–75%`, `25–50%`, `<25%`) + gesto temporal al recibir daño o disparar.
- **Armadura** (`0–100%`, absorbe el 50% del daño recibido).
- **Indicadores**: armas poseídas (`1 2 3`), llaves obtenidas (ícono amarillo / rojo), nivel actual (`E1M1`–`E1M3`) y estado de audio.
- **Mensajes superiores**: notificaciones temporales de 2.5s (ej. `"LLAVE AMARILLA OBTENIDA"`, `"REQUIERE LLAVE ROJA"`, `"ESCOPETA OBTENIDA"`).

---

## 5. Manejo de Errores y Casos Borde

- **Colisión deslizante**: el movimiento del jugador evalúa ejes `X` e `Y` por separado con margen de radio (`0.22` unidades), evitando atascos en esquinas o atravesar paredes.
- **Puertas**: una puerta abierta se cierra automáticamente tras 4 segundos solo si el jugador y ningún enemigo están dentro de esa celda.
- **Protección numérica**: `rayDirX === 0` y `rayDirY === 0` protegidos con `1e30` en el cálculo de `deltaDist` del DDA.
- **Foco de ventana**: al dispararse `window.blur`, se limpian todas las teclas presionadas para evitar movimiento infinito.
- **Pointer Lock**: envuelto en `try/catch` (y soporte para promesa rechazada) para que si falla en `file://` el juego continúe perfectamente con teclado.
- **Web Audio**: envuelto en `try/catch`; si el navegador bloquea o no soporta `AudioContext`, el juego sigue sin lanzar excepciones.

---

## 6. Plan de Verificación

Al completar la implementación de `doom.html`, se verificará:
1. **Autonomía total**: comprobar mediante búsqueda estática en `doom.html` que no contiene referencias externas (`http://`, `https://`, `<script src`, `<link rel="stylesheet"`).
2. **Validación sintáctica y de ejecución en navegador**: abrir `doom.html` directamente (sin servidor o con prueba automatizada headless) y verificar:
   - Cero errores de consola (`console.error` / `pageerror`).
   - Pantalla de título renderizada y transición correcta a `PLAYING`.
   - El `<canvas>` renderiza fotogramas válidos (no pantalla negra/vacía).
   - Movimiento, giro, disparo, apertura de puerta, toggle de minimapa y cambio de nivel funcionan sin excepciones.
3. **Integridad de mapas**: validar que en los 3 niveles el punto de spawn es transitable, las llaves y la salida son alcanzables (conectividad verificada) y todas las matrices de mapa tienen bordes cerrados para evitar accesos fuera de rango.
