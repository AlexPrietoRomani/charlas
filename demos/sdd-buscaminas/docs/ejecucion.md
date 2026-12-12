# Guía de Ejecución — Buscaminas Zero-Install

> **Proyecto:** `Buscaminas Zero-Install` · **Fecha:** 2026-11-18 · **Autor:** Alex Prieto `<alexprieto1997@gmail.com>`

---

## Tipo de proyecto

- `[X]` **Solo frontend (Web estática Zero-Install)** — funciona directamente sobre `file://` sin instalar dependencias ni servidor.

---

## 1. Requisitos previos

### 1.1 Para jugar (usuario final)

| Software | Versión mínima | Notas |
|---|---|---|
| Navegador web moderno | Chrome 90+, Edge 90+, Firefox 90+, Safari 15+ | No requiere instalar nada ni conexión a internet |

### 1.2 Para desarrollo y pruebas automatizadas (opcional)

| Software | Versión mínima | Verificar con |
|---|---|---|
| Node.js | 18+ (para `node --test` nativo sin dependencias) | `node --version` |
| Git | 2.30+ | `git --version` |

---

## 2. Cómo ejecutar la aplicación

### Opción A — Doble clic (Zero-Install, recomendada)

1. Abre la carpeta del proyecto en tu explorador de archivos.
2. Haz doble clic sobre [`index.html`](../index.html).
3. El juego se abrirá inmediatamente en tu navegador predeterminado listo para jugar.

### Opción B — Desde terminal (Windows PowerShell)

```powershell
Start-Process .\index.html
```

---

## 3. Cómo ejecutar las pruebas

### 3.1 Pruebas unitarias en Node.js (sin `npm install`)

```powershell
node --test tests/unit/*.test.js
```

### 3.2 Pruebas unitarias en navegador (Zero-Install)

Abre `tests/test-runner.html` con doble clic en cualquier navegador para ver el reporte de pruebas del motor de dominio y almacenamiento.

### 3.3 Pruebas de simulación de usuario (E2E)

Validan el flujo real sobre `index.html` abierto en navegador (primer clic seguro, banderas, chording, victoria/derrota, récords en `localStorage` y cambio de tema). Ver detalles en [`docs/plan/plan_maestro.md`](plan/plan_maestro.md).

---

## 4. Solución de problemas frecuentes

| Síntoma | Causa probable | Solución |
|---|---|---|
| Los récords no se conservan al cerrar el navegador | Navegación privada o política estricta del navegador para `file://` | `storage.js` usa fallback en memoria automáticamente sin romper el juego; usa una ventana normal o sirve localmente con `python -m http.server` si deseas persistencia en ese navegador |
| El menú contextual aparece al poner bandera | Extensión del navegador interceptando `contextmenu` | Usa la tecla `F` sobre la celda enfocada como alternativa de teclado |
