# Documento de Definición Técnica — Buscaminas Zero-Install

> **Propósito:** Única fuente de verdad técnica y funcional para desarrolladores, arquitectos y agentes de IA. Define qué hace **Buscaminas Zero-Install**, cómo están organizados sus componentes, cómo fluyen los datos y qué reglas de negocio aplica.
>
> **Autor:** Alex Prieto `<alexprieto1997@gmail.com>` · **Fecha:** 2026-11-18 · **Idioma:** `es`

---

## 0. Resumen ejecutivo

- **Propósito:** Proveer un juego de Buscaminas clásico completo, moderno y portable que cualquier persona pueda ejecutar haciendo doble clic en `index.html` desde su navegador, sin instalar dependencias, sin servidor local y sin conexión a internet.
- **Usuarios objetivo:** Jugadores casuales y entusiastas del Buscaminas en escritorio (y pantallas modernas) que buscan una experiencia rápida, limpia, con modo oscuro/claro y persistencia local de récords.
- **Casos de uso principales:**
  1. **Jugar una partida clásica o personalizada:** El usuario elige dificultad (Fácil, Medio, Difícil o Personalizado) → hace su primer clic garantizado seguro → revela celdas (con cascada BFS en ceros), coloca banderas y usa *chording* hasta despejar todas las celdas seguras o detonar una mina.
  2. **Registrar y consultar récords locales:** Al ganar una partida en una dificultad estándar, el sistema compara el tiempo transcurrido contra el récord guardado en `localStorage` y actualiza automáticamente el mejor tiempo si fue superado.
  3. **Personalizar la apariencia visual:** El usuario alterna entre tema oscuro y tema claro desde la barra superior; la preferencia se persiste en `localStorage` y se aplica en la siguiente apertura sin parpadeos.

---

## 1. Arquitectura de componentes

La aplicación sigue una arquitectura cliente-puro desacoplada en 4 módulos JavaScript clásicos (sin `type="module"` para evitar restricciones CORS sobre `file://`) bajo el espacio de nombres `window.Buscaminas`, con soporte UMD ligero para ejecutar pruebas unitarias en Node.js sin bundler.

```mermaid
flowchart LR
    subgraph UI["🖥️ Capa de Presentación (DOM + CSS)"]
        HTML["index.html + styles.css\nTablero, HUD, Modales, Tema"]
        CTRL["uiController.js\nEventos mouse/teclado y renderizado"]
    end

    subgraph LOGICA["⚙️ Capa de Dominio Puro (Sin DOM)"]
        ENGINE["engine.js\nGeneración, BFS, chording, victoria/derrota"]
        TIMER["timer.js\nCronómetro de partida (1s)"]
    end

    subgraph DATOS["🗄️ Capa de Persistencia Local"]
        STORE["storage.js\nWrapper seguro de localStorage"]
        LS[("window.localStorage\nRécords + Tema")]
    end

    HTML <-->|"Eventos DOM / Render"| CTRL
    CTRL -->|"Acciones de juego"| ENGINE
    CTRL <-->|"start / stop / tick"| TIMER
    CTRL <-->|"get/set récords y tema"| STORE
    STORE <-->|"JSON UTF-8"| LS
```

### Glosario de componentes

| Componente | Responsabilidad | Tecnología | ¿Escribe o solo lee? |
|---|---|---|---|
| `index.html` | Estructura semántica de la aplicación (HUD, selector de dificultad, tablero, modal personalizado, panel de récords) | HTML5 | Solo estructura |
| `css/styles.css` | Sistema de diseño moderno limpio con variables CSS para tema claro/oscuro y micro-animaciones | CSS3 | Solo presentación |
| `js/engine.js` | Lógica pura del Buscaminas: creación de tablero, colocación diferida de minas, flood-fill BFS, banderas, chording y evaluación de victoria/derrota | JavaScript ES2020 (IIFE/UMD) | Estado en memoria |
| `js/timer.js` | Control del cronómetro de partida con callbacks de actualización cada segundo y tope en `999s` | JavaScript ES2020 (IIFE/UMD) | Estado en memoria |
| `js/storage.js` | Lectura/escritura resiliente en `localStorage` con validación de esquema y fallback en memoria si el navegador bloquea storage en `file://` | JavaScript ES2020 (IIFE/UMD) | Ambas |
| `js/uiController.js` | Conecta eventos de usuario (`click`, `contextmenu`, `keydown`) con `engine.js`, `timer.js` y `storage.js`, y sincroniza el DOM | JavaScript ES2020 (IIFE) | Escribe en DOM |

