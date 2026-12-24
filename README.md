# Validador de ideas · Panel de IA

Chat donde un panel de agentes de IA ayuda a emprendedores y dueños de negocio a validar una idea de
aplicación **antes** de contactar a César Muñoz Ocampo: si es viable, qué futuro tiene, qué implica
construirla y un presupuesto estimado. Al final se genera un **brief** estructurado que el cliente puede
enviar junto con sus datos de contacto, así cada conversación se convierte en un requerimiento listo para
cotizar.

## Cómo funciona

```
Cliente ──► apps/web (React + MUI) ──SSE──► apps/api (Hono + Claude)
                                              │
                    ┌─────────────────────────┼──────────────────────────┐
                    ▼                         ▼                          ▼
           Coordinador (routing)      Agentes especialistas        Brief estructurado
           decide quién responde      responden en streaming       (JSON validado con Zod)
                                                                         │
                                            SQLite ◄── conversaciones, briefs y leads
                                            EmailJS ◄── aviso por correo de cada lead
```

| Agente | Rol |
| --- | --- |
| Moderador | Conduce la conversación y hace las preguntas clave |
| Estratega de negocio | Viabilidad, mercado, competencia, modelo de ingresos |
| Arquitecto de software | Alcance del MVP, tecnología, integraciones, riesgos técnicos |
| Analista de presupuesto | Rango de inversión, tiempos y costos de operación |

En cada mensaje, un paso de **routing** (salida estructurada) elige 1 o 2 agentes; cada uno lee la
transcripción completa y responde en streaming con su propio prompt. El brief final usa salidas
estructuradas con el esquema de `packages/shared/src/brief.ts`.

## Estructura

```
apps/api        API en Node + Hono: orquestación de agentes, sesiones con Google, SQLite, límites anti-abuso, correo
apps/web        Frontend en React 19 + Vite + MUI
packages/shared Tipos y esquemas compartidos (agentes, eventos del chat, sesión, brief, lead)
```

Archivos clave:

- `apps/api/src/agents/prompts.ts` — personalidad y reglas de cada agente.
- `apps/api/src/agents/pricing.ts` — **tu guía de precios**. Ajusta los rangos a tus tarifas reales.
- `apps/api/src/orchestrator.ts` — un turno del panel (routing → agentes → estado).
- `apps/api/src/llm/` — proveedor de Claude y proveedor `mock` sin costo.

## Desarrollo local

Requiere Node 22.13 o superior.

```bash
npm install
cp apps/api/.env.example apps/api/.env   # ajusta LLM_MODE y credenciales
npm run dev                              # API en :8787, web en http://localhost:5180
```

- `LLM_MODE=mock` da respuestas de ejemplo sin IA ni costo (útil para trabajar la interfaz). Si además
  `GOOGLE_CLIENT_ID` está vacío, el panel entra con una cuenta de prueba (`demo@example.com`) en lugar de
  pasar por Google. Tiene el mismo cupo que cualquier cuenta; para quitárselo mientras trabajas, pon
  `UNLIMITED_EMAILS=demo@example.com`.
