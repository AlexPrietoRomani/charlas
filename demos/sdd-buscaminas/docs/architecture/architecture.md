# Documento de Arquitectura — Buscaminas Zero-Install

> **Visor interactivo compañero:** [`architecture.html`](architecture.html) — compila y verifica con `uv run python .agents/plugins/project-suite/scripts/render_arch_html.py docs/architecture/architecture.md -o docs/architecture/architecture.html`.
>
> **Autor:** Alex Prieto `<alexprieto1997@gmail.com>` · **Fecha:** 2026-11-18 · **Diccionario de datos:** [`../db/diseno_db.md`](../db/diseno_db.md)

---

## 1. Visión General del Sistema (C4 – Nivel Contexto)

```mermaid
flowchart TB
    subgraph Actores["👥 Actores"]
        U1["👤 Jugador\nNavegador web moderno"]
    end

    subgraph Sistema["🖥️ Buscaminas Zero-Install"]
        APP["Aplicación Web Estática\nHTML5 + CSS3 + JS ES2020\n(protocolo file:// sin servidor)"]
    end

    subgraph Consumo["📊 Persistencia Local"]
        LS[("window.localStorage\nRécords y Preferencias")]
    end

    U1 -->|"Doble clic index.html\nMouse y teclado"| APP
    APP <-->|"Lectura / Escritura JSON\ncon fallback en memoria"| LS

    style Consumo fill:#081a08,stroke:#69db7c,color:#a9e34b
    style Sistema fill:#091827,stroke:#4dabf7,color:#74c0fc
    style Actores fill:#1a1a3a,stroke:#8888aa,color:#dddddd
```

**Decisiones arquitectónicas clave (Nivel Macro):**

- **Ejecución Zero-Install sobre `file://`:** Se eligió HTML/CSS/JS estático con scripts clásicos (`<script defer>`) bajo el namespace `window.Buscaminas`. Se descartó ES Modules (`type="module"`) porque los navegadores bloquean importaciones locales por CORS bajo `file://`, y se descartó un bundler obligatorio para que el código fuente sea directamente ejecutable sin paso de compilación.
- **Separación estricta Dominio ↔ DOM:** Toda la lógica del juego vive en `js/engine.js` como funciones puras/deterministas sin referencias a `document` ni `window.localStorage`. Esto permite pruebas unitarias reproducibles con semillas deterministas en Node.js (`node --test`) y en navegador (`tests/test-runner.html`).
- **Persistencia local resiliente:** Se eligió `window.localStorage` encapsulado en `js/storage.js` con detección defensiva de disponibilidad y fallback en memoria, evitando fallos en modos privados estrictos o políticas restrictivas de `file://`.
- **Estilo moderno sin frameworks externos:** Se eligió CSS3 puro con Custom Properties (`--*`) para el tema oscuro/claro, evitando dependencias CDN que romperían la operación 100% offline.

---

## 2. Componentes Internos (C4 – Nivel Contenedor)

```mermaid
flowchart LR
    subgraph UI["🖥️ Capa de Presentación"]
        DOM["index.html + css/styles.css\nHUD, Tablero Grid, Modales"]
        CTRL["js/uiController.js\nOrquestador de eventos y render"]
    end

    subgraph Domain["⚙️ Capa de Dominio Puro"]
        ENG["js/engine.js\nBoard, MinePlacement, BFS, Chording"]
        TMR["js/timer.js\nCronómetro desacoplado"]
    end

    subgraph Storage["🗄️ Capa de Persistencia"]
        STR["js/storage.js\nRepositorio localStorage + fallback"]
        LS[("window.localStorage")]
    end

    DOM <-->|"Eventos / Patch DOM"| CTRL
    CTRL -->|"createGame / reveal / flag / chord"| ENG
    CTRL <-->|"start / stop / reset / onTick"| TMR
    CTRL <-->|"loadRecords / saveRecord / theme"| STR
    STR <-->|"getItem / setItem"| LS
```

---

## 3. Mapa Maestro de Flujos

| ID | Flujo | Entrada → Proceso → Salida | Módulo principal |
|---|---|---|---|
| **Flujo 1** | Inicialización y Configuración de Partida | Dificultad/preferencias → validar config y crear tablero vacío → HUD y grid listos | `js/uiController.js`, `js/engine.js` |
| **Flujo 2** | Ciclo de Jugada (Primer Clic, Revelado, BFS, Banderas y Chording) | Acción de celda `(r,c)` → colocar minas si primer clic, revelar/BFS/chord y evaluar fin → estado actualizado | `js/engine.js` |
| **Flujo 3** | Cierre de Partida y Persistencia de Récords | Estado `won`/`lost` → detener cronómetro, comparar récord y guardar en `localStorage` → feedback final | `js/storage.js`, `js/timer.js` |
| **Flujo 4** | Gestión de Tema Visual (Oscuro / Claro) | Clic en toggle o carga inicial → resolver tema y aplicar `data-theme` → UI actualizada y preferencia guardada | `js/storage.js`, `js/uiController.js` |

