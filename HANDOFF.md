# 🧁 PanQueo — Contexto de desarrollo (HANDOFF)

> Este archivo es el **mapa de contexto vivo** del proyecto. Actualízalo al cerrar cada fase.
> Última actualización: 2026-12-18 — **Etapa 6 completada (`POST /api/admin/usuarios`, Agenda visual semanal/diaria, Recibo PDF + Comanda de Cocina, PWA `vite-plugin-pwa`, Cola offline NetInfo+AsyncStorage en Móvil, Búsqueda global `Ctrl+K` y paginación infinita + filtros de fecha)**.

## Qué es PanQueo

Sistema de gestión para repostería ("Inversiones Dulsal Johanel C.A.") con 3 piezas principales + suite E2E:

- **`PanQueo/backend/`** — API Node + Express **100% TypeScript (`"allowJs": false`, 0 `.js` en `src/`) + Prisma 6** + **Zod** + **Swagger UI** (`GET /api/docs` y `/api/docs.json` en dev) (**100% PostgreSQL**, Sequelize retirado por completo; migraciones con baseline `prisma/migrations/0_init` + `prisma/seed.ts`). `panqueo` para dev, `panqueo_test` para Jest.
- **`PanQueo/web-app/`** — Única app web oficial (**React 19 + Vite + TypeScript + Tailwind CSS v4 + TanStack Query + Recharts + Lucide**) conectada al backend real (`:5173` dev / `:5500` servida con proxy `/api -> :3000` por `serve_web.js`), dark mode completo, gráficos reales, confirmación inline, Slide-Over Drawers por portal y paridad funcional completa. *(El código legacy en `PanQueo/web/` fue retirado.)*
- **`PanQueo/app/`** — App móvil React Native / Expo SDK 58 (`0.88.0`) **100% TypeScript** (`App.tsx` + `src/**/*.{ts,tsx}`, `"allowJs": false`), en paridad visual/funcional con `web-app`, Modo Oscuro 100% reactivo en las 32 pantallas (`useTheme()`), `@tanstack/react-query` (`queryClient.ts` + invalidación reactiva + fallback offline `AsyncStorage`) y primitivas nativas de Motion.
- **`PanQueo/e2e/`** — Suite E2E real en Chromium con **Playwright** (`npx playwright test`) validando Swagger UI (`:3000/api/docs`) y Web oficial (`:5500`).

## Cómo correr el entorno

```bash
# Backend API (:3000) — PostgreSQL obligatorio
cd PanQueo/backend
npm run db:create-app-role # Crea/actualiza rol panqueo_app con privilegios mínimos DML
npm run migrate            # prisma migrate deploy (baseline 0_init en panqueo)
npm run seed               # tsx prisma/seed.ts (seed idempotente)
npm start                  # API :3000 (tsx src/index.ts + graceful shutdown)
npm run typecheck          # tsc --noEmit (0 errores)
npm run build              # tsc -> dist/
npm test                   # 29/29 suites, 241/241 tests (ts-jest sobre panqueo_test)
node scripts/e2e_smoke.js  # 36/36 checks E2E HTTP contra :5500 (proxy /api) y :3000
# Swagger UI en dev: http://localhost:3000/api/docs (/api/docs.json)

# Web Oficial React + Vite (producción local en :5500 / dev HMR en :5173)
cd PanQueo/web-app && npm run build
cd PanQueo/backend/scripts && node serve_web.js   # Sirve web-app/dist en :5500 con proxy /api -> :3000
# O en desarrollo con HMR:
cd PanQueo/web-app && npm run dev                 # http://localhost:5173 (proxy /api -> :3000)

# App móvil (Expo SDK 58 - 100% TypeScript)
cd PanQueo/app
npm run typecheck          # tsc --noEmit (0 errores)
npm test                   # 11/11 tests (tema Claro/Oscuro + AST TS/TSX + 0 .js + TanStack Query)
npx expo start -c

# Pruebas E2E Playwright (Chromium)
cd PanQueo/e2e
npx playwright test        # 2/2 specs PASS (Swagger :3000/api/docs + Web Oficial :5500)
```

## Estado actual