---

## 2. Flujos de datos

El detalle completo de los 4 flujos del sistema, sus invariantes y diagramas de secuencia/estado reside en [`docs/architecture/architecture.md`](architecture/architecture.md).

### 2.1 Entradas y salidas

| Dirección | Fuente / Destino | Tipo de dato | Frecuencia |
|---|---|---|---|
| Entrada | Jugador (mouse / teclado) | Clic izquierdo (revelar/chord), clic derecho (bandera), selección de dificultad, parámetros personalizados | En tiempo real (por interacción) |
| Entrada | `window.localStorage` | JSON (`buscaminas.records.v1`, `buscaminas.prefs.v1`) | Al cargar la página |
| Salida | DOM (`index.html`) | Estado visual de celdas, contador de minas, cronómetro, modal de victoria/derrota y tema activo | Por cada acción válida |
| Salida | `window.localStorage` | JSON serializado con mejores tiempos y preferencia de tema | Al batir récord o cambiar tema |

### 2.2 Diagrama de flujo principal

```mermaid
flowchart LR
    IN(["Clic / Teclado del jugador"]):::fuente
    PROC["engine.js: validar acción\ny mutar estado del tablero"]:::proc
    STORE[("localStorage\nRécords y Preferencias")]:::model
    OUT(["DOM actualizado\nTablero + HUD + Estado"]):::out

    IN -->|"coordenada (r,c) + acción"| PROC
    PROC -->|"si victoria y nuevo récord"| STORE
    STORE -->|"mejor tiempo / tema"| OUT
    PROC -->|"snapshot de celdas y HUD"| OUT

    classDef fuente fill:#EAB308,stroke:#A16207,color:#1F2937;
    classDef proc   fill:#3B82F6,stroke:#1D4ED8,color:#FFFFFF;
    classDef model  fill:#22C55E,stroke:#15803D,color:#06310F;
    classDef out    fill:#8B5CF6,stroke:#6D28D9,color:#FFFFFF;
```

---

## 3. Modelo de datos

No existe base de datos externa ni servidor. La persistencia vive exclusivamente en el navegador del usuario vía `window.localStorage` (con fallback en memoria ante restricciones de privacidad en `file://`). El diccionario completo de claves, campos, políticas de escritura y matriz CRUD está documentado en [`docs/db/diseno_db.md`](db/diseno_db.md).

```mermaid
erDiagram
    DIFFICULTY_PRESET ||--o| RECORD_ENTRY : "registra mejor tiempo"
    USER_PREFERENCES {
        TEXT key PK "buscaminas.prefs.v1"
        TEXT theme "dark | light"
        TEXT last_difficulty "easy | medium | hard | custom"
    }
    DIFFICULTY_PRESET {
        TEXT difficulty_id PK "easy | medium | hard"
        INTEGER rows "9 | 16 | 16"
        INTEGER cols "9 | 16 | 30"
        INTEGER mines "10 | 40 | 99"
    }
    RECORD_ENTRY {
        TEXT difficulty_id PK "FK -> DIFFICULTY_PRESET"
        INTEGER best_time_sec "1..999"
        TEXT achieved_at "ISO-8601 UTC"
    }
```

---

## 5. Lógica de negocio y reglas críticas