---

## 4. Flujo 1 — Inicialización y Configuración de Partida

**Resumen:** Selección de dificultad o apertura inicial → validar dimensiones/minas y crear estado `idle` → renderizar tablero limpio y HUD reiniciado.

**Módulos involucrados:** `js/uiController.js`, `js/engine.js`, `js/timer.js`, `js/storage.js`.

```mermaid
flowchart LR
    A(["Carga index.html o\ncambio de dificultad"]):::fuente
    B["storage.js:\nleer última dificultad\ny récords"]:::model
    C["engine.js:\nvalidateConfig(rows, cols, mines)"]:::proc
    D{"¿Config\nválida?"}:::riesgo
    E["engine.js:\ncreateGame(config)\nstatus = idle, 0 minas"]:::proc
    F["uiController.js:\nrenderGrid + reset HUD"]:::ui
    ERR(["Mostrar error\nen modal custom"]):::riesgo

    A --> B --> C --> D
    D -->|"Sí"| E --> F
    D -->|"No"| ERR

    classDef fuente fill:#EAB308,stroke:#A16207,color:#1F2937;
    classDef proc   fill:#3B82F6,stroke:#1D4ED8,color:#FFFFFF;
    classDef model  fill:#22C55E,stroke:#15803D,color:#06310F;
    classDef out    fill:#8B5CF6,stroke:#6D28D9,color:#FFFFFF;
    classDef riesgo fill:#EF4444,stroke:#B91C1C,color:#FFFFFF;
    classDef ui     fill:#64748B,stroke:#334155,color:#FFFFFF;
```

**Invariantes del Flujo 1:**
- `5 <= rows <= 30`, `5 <= cols <= 40`, y `1 <= mines <= (rows * cols) - 9`. Ningún estado de juego puede instanciarse fuera de estos límites.
- Al iniciar una partida, `status === "idle"`, `minesPlaced === false`, `revealedCount === 0`, `flaggedCount === 0` y el cronómetro permanece detenido en `0`.

---

## 5. Flujo 2 — Ciclo de Jugada (Primer Clic, Revelado, BFS, Banderas y Chording)

**Resumen:** Clic en celda `(r,c)` → generar minas excluyendo zona 3×3 si es primer clic, aplicar acción (revelar/BFS/bandera/chord) → nuevo estado de celdas y partida.

**Módulos involucrados:** `js/engine.js`, `js/uiController.js`.

```mermaid
stateDiagram-v2
    [*] --> idle: createGame()
    idle --> playing: primer reveal(r0, c0)\n[placeMines excluyendo 3x3 + start timer]
    playing --> playing: reveal / toggleFlag / chord\n[quedan celdas seguras]
    playing --> won: revealedCount == totalSafeCells\n[auto-flag minas + stop timer]
    playing --> lost: reveal mina\n[revelar minas + marcar errores + stop timer]
    won --> idle: reset / nueva dificultad
    lost --> idle: reset / nueva dificultad
```

**Invariantes del Flujo 2:**
- **Primer clic seguro:** La celda `(r0, c0)` y sus vecinas en un radio de Chebyshev `<= 1` nunca contienen minas al colocarse en el primer clic; por tanto, la primera jugada jamás puede resultar en derrota.
- **Idempotencia en estados terminales:** Una vez en estado `won` o `lost`, cualquier llamada a `revealCell`, `toggleFlag` o `chordCell` es un *no-op* puro que no altera el tablero.
- **No recursión ilimitada:** El flood-fill de celdas con `0` minas adyacentes se ejecuta mediante BFS iterativo con cola, garantizando complejidad `O(R × C)` sin riesgo de *stack overflow*.

---

## 6. Flujo 3 — Cierre de Partida y Persistencia de Récords

**Resumen:** Transición a `won` o `lost` → detener cronómetro, comparar tiempo en dificultades estándar y persistir en `localStorage` → actualizar banner de resultado y tabla de récords.

**Módulos involucrados:** `js/timer.js`, `js/storage.js`, `js/uiController.js`.

```mermaid
sequenceDiagram
    actor J as Jugador
    participant UI as uiController.js
    participant ENG as engine.js
    participant TMR as timer.js
    participant STR as storage.js

    J->>UI: Clic en última celda segura
    UI->>ENG: revealCell(state, r, c)
    ENG-->>UI: { status: "won", changedCells }
    UI->>TMR: stop()
    TMR-->>UI: elapsedSeconds
    alt Dificultad estándar (easy | medium | hard)
        UI->>STR: saveRecordIfBest(difficulty, elapsedSeconds)
        STR-->>UI: { isNewRecord, records }
    end
    UI-->>J: Render celdas finales + banner victoria/récord
```

