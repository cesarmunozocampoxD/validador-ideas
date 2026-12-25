# Proceso y herramientas — validador-ideas

Guía operativa del validador: qué hay que tener instalado, qué cuentas intervienen y cómo va un
cambio hasta producción. El detalle de la arquitectura y de cada variable está en el `README.md`.

- Sitio: https://validador-ideas.fly.dev
- Repositorio: `cesarmunozocampoxD/validador-ideas`
- Se enlaza desde la sección Soluciones IA del portafolio (`cmo-porfolio`).

## Herramientas

### En la computadora

| Herramienta | Para qué |
| --- | --- |
| Node.js 22.13 o superior + npm | Monorepo con workspaces (`.nvmrc` fija la 22) |
| Git | Ramas y commits |
| GitHub CLI (`gh`) | PRs desde la terminal (opcional) |
| `flyctl` (`fly`) | Desplegar, secretos, logs y volumen en Fly.io |
| Docker | Solo para probar la imagen en local; `fly deploy` no lo necesita |
| CLI de Anthropic (`ant`) | Opcional: `ant auth login` evita poner la clave en `.env` en local |

### Estructura y dependencias

| Paquete | Tecnología |
| --- | --- |
| `apps/api` | Node + Hono, SDK de Anthropic, Zod, SQLite; se compila con tsup |
| `apps/web` | React 19 + Vite + MUI |
| `packages/shared` | Tipos y esquemas compartidos |

TypeScript en todo el repositorio y pruebas con Vitest.

### Cuentas y servicios

| Servicio | Uso | Dónde va la configuración |
| --- | --- | --- |
| GitHub | Código y PRs | — |
| Fly.io | Hospedaje: una máquina en `iad` con volumen `validador_data` en `/data` | `fly.toml` y `fly secrets` |
| Anthropic (Claude) | Los agentes del panel | Secreto `ANTHROPIC_API_KEY` |
| EmailJS | Aviso por correo de cada lead (misma plantilla que el portafolio) | IDs y clave pública en `fly.toml`; `EMAILJS_PRIVATE_KEY` como secreto. La cuenta debe permitir la API fuera del navegador (modo **Hybrid**) |
| Cloudflare Turnstile | Captcha al iniciar conversación | Clave de sitio en `fly.toml`; `TURNSTILE_SECRET_KEY` como secreto. El widget debe permitir el dominio `validador-ideas.fly.dev` |

### Configuración

**Local:** `apps/api/.env` (copiado de `apps/api/.env.example`) y, si hace falta,
`apps/web/.env`. Ninguno se sube al repositorio.

**Producción:**

- Valores públicos en `fly.toml` → `[env]`: `LLM_MODE`, `CLIENT_IP_HEADER`, `ALLOWED_ORIGINS`,
  identificadores de EmailJS y `TURNSTILE_SITE_KEY`.
- Valores secretos con `fly secrets set NOMBRE=valor`:

| Secreto | Nota |
| --- | --- |
| `ANTHROPIC_API_KEY` | Obligatorio |
| `HASH_SALT` | Sal del hash de IP; el valor por defecto no sirve para producción |
| `EMAILJS_PRIVATE_KEY` | Sin él no se envían los avisos |
| `TURNSTILE_SECRET_KEY` | Sin él el captcha queda apagado |
| `ADMIN_TOKEN` | Opcional, mínimo 24 caracteres; habilita `GET /api/admin/leads` |

Para ver cuáles están definidos: `fly secrets list` (desde la carpeta del proyecto).

## Proceso

### 1. Preparar el entorno (una vez)

```bash
git clone https://github.com/cesarmunozocampoxD/validador-ideas.git
cd validador-ideas
npm install
cp apps/api/.env.example apps/api/.env
```

### 2. Desarrollo local

```bash
npm run dev         # API en :8787, web en http://localhost:5180
npm run typecheck
npm test
npm run build       # web → apps/web/dist, API → apps/api/dist
npm start           # API de producción sirviendo también el frontend
```

- `LLM_MODE=mock` responde con ejemplos, sin IA ni costo: es el modo para trabajar la interfaz.
- `LLM_MODE=anthropic` usa Claude y consume créditos.

Archivos que más se tocan:

- `apps/api/src/agents/prompts.ts` — personalidad y reglas de cada agente.
- `apps/api/src/agents/pricing.ts` — guía de precios (hoy con valores de ejemplo, por decisión).
- `apps/api/src/config.ts` — todas las variables y sus valores por defecto, incluidos los límites
  de uso.

### 3. Ramas y PRs

Solo existe `main`. El trabajo va en ramas `feat/...` o `chore/...` y entra a `main` por PR. En
cada PR, GitHub Actions (`.github/workflows/ci-cd.yml`) corre `npm run typecheck`, `npm test` y
`npm run build`.

### 4. Despliegue

Automático: al fusionar un PR en `main`, el mismo workflow repite las comprobaciones y, si pasan,
ejecuta `flyctl deploy --remote-only --ha=false` y revisa `/api/health`. Usa el secreto
`FLY_API_TOKEN` del repositorio (un token de deploy de Fly limitado a esta app; se crea con
`fly tokens create deploy` y se guarda con `gh secret set FLY_API_TOKEN`). También se puede lanzar
a mano desde la pestaña Actions ("Run workflow" sobre `main`).

Manual, como alternativa, desde la carpeta del proyecto. `fly deploy` lee el `fly.toml` de la
carpeta actual y falla si se ejecuta desde otra.

```powershell
cd C:\Users\dantexD\Documents\PROJECTS\validador-ideas
```

```powershell
fly deploy --ha=false
```

- `--ha=false` mantiene una sola máquina: SQLite y los límites por IP viven en ella.
- Fly construye la imagen con el `Dockerfile` (compila web y API; el API sirve el frontend y
  `/api/*` en el puerto 8787).
- Se despliega lo que hay en la carpeta, no lo que hay en GitHub: partir de `main` actualizado y sin
  cambios sin commit.

Si el cambio incluye un secreto nuevo, definirlo antes con `fly secrets set`.

### 5. Verificar

- `https://validador-ideas.fly.dev/api/health` responde bien (Fly lo revisa cada 30 s).
- Abrir el sitio, pasar el captcha e iniciar una conversación.
- Enviar un lead de prueba y confirmar que llega el correo.
- `fly logs` y `fly status` para diagnosticar.

### 6. Operación

- **Gasto:** lo acotan `MAX_TURNS_PER_CONVERSATION`, `MESSAGES_PER_HOUR_PER_IP`,
  `CONVERSATIONS_PER_DAY_PER_IP` y `MESSAGES_PER_DAY_TOTAL`. Se cambian en `fly.toml` → `[env]` y
  se vuelve a desplegar.
- **Datos:** conversaciones, briefs y leads están en `/data/validador.db`, dentro del volumen
  `validador_data`. Si se borra el volumen, se pierden.
- **Leads:** llegan por correo y se pueden consultar en `/api/admin/leads` con
  `Authorization: Bearer <ADMIN_TOKEN>`.
- **Acceso:** no hay inicio de sesión; la protección es Turnstile más los límites de uso.