| Fase / Commit | Alcance |
|---------------|---------|
| `e1d75d2` | App móvil actualizada a Expo SDK 58, homologación UI y safe areas |
| `52c4bf0` | Endurecimiento integral: auth/seguridad, MFA TOTP, SMTP, roles (`desarrollador`), paridad web-app |
| `e88d5da` | Productos (costo neto + CRUD), Órdenes pendientes, Reportes Historial, precio automático |
| Auditoría 2026-12-13 | PostgreSQL puro (sin SQLite), RBAC en todas las rutas, FIFO blindado sin lotes vencidos, multimoneda USD/Bs/EUR, Web sin XSS ni mocks, Móvil sin crashes + `Products` accesible + WCAG AA (`200/200` tests) |
| Fase 2 + UI/UX 2026-12-14 | **20 migraciones PostgreSQL** (`20261213000002-business-operations-and-mfa-crypto.js`): `pagos_pedido` multimoneda + recibo WhatsApp, cancelación con reversión FIFO, `movimientos_inventario`, cierre de caja diario, agenda de producción, cifrado AES-256-GCM de `mfa_secret` (`28/28` suites, `208/208` tests). Rediseño integral UI/UX Web + `Cache-Control: no-store` en `serve_web.js` + paridad visual/Motion en Expo SDK 58 |
| Hardening Ops & E2E 2026-12-14 | Rol PostgreSQL `panqueo_app` de privilegios mínimos (`npm run db:create-app-role`), `MFA_ENCRYPTION_KEY` en `.env.example`, `jest --runInBand` estable en `package.json`, especificación `docs/openapi.yaml` (60 rutas), suite `scripts/e2e_smoke.js` (20/20 checks), modo oscuro persistente (`ThemeContext`) + tests `node --test` en `PanQueo/app` (5/5) |
| TS + Prisma Etapa 1 2026-12-14 | Fundación híbrida Strangler Fig: `@prisma/client@^6` + `prisma@^6`, `tsconfig.json`, `jest.config.js` (`ts-jest` + `babel-jest`), `tsx`, `prisma/schema.prisma` introspectado (18 tablas + `SequelizeMeta`), `src/config/prisma.ts`, `src/types/api.ts`, primer bloque migrado a TS+Prisma (`ProveedorController.ts`, `AuditService.ts`), `prisma.test.ts` (`29/29` suites, `210/210` tests, `tsc` 0 errores) |
| TS + Prisma Etapa 2 2026-12-14 | Módulos completos migrados a TypeScript + Prisma 6 preservando contratos JSON: `ClienteController.ts`, `TasaCambioService.ts`, `FinanzasController.ts` y `RecetaController.ts` (`29/29` suites, `227/227` tests, `tsc --noEmit` + `tsc` 0 errores) |
| TS + Prisma Etapa 3 2026-12-14 | Operación completa en TypeScript + Prisma 6 (`prisma.$transaction`, `groupBy`, bitácora y cierres): `AlertasService.ts`, `InventarioController.ts`, `ComprasController.ts`, `AsistenteService.ts`, `AsistenteController.ts` y `ReporteController.ts` (`29/29` suites, `242/242` tests, `tsc --noEmit` + `tsc` 0 errores) |
| TS + Prisma Etapa 4 2026-12-14 | **100% Prisma 6 + TypeScript en runtime** (cero Sequelize/models en runtime): `FIFOService.ts`, `PedidoController.ts`, `SessionService.ts`, `TokenService.ts`, `TotpService.ts`, `PasswordPolicy.ts`, `middleware/auth.ts`, `AuthController.ts`, `AdminController.ts`, `BCVService.ts`, `EmailService.ts`, `TasaSyncScheduler.ts`, `asyncHandler.ts`, `security.ts`, `app.ts` e `index.ts` (`29/29` suites, `242/242` tests, `tsc` + `build` 0 errores) |
| Stack Moderno Full 2026-12-14 | **Zod** (`validate.ts` + `validators/schemas.ts`), **Swagger UI** (`/api/docs` y `/api/docs.json`, `30/30` suites, `248/248` tests), **TanStack Query** en Expo (`queryClient.js`, `useData.js`, invalidación reactiva, `10/10` tests), nueva Web **React 19 + Vite + TS + Tailwind v4 + Recharts** (`PanQueo/web-app/`, `2113` módulos), y **Playwright E2E** en Chromium (`PanQueo/e2e/`, `3/3` PASS) |
| Cutover Web + Rediseño Móvil 2026-12-15 | **Web React+Vite oficial en `:5500`** (`serve_web.js` con proxy `/api -> :3000` y SPA fallback, legacy `PanQueo/web/` retirado, auditoría de 12 páginas sin `window.confirm` ni `border-l-4`), **Rediseño integral Móvil** (`BottomTabs`/Header gemelo con toggle oscuro y campana badge, componentes UI y **32/32 pantallas** migradas a `useTheme()` con modo claro/oscuro completo). Verificado: `30/30` Jest, `36/36` `e2e_smoke`, `2/2` Playwright Chromium en `:5500` (`13.0s`), `10/10` + AST 32/32 en Móvil |
| 100% TS + Prisma Full-Stack 2026-12-15 | **Retiro completo de Sequelize** en backend (`src/config/config.ts`, `12` routers `src/routes/*.ts`, `tsconfig.json` `allowJs: false`, `prisma/migrations/0_init` resuelto con baseline en `panqueo` y `panqueo_test`, `prisma/seed.ts`, `operacionesNegocio.test.ts` en Prisma, `sequelize`/`sequelize-cli`/`pg-hstore` desinstalados) y **100% TypeScript en Móvil** (`App.tsx` + `src/**/*.{ts,tsx}`, `0` `.js` en `src/`, `typecheck` 0 errores). Verificado: `29/29` Jest (`241/241`), `11/11` tests móvil, `web-app` `tsc`+`vite build` OK, `36/36` `e2e_smoke`, `2/2` Playwright Chromium (`11.4s`) |
| Etapa 4 Tools + UI Parity 2026-12-16 | **`PanQueo/shared/` (`@panqueo/shared`)** con esquemas Zod, constantes/RBAC de pedidos y helpers de moneda USD/Bs consumido por `backend`, `web-app` y `app`; **Web (`web-app`)** con exportación lazy PDF (`jspdf` + `jspdf-autotable`) y `.xlsx` (`exceljs`) + formularios `react-hook-form` + `zodResolver` accesibles; **Móvil (`app`)** con `lucide-react-native` (`Icon`), `ToastProvider`/`useToast`, `Sheet` (Reanimated + Gesture Handler), `FormInput`/`FormField` (RHF + `@panqueo/shared`) y exportar PDF (`expo-print` + `expo-sharing`). Verificado: `shared` `8/8`, `backend` `29/29` (`241/241`), `web-app` `2570` módulos, `app` `11/11` + `expo export` `3999` módulos, `36/36` `e2e_smoke`, `2/2` Playwright (`13.5s`) |
| Etapa 5 Router, Perf, Charts & E2E 2026-12-18 | **Shared v2**: `solicitarRecuperacionSchema`, `restablecerPasswordSchema`, `usuarioCreateSchema`, `usuarioUpdateSchema` (`10/10` tests); **Web (`web-app`)**: `react-router-dom` (11 rutas reales + reload/historial), `React.lazy` en 12 páginas + `manualChunks` (chunk principal reducido `-45.3%` de `1,487 kB` a `814.11 kB`), optimistic updates en pedidos y RHF+Zod en recuperación; **Móvil (`app`)**: gráficas reales `react-native-gifted-charts` (`BarChart`/`PieChart`) en Dashboard y Reportes, optimistic updates en `usePedidos.ts`, swipe actions (`ReanimatedSwipeable`) en Pedidos y Lista de Compras, y `ResetPasswordScreen` en RHF+Zod (`expo export` `4056` módulos); **E2E**: Playwright ampliado a `6/6` specs PASS (routing+reload, Login UX, CRUD clientes con limpieza y viewport móvil `390x844`) + `36/36` `e2e_smoke` |
| Etapa 6 Negocio, PWA, Offline y Escala 2026-12-18 | **Backend**: `POST /api/admin/usuarios` (`usuarioCreateSchema` + `PasswordPolicy` + RBAC + OpenAPI) y filtros `fecha_desde`/`fecha_hasta` + `pagination` en `GET /api/pedidos` y `GET /api/inventario/movimientos` (`29/29` suites, `249/249` tests PASS); **Web (`web-app`)**: PWA instalable (`vite-plugin-pwa`, `manifest.webmanifest` + `sw.js`), `CommandPalette` (`Ctrl+K`), `AgendaPage` semanal/diaria con Comanda PDF, Recibo PDF en `OrdersPage`, modal `+ Nuevo Usuario` en `UsersPage`, y `useInfiniteQuery` + rango de fechas en Pedidos y Movimientos; **Móvil (`app`)**: cola offline persistente (`offlineQueue` + `NetInfo` + `NetworkBanner`), `AgendaProduccionScreen` + `orderPdf.ts` (Comanda y Recibo PDF), Sheet `+ Nuevo Usuario` y `useInfinitePedidos`/`useInfiniteMovimientos` (`15/15` tests PASS, `expo export` `4060` módulos); **E2E**: `36/36` `e2e_smoke` y `6/6` Playwright PASS (`25.2s`) |