- `LLM_MODE=anthropic` usa Claude. En tu máquina basta con iniciar sesión con `ant auth login`
  (o definir `ANTHROPIC_API_KEY` en `apps/api/.env`). En este modo el API no arranca sin
  `GOOGLE_CLIENT_ID` y `SESSION_SECRET` (ver [Inicio de sesión con Google](#inicio-de-sesión-con-google)).

```bash
npm run typecheck   # TypeScript en todos los paquetes
npm test            # pruebas del API y del frontend (Vitest)
npm run build       # web → apps/web/dist, API → apps/api/dist
npm start           # API de producción; sirve también el frontend compilado
```

## Inicio de sesión con Google

Nadie conversa con el panel sin iniciar sesión: `POST /api/chat` y las rutas de `/api/conversations/*`
responden `401` sin sesión, y cada conversación solo existe para la cuenta que la creó (a las demás se les
responde `404`).

1. El navegador muestra el botón de Google Identity Services y recibe un *ID token*.
2. `POST /api/auth/google` lo verifica en el servidor con las claves públicas de Google: firma, `aud` (nuestro
   client ID), `iss`, `exp` y correo verificado.
3. El API abre su propia sesión en una cookie firmada (`HttpOnly`, `Secure`, `SameSite=Lax`, 30 días). El ID
   token vence en una hora y no se guarda ni se usa como sesión.

`GET /api/me` devuelve la cuenta activa y su cupo, y `POST /api/auth/logout` cierra la sesión. Se acepta
cualquier cuenta de Google con correo verificado (Gmail o Google Workspace) y solo se piden los scopes
`openid email profile`.

### Cupo de conversaciones por cuenta

Cada cuenta puede iniciar `CONVERSATIONS_PER_DAY_PER_USER` conversaciones (2 por defecto) cada 24 horas: una
conversación deja de contar 24 horas después de haberse iniciado. Con 12 mensajes por conversación, el peor
caso es de 24 mensajes al día por cuenta.

- El cupo se calcula desde SQLite en cada solicitud, así que sobrevive a reinicios y despliegues.
- Al agotarse, `POST /api/chat` responde `429` con un mensaje, `nextAvailableAt` (cuándo se libera la
  siguiente) y `Retry-After`. Seguir una conversación ya abierta no consume cupo.
- Las cuentas listadas en `UNLIMITED_EMAILS` no tienen cupo; sirve para tus propias demos y pruebas.
- Los límites por IP y el tope global siguen activos como segunda barrera: una persona puede tener varias
  cuentas de Google.

### Crear el client ID de OAuth

1. En [Google Cloud Console → Credenciales](https://console.cloud.google.com/apis/credentials) crea un
   **ID de cliente de OAuth** de tipo **Aplicación web** (la consola pide configurar antes la pantalla de
   consentimiento).
2. En **Orígenes autorizados de JavaScript** agrega `https://validador-ideas.fly.dev` y, para desarrollo,
   `http://localhost:5180` y `http://localhost`. No hacen falta URI de redireccionamiento: el botón abre una
   ventana emergente.
3. Copia el ID de cliente a `GOOGLE_CLIENT_ID`. Es un identificador público y no hay *client secret* que guardar.
4. Genera el secreto de la cookie con `openssl rand -hex 32` y guárdalo en `SESSION_SECRET`.

El frontend no necesita el client ID al compilar: lo recibe del API en `GET /api/me`. El API envía
`Cross-Origin-Opener-Policy: same-origin-allow-popups` y `Referrer-Policy: strict-origin-when-cross-origin`,
que la ventana emergente de Google necesita para devolver el resultado a la página.

## Configuración del API (`apps/api/.env`)

| Variable | Para qué sirve |
| --- | --- |
| `ANTHROPIC_API_KEY` | Clave de Claude (obligatoria en el servidor de producción) |
| `ANTHROPIC_MODEL` | Modelo (por defecto `claude-opus-5-5`) |
| `EFFORT_ROUTING` / `EFFORT_AGENTS` / `EFFORT_BRIEF` | Profundidad de razonamiento por tarea; menor = más rápido y barato |
| `GOOGLE_CLIENT_ID` | ID de cliente OAuth para iniciar sesión con Google (obligatorio con `LLM_MODE=anthropic`) |
| `SESSION_SECRET` | Secreto de al menos 32 caracteres que firma la cookie de sesión (obligatorio con `LLM_MODE=anthropic`); cambiarlo cierra todas las sesiones |
| `CONVERSATIONS_PER_DAY_PER_USER` | Conversaciones que cada cuenta puede iniciar cada 24 horas (por defecto 2) |
| `UNLIMITED_EMAILS` | Correos, separados por coma, de las cuentas sin cupo de conversaciones |
| `MAX_TURNS_PER_CONVERSATION`, `MESSAGES_PER_HOUR_PER_IP`, `CONVERSATIONS_PER_DAY_PER_IP`, `MESSAGES_PER_DAY_TOTAL` | Límites anti-abuso para controlar el gasto |
| `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY` | Aviso por correo de cada lead con EmailJS (opcional); la cuenta debe permitir la API fuera del navegador |
| `ADMIN_TOKEN` | Habilita `GET /api/admin/leads` con `Authorization: Bearer <token>` |
| `ALLOWED_ORIGINS` | Orígenes del frontend si se despliega en otro dominio |
| `TRUST_PROXY` | `true` detrás de un proxy o CDN, para limitar por la IP real |
| `CLIENT_IP_HEADER` | Encabezado con la IP real (`fly-client-ip` en Fly.io; por defecto `x-forwarded-for`) |

Si una respuesta del modelo se rechaza por políticas de seguridad, la API reintenta automáticamente en el
modelo de respaldo recomendado por Anthropic (`fallbacks: "default"`).

## Despliegue

**Opción A: un solo contenedor (recomendada).** El `Dockerfile` compila todo y el API sirve el frontend en
el mismo dominio. Funciona en Render, Railway, Fly.io o cualquier VPS:

```bash
docker build -t validador-ideas .
docker run -p 8787:8787 -v validador-data:/data \
  -e ANTHROPIC_API_KEY=... -e HASH_SALT=... \
  -e GOOGLE_CLIENT_ID=... -e SESSION_SECRET=... validador-ideas
```

Para Fly.io ya está listo `fly.toml`. Antes del primer despliegue con inicio de sesión, pon tu client ID en
`GOOGLE_CLIENT_ID` (en `fly.toml` o como secreto) y define el secreto de la cookie:

```bash
fly secrets set SESSION_SECRET=$(openssl rand -hex 32)
fly secrets set UNLIMITED_EMAILS=tu-correo@gmail.com   # opcional: tus cuentas sin cupo
fly deploy --ha=false   # publica la app con su volumen en /data
```

Monta un volumen persistente en `/data` para conservar la base de datos SQLite. El esquema se actualiza solo al
arrancar (`PRAGMA user_version`); las conversaciones anónimas de antes del inicio de sesión se conservan sin
dueño y solo se pueden consultar con `ADMIN_TOKEN`.

**Opción B: separados (sin soporte por ahora).** Frontend estático (Vercel, Netlify o GitHub Pages) con
`VITE_API_URL` apuntando al API, y el API en un servicio de Node con `ALLOWED_ORIGINS` igual al dominio del
frontend. La cookie de sesión es del mismo origen, así que con el API en otro dominio no se puede iniciar
sesión; haría falta `SameSite=None`, `credentials: 'include'` en el frontend y `credentials: true` en CORS.

## Privacidad

- La IP del cliente no se guarda: solo un hash con sal (`HASH_SALT`) para limitar el abuso.
- Para usar el panel hay que iniciar sesión con Google. De la cuenta se guardan su identificador, el nombre y
  el correo, desde el primer momento, para identificar al visitante, ligarle sus conversaciones y aplicar el
  cupo diario. No se accede a su buzón, sus contactos ni sus archivos.
- El resumen y los datos de contacto (nombre y correo vienen prellenados con los de Google y se pueden cambiar)
  se envían únicamente al final, con consentimiento explícito.
- Las estimaciones se muestran como orientativas; la cotización formal se hace en una sesión de diagnóstico.