**Invariantes del Flujo 3:**
- Solo las dificultades estándar (`easy`, `medium`, `hard`) escriben récords; las partidas `custom` nunca contaminan la tabla de récords.
- Un récord solo se sobrescribe si `elapsedSeconds < currentBest` (o si no existe récord previo para esa dificultad) y `elapsedSeconds >= 1`.

---

## 7. Flujo 4 — Gestión de Tema Visual (Oscuro / Claro)

**Resumen:** Carga inicial o clic en botón de tema → resolver preferencia guardada o `prefers-color-scheme` → aplicar atributo `data-theme` en `<html>` y guardar en `localStorage`.

**Módulos involucrados:** `js/storage.js`, `js/uiController.js`, `css/styles.css`.

```mermaid
flowchart LR
    T0(["Carga página o\nclic toggle tema"]):::fuente
    T1["storage.js:\nleer buscaminas.prefs.v1"]:::model
    T2["Resolver tema:\npreferencia > prefers-color-scheme > dark"]:::proc
    T3["Aplicar documentElement\ndata-theme='dark|light'"]:::ui
    T4["storage.js:\nguardar preferencia"]:::model

    T0 --> T1 --> T2 --> T3 --> T4

    classDef fuente fill:#EAB308,stroke:#A16207,color:#1F2937;
    classDef proc   fill:#3B82F6,stroke:#1D4ED8,color:#FFFFFF;
    classDef model  fill:#22C55E,stroke:#15803D,color:#06310F;
    classDef ui     fill:#64748B,stroke:#334155,color:#FFFFFF;
```

**Invariantes del Flujo 4:**
- El valor aplicado a `data-theme` siempre pertenece al dominio cerrado `{"dark", "light"}`; cualquier valor corrupto en `localStorage` cae al valor por defecto sin lanzar excepción.

---

## 8. Modelo de Datos

El almacenamiento local se modela en [`../db/diseno_db.md`](../db/diseno_db.md), incluyendo el diagrama ER completo, diccionario de claves/campos, políticas de escritura y matriz CRUD.

---

## 9. Arquitectura de Despliegue (Zero-Install)

No existe infraestructura cloud ni servidor backend. El bundle distribuible consiste exclusivamente en archivos estáticos planos:

```text
index.html
css/styles.css
js/storage.js
js/timer.js
js/engine.js
js/uiController.js
```

Cualquier usuario puede abrir `index.html` directamente desde el explorador de archivos (`file://`) en Windows, macOS o Linux.

---

## 10. Registro de Decisiones Arquitectónicas (ADRs)

| ID | Decisión | Alternativa descartada | Razón técnica |
|---|---|---|---|
| **ADR-001** | Scripts clásicos (`<script defer>`) con namespace `window.Buscaminas` + guard UMD | ES Modules nativos (`type="module"`) | Los navegadores modernos bloquean `<script type="module">` sobre `file://` por política CORS; scripts clásicos funcionan con doble clic sin servidor y mantienen modularidad limpia + testabilidad en Node.js. |
| **ADR-002** | Separación de archivos (`index.html`, `css/`, `js/`) en desarrollo en lugar de un único archivo monolítico desde el día 1 | Archivo único inline de 1000+ líneas desde el inicio | Permite mantener módulos con responsabilidad única, tests unitarios directos por archivo y diffs limpios; si en el futuro se desea un solo HTML distribuible, basta concatenar en un script opcional sin tocar la arquitectura. |
| **ADR-003** | Colocación diferida de minas con zona segura 3×3 usando Fisher-Yates y PRNG inyectable | Colocar minas al crear el tablero o re-sortear en bucle `while` | Garantiza primer clic siempre seguro, elimina bucles no deterministas en tableros densos y permite *Golden Testing* determinista inyectando una función `rng` controlada en `engine.js`. |
| **ADR-004** | Persistencia en `window.localStorage` con wrapper defensivo y fallback en memoria | IndexedDB o backend SQLite | El volumen de datos es mínimo (< 1 KB: 3 récords + preferencias). `localStorage` es síncrono, cero dependencias y funciona offline; el wrapper defensivo protege contra `SecurityError` en contextos restrictivos de `file://`. |
| **ADR-005** | CSS3 puro con Custom Properties para tema oscuro/claro | Tailwind CSS / CDN externos | Evita dependencias de red (romperían el uso offline) y pasos de compilación, garantizando arranque instantáneo y mantenimiento sencillo. |
