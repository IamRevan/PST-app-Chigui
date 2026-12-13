# 🧁 PanQueo — Contexto de desarrollo (HANDOFF)

> Este archivo es el **mapa de contexto vivo** del proyecto. Actualízalo al cerrar cada fase.
> Última actualización: 2026-12-13 — Auditoría integral resuelta + migración a **PostgreSQL puro** (Backend, Web y Móvil).

## Qué es PanQueo

Sistema de gestión para repostería ("Inversiones Dulsal Johanel C.A.") con 3 apps:

- **`PanQueo/backend/`** — API Node + Express + Sequelize (**100% PostgreSQL**, sin SQLite). `panqueo` para dev, `panqueo_test` para Jest.
- **`PanQueo/web/`** — App web principal (HTML + Tailwind + CSS + JS vanilla) conectada al backend real, con cookies httpOnly + CSRF y dark mode.
- **`PanQueo/app/`** — App móvil React Native / Expo SDK 58 (`0.88.0`) conectada al backend real con Bearer JWT, safe areas y soporte offline-first básico.

## Cómo correr el entorno

```bash
# Backend API (:3000) — PostgreSQL obligatorio
cd PanQueo/backend
npm run migrate            # 19 migraciones (panqueo)
npm start                  # API :3000 (graceful shutdown SIGTERM/SIGINT)
npm test                   # 27/27 suites, 200/200 tests (sobre panqueo_test)

# Web estática (:5500)
cd PanQueo/backend/scripts && node serve_web.js
# Ver web en: http://localhost:5500 (usar ?r=<n> para cache-busting)

# App móvil (Expo SDK 58)
cd PanQueo/app
npx expo start -c
```

## Estado actual

| Fase / Commit | Alcance |
|---------------|---------|
| `e1d75d2` | App móvil actualizada a Expo SDK 58, homologación UI y safe areas |
| `52c4bf0` | Endurecimiento integral: auth/seguridad, MFA TOTP, SMTP, roles (`desarrollador`), paridad web-app |
| `e88d5da` | Productos (costo neto + CRUD), Órdenes pendientes, Reportes Historial, precio automático |
| Auditoría 2026-12-13 | PostgreSQL puro (sin SQLite), RBAC en todas las rutas, FIFO blindado sin lotes vencidos, multimoneda USD/Bs/EUR, Web sin XSS ni mocks, Móvil sin crashes + `Products` accesible + WCAG AA (`200/200` tests) |

## Identidad visual (NO negociable)

- Amarillo `#ffc107` (con texto oscuro `#261a00` para contraste WCAG AA), marrón `#785900`, tipografías Inter + Poppins.
- Capibara `SPARKLE.png` (avatar), muffin `PANQUEO ICONO.png` (logo).
- **Prohibida** la paleta terracota de `web/Nueva Propuesta/` (carpeta de referencia, **no se commitea**).

## Decisiones de arquitectura clave

1. **PostgreSQL único dialecto**: `database.js` y `sequelizeConfig.js` usan exclusivamente `postgres` con SSL verificado en prod (`DB_SSL_REJECT_UNAUTHORIZED !== 'false'`). No se usa `sequelize.sync()` en runtime; toda tabla/cambio va por migración (`19/19` aplicadas en `panqueo` y `panqueo_test`).
2. **RBAC real en todas las rutas**: roles `admin`, `desarrollador`, `cocinero`, `vendedor`. `POST /finanzas/tasas*`, `POST /inventario/ajuste`, `DELETE /recetas`, `DELETE /clientes` y `GET /reportes/balance` restringidos a `admin`/`desarrollador`; `PedidoController.cambiarEstado` valida transiciones por rol.
3. **FIFO/FEFO blindado**: filtra siempre `fecha_venc >= hoyVET()` y `cantidad_actual > 0` con `LOCK.UPDATE`, idempotencia real sobre `ConsumoLote`, máquina estricta `Por Preparar → En Cocina → Listo → Entregado` y endpoint acumulativo `POST /api/pedidos/validar-stock`.
4. **Multimoneda y zona horaria VET**: `hoyVET()` (`America/Caracas`, UTC-4) centralizado en `TasaCambioService`; `POST /api/finanzas/tasas` hace upsert por `fecha_valor`; costeo y mermas normalizan cada lote (`USD`/`Bs`/`EUR`) a USD.
5. **Seguridad cliente/servidor**: `showToast` usa DOM seguro (`textContent`), `escapeHtml` en todos los `innerHTML` de web, `TRUST_PROXY` parseado en `config.js`, `requireHttps` confía solo en `req.secure`, CSRF en tiempo constante (`TokenService.coincideHash`), `401 PASSWORD_INCORRECTA`/reauth no cierra sesión en web ni móvil, `mfa_token` de un solo uso con `jti` y `pending_email` para cambio de correo.
6. **Commits de git**: autor `Samuel Jimenez <Samuel.ejimenez@hotmail.com>`, **mensajes sin acentos**.

## Limitaciones conocidas y siguientes pasos

1. **Producto de alto impacto**: tabla `pagos_pedido` (multi-abono con método/referencia/tasa + recibo WhatsApp), cancelación de pedidos con reversa FIFO, bitácora persistente de ajustes/mermas (persistir `motivo`) y agenda de producción por fecha de entrega.
2. **Seguridad / Ops**: cifrar `mfa_secret` en reposo (AES-256-GCM con clave env/KMS) y crear el usuario `panqueo_app` de privilegios mínimos en PostgreSQL.
3. **Evolución de stack**: migración dedicada a **TypeScript + Prisma** sobre esta base ya saneada.
4. **Pruebas E2E**: ejecutar smoke tests visuales en navegador y Expo Go contra la API real (y considerar Playwright / supertest HTTP).
