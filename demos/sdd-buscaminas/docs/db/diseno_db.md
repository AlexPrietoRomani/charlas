# Diseño de Persistencia Local — Buscaminas Zero-Install

> **Visor interactivo compañero:** [`diseno_db.html`](diseno_db.html) — compila y verifica con `uv run python .agents/plugins/project-suite/scripts/render_db_html.py docs/db/diseno_db.md -o docs/db/diseno_db.html`.
>
> **Autor:** Alex Prieto `<alexprieto1997@gmail.com>` · **Fecha:** 2026-11-18 · **Arquitectura:** [`../architecture/architecture.md`](../architecture/architecture.md)

---

## Mapa de Almacenamiento

Al ser una aplicación web 100% client-side y *zero-install*, no se despliega ningún motor SQL/NoSQL externo. Toda la persistencia reside en **`window.localStorage`** del navegador del usuario bajo claves versionadas, con un fallback transparente en memoria RAM (`Map`) si el navegador restringe `localStorage` bajo `file://` o navegación privada.

| Almacén / Clave | Tipo | Descripción | Tamaño aprox. | ¿Se despliega? |
|---|---|---|---|---|
| `localStorage["buscaminas.records.v1"]` | Consumo / Usuario | Mejores tiempos (en segundos) por dificultad estándar (`easy`, `medium`, `hard`) | < 512 bytes | Local en navegador |
| `localStorage["buscaminas.prefs.v1"]` | Consumo / Usuario | Preferencias persistentes de UI (`theme`, `last_difficulty`) | < 256 bytes | Local en navegador |
| Memoria RAM (`engine.js` state) | Efímero (sesión) | Estado del tablero en curso (matriz de celdas, minas, banderas, estado de partida) | < 64 KB | Efímero |

---

## 1. Esquema Lógico (Diagrama ER)

Aunque la persistencia física usa objetos JSON en `localStorage`, el esquema lógico se modela formalmente con claves primarias, tipos y cardinalidades para garantizar validación estricta en `js/storage.js` y evitar corrupción de datos.

```mermaid
erDiagram
    DIFFICULTY_PRESET ||--o| RECORD_ENTRY : "almacena mejor tiempo"
    DIFFICULTY_PRESET ||--o{ USER_PREFERENCES : "seleccionada como ultima"

    DIFFICULTY_PRESET {
        TEXT difficulty_id PK "easy | medium | hard"
        INTEGER rows "9 | 16 | 16"
        INTEGER cols "9 | 16 | 30"
        INTEGER mines "10 | 40 | 99"
    }

    RECORD_ENTRY {
        TEXT difficulty_id PK "FK -> DIFFICULTY_PRESET (easy|medium|hard)"
        INTEGER best_time_sec "1..999"
        TEXT achieved_at "ISO-8601 UTC"
    }

    USER_PREFERENCES {
        TEXT prefs_id PK "singleton: default"
        TEXT theme "dark | light"
        TEXT last_difficulty "easy | medium | hard | custom"
        INTEGER schema_version "1"
    }
```

### 1.1 Políticas de Escritura

| Entidad / Clave | Política | Quién escribe | Con qué frecuencia |
|---|---|---|---|
| `buscaminas.records.v1` | `UPSERT` condicional (solo si `newTime < best_time_sec` o no existe registro) | `js/storage.js` (invocado por Flujo 3) | Al ganar una partida en dificultad estándar |
| `buscaminas.prefs.v1` | `REPLACE` completo del objeto JSON validado | `js/storage.js` (invocado por Flujo 1 y Flujo 4) | Al cambiar tema o dificultad |
| `DIFFICULTY_PRESET` | Constante inmutable en código (`READ-ONLY`) | `js/engine.js` | Nunca se muta en runtime |

### 1.2 Significado de Claves Primarias

| Entidad | Clave | Significado | Tipo |
|---|---|---|---|
| `DIFFICULTY_PRESET` | `difficulty_id` | Identificador canónico del preset estándar (`easy`, `medium`, `hard`) | `TEXT` |
| `RECORD_ENTRY` | `difficulty_id` | Dificultad a la que pertenece el récord (relación 1:0..1 por preset) | `TEXT` |
| `USER_PREFERENCES` | `prefs_id` | Registro único (`"default"`) por perfil de navegador | `TEXT` |

---

## 2. Diccionario de Claves y Campos

### 2.1 `buscaminas.records.v1`

Objeto JSON indexado por `difficulty_id`:

```json
{
  "version": 1,
  "records": {
    "easy": { "bestTimeSec": 24, "achievedAt": "2026-11-18T20:30:00.000Z" },
    "medium": null,
    "hard": null
  }
}
```

| Campo | Tipo lógico | Nulable | Restricción / Dominio | Descripción |
|---|---|---|---|---|
| `version` | `INTEGER` | No | `=== 1` | Versión de esquema para migraciones futuras |
| `records.easy` | `OBJECT` | Sí | `null` si aún no hay victoria | Récord de dificultad Fácil |
| `records.medium` | `OBJECT` | Sí | `null` si aún no hay victoria | Récord de dificultad Medio |
| `records.hard` | `OBJECT` | Sí | `null` si aún no hay victoria | Récord de dificultad Difícil |
| `*.bestTimeSec` | `INTEGER` | No | `1 <= x <= 999` | Mejor tiempo registrado en segundos enteros |
| `*.achievedAt` | `TEXT` | No | ISO-8601 UTC | Marca temporal en que se logró el récord |

### 2.2 `buscaminas.prefs.v1`

```json
{
  "version": 1,
  "theme": "dark",
  "lastDifficulty": "easy"
}
```

| Campo | Tipo lógico | Nulable | Restricción / Dominio | Descripción |
|---|---|---|---|---|
| `version` | `INTEGER` | No | `=== 1` | Versión de esquema |
| `theme` | `TEXT` | No | `"dark" \| "light"` | Tema visual activo |
| `lastDifficulty` | `TEXT` | No | `"easy" \| "medium" \| "hard" \| "custom"` | Última dificultad elegida por el jugador |

---

## 3. Matriz de Acceso CRUD por Componente

| Componente | `buscaminas.records.v1` | `buscaminas.prefs.v1` | Estado en memoria (`engine.js`) |
|---|---|---|---|
| `js/engine.js` | — | — | `C / R / U` (puro) |
| `js/timer.js` | — | — | `R / U` (cronómetro) |
| `js/storage.js` | `C / R / U / D` (reset récords) | `C / R / U` | Fallback RAM si `localStorage` falla |
| `js/uiController.js` | Vía `storage.js` | Vía `storage.js` | Vía `engine.js` |

---

## 4. Estrategia de Resiliencia y Migraciones

1. **Corrupción o JSON inválido:** Si `JSON.parse()` falla o el esquema no cumple las restricciones de dominio (`bestTimeSec` fuera de rango, `theme` desconocido), `js/storage.js` descarta los campos inválidos y retorna valores por defecto seguros sin romper el arranque.
2. **Restricción de `localStorage` (`SecurityError` / `QuotaExceededError`):** `js/storage.js` detecta disponibilidad mediante una prueba `setItem`/`removeItem` envuelta en `try/catch`; ante fallo, cambia silenciosamente a un almacén en memoria durante la sesión.
3. **Evolución de esquema:** Las claves incluyen sufijo de versión (`.v1`). Cualquier cambio futuro incompatible incrementará a `.v2` con una función de migración pura en `js/storage.js`.