1. **Presets de dificultad:**
   - **Fácil (`easy`):** `9 × 9`, `10` minas (densidad `12.3%`).
   - **Medio (`medium`):** `16 × 16`, `40` minas (densidad `15.6%`).
   - **Difícil (`hard`):** `16` filas × `30` columnas, `99` minas (densidad `20.6%`).
   - **Personalizado (`custom`):** filas `∈ [5, 30]`, columnas `∈ [5, 40]`, minas `∈ [1, (filas × columnas) - 9]` (mínimo 9 celdas seguras para garantizar zona segura 3×3 en el primer clic).
2. **Primer clic siempre seguro (generación diferida):**
   - Al crear una partida (`status = "idle"`), el tablero nace sin minas.
   - Las minas se colocan únicamente tras el primer clic en `(r0, c0)`, excluyendo `(r0, c0)` y sus hasta 8 celdas vecinas (`|r - r0| <= 1 && |c - c0| <= 1`).
   - Se utiliza mezcla Fisher-Yates sobre el conjunto de coordenadas elegibles para distribución uniforme sin bucles infinitos.
3. **Expansión en cascada (Flood-Fill BFS iterativo):**
   - Si la celda revelada tiene `adjacentMines === 0`, se revelan automáticamente todas las celdas conectadas sin bandera usando una cola FIFO iterativa (evita desbordamiento de pila).
4. **Chording (clic en celda ya revelada):**
   - Al hacer clic izquierdo (o doble clic) sobre una celda revelada con `adjacentMines > 0`, si el número de celdas vecinas con bandera es **exactamente igual** a `adjacentMines`, se revelan automáticamente las vecinas ocultas sin bandera. Si alguna bandera estaba mal puesta y oculta una mina, se dispara la derrota.
5. **Condiciones de término:**
   - **Victoria (`won`):** Todas las celdas no-mina (`rows * cols - mines`) están reveladas. Se auto-marcan con bandera las minas restantes, se detiene el cronómetro y se evalúa récord.
   - **Derrota (`lost`):** Se revela al menos una mina. Se detiene el cronómetro, se resalta la mina detonada, se revelan las demás minas y se marcan banderas erróneas.
6. **Contador de minas:**
   - Muestra `totalMines - flaggedCount` (puede mostrar valores negativos si el usuario coloca más banderas que minas, fiel al clásico).

---

## 6. Interfaz de usuario (UI/UX)

- **Estética:** Moderna limpia con soporte nativo para **tema oscuro y tema claro**, colores de números de alto contraste (1–8 diferenciados semánticamente) y micro-animaciones suaves (`120ms–180ms`).
- **Controles principales:**
  - **Barra superior (Header):** Título, selector de dificultad (`Fácil`, `Medio`, `Difícil`, `Personalizado`), botón de récords y toggle de tema (`☀️ / 🌙`).
  - **HUD de partida:** Contador de minas restantes, botón central de estado/reinicio (icono reactivo: listo / jugando / victoria / derrota) y cronómetro (`000`–`999`).
  - **Tablero interactivo:** Grid CSS dinámico (`grid-template-columns: repeat(cols, var(--cell-size))`) con contenedor desplazable horizontalmente en tableros anchos (Difícil 30×16 o Personalizado).
  - **Modal de tablero personalizado:** Inputs numéricos con validación en tiempo real de límites (`filas`, `columnas`, `minas`).
  - **Accesibilidad:** Atributos `aria-label` descriptivos por celda, `role="grid"`, y soporte de teclado (flechas para mover foco, `Enter`/`Espacio` para revelar, `F` para bandera, `R` para reiniciar).

---

## 7. Configuración y despliegue

- **Ejecución cero instalación:** Abrir [`index.html`](../index.html) directamente en cualquier navegador moderno (Chrome, Edge, Firefox, Safari) mediante doble clic (`file://`).
- **Compatibilidad de carga:** Todos los scripts se cargan con `<script defer src="js/...">` en orden determinista sin ES Modules (`import`/`export`), evitando bloqueos CORS en protocolo `file://`.
- **Distribución:** Basta con copiar la carpeta del proyecto (o un zip de `index.html`, `css/`, `js/`) — cero servidores, cero variables de entorno, cero pasos de compilación obligatorios.