## Identidad visual (NO negociable)

- Amarillo `#ffc107` (con texto oscuro `#261a00` para contraste WCAG AA), marrón `#785900`, superficie harina `#fcf9f8`, tipografías Inter + Poppins con `tabular-nums` en montos, KPIs y tablas.
- Capibara `SPARKLE.png` (avatar), muffin `PANQUEO ICONO.png` (logo).
- **Prohibida** la paleta terracota de `web/Nueva Propuesta/` (carpeta de referencia, **no se commitea**).

## Decisiones de arquitectura clave

1. **PostgreSQL único dialecto + 100% Prisma 6 + TypeScript (`allowJs: false`)**: todo el backend (`src/config/config.ts`, `12` routers `src/routes/*.ts`, `11` controladores, `12` servicios, `4` middlewares, `app.ts`, `index.ts` y pruebas integradas) corre exclusivamente sobre `PrismaClient` (`src/config/prisma.ts`, `prisma/schema.prisma`) con `prisma/migrations/0_init/migration.sql` como baseline sin pérdida de datos y `prisma/seed.ts`. `sequelize` fue desinstalado por completo.
2. **RBAC real en todas las rutas**: roles `admin`, `desarrollador`, `cocinero`, `vendedor`. `POST /finanzas/tasas*`, `POST /inventario/ajuste`, `POST /pedidos/:id/cancelar`, `GET /reportes/balance-pedidos`, `GET /reportes/cierre-caja`, `DELETE /recetas` y `DELETE /clientes` restringidos según rol (`admin`/`desarrollador`); `PedidoController.cambiarEstado` valida transiciones por rol y `GET /reportes/agenda-produccion` habilitado para `admin`/`desarrollador`/`cocinero`.
3. **FIFO/FEFO blindado y operación de negocio**: filtra siempre `fecha_venc >= hoyVET()` y `cantidad_actual > 0` con `LOCK.UPDATE`, idempotencia real sobre `ConsumoLote`, máquina estricta `Por Preparar → En Cocina → Listo → Entregado` (más estado `'Cancelado'` con reversión FIFO o registro de merma) y `POST /api/pedidos/validar-stock`. `pagos_pedido` soporta multi-abono multimoneda (`USD`/`Bs`/`EUR`) con recibo WhatsApp y recálculo transaccional de saldo, y `movimientos_inventario` registra la bitácora persistente (ajustes con `motivo`, consumos, compras y reversas).
4. **Multimoneda y zona horaria VET**: `hoyVET()` (`America/Caracas`, UTC-4) centralizado en `TasaCambioService`; `POST /api/finanzas/tasas` hace upsert por `fecha_valor`; costeo, mermas, pagos y cierre de caja diario normalizan cada lote/abono (`USD`/`Bs`/`EUR`) a USD.
5. **Seguridad cliente/servidor y cifrado MFA**: `showToast` usa DOM seguro (`textContent`), `escapeHtml` en todos los `innerHTML` de web, `TRUST_PROXY` parseado en `config.js`, `requireHttps` confía solo en `req.secure`, CSRF en tiempo constante (`TokenService.coincideHash`), `401 PASSWORD_INCORRECTA`/reauth no cierra sesión en web ni móvil, `mfa_token` de un solo uso con `jti`, `pending_email` para cambio de correo y `mfa_secret`/`mfa_pending_secret` cifrados en reposo con AES-256-GCM (`enc:v1:...` en `TotpService`).
6. **Rediseño UI/UX Web y paridad Expo SDK 58**:
   - **Web**: Dashboard asimétrico (`1.55fr | 1fr` en desktop con acciones rápidas y panel de alertas), **6 módulos promocionados a página completa** (`Productos`, `Listas de Compra`, `Reportes`, `Calculadora`, `Usuarios y Roles` y `Centro de Alertas` unificado en la campana superior), vistas de Inventario/Pedidos/Clientes/Perfil renovadas, Slide-Over Drawers en desktop con stepper de pedido de 4 pasos (`.pq-stepper`) y barras de avance de pago (`.pq-pay-bar`) y stock, animaciones `Operate-mode` (`prefers-reduced-motion`) y `Cache-Control: no-store, no-cache, must-revalidate` en `serve_web.js`.
   - **Móvil (Expo SDK 58)**: paridad visual y de métricas/filtros con Web en Dashboard, Pedidos, Detalle de Pedido (stepper + barra de pago), Inventario (filtros + barra de stock) y Notificaciones (KPIs + pull-to-refresh), con primitivas nativas en `src/components/ui/Motion.js` (`PressableScale`, `FadeInView`, `SkeletonBox`, `useReduceMotion`), `SafeAreaView` desde `react-native-safe-area-context` y sin `fontWeight` sobre `fontFamily` fija.
7. **Commits de git**: autor `Samuel Jimenez <Samuel.ejimenez@hotmail.com>`, **mensajes sin acentos**.

## Limitaciones conocidas y siguientes pasos

1. **Correo transaccional (SMTP) y despliegue productivo**: pendiente definir cuenta/proveedor SMTP final y variables HTTPS productivas (`CORS_ORIGINS`, `APP_URL`, `AUTH_COOKIE_SECURE=true`).
2. **Siguiente evolución y Empaquetado (EAS Build)**: con URLs reales, code-splitting, gráficas en Web y Móvil, optimistic updates, swipe actions y Playwright `6/6`, lo siguiente opcional es notificaciones push (`expo-notifications`), uso del rol `panqueo_app` en `.env` productivo y configurar `eas.json` para APK/AAB cuando toque distribuir.
