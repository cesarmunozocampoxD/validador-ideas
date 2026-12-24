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
apps/api        API en Node + Hono: orquestación de agentes, SQLite, límites anti-abuso, correo
apps/web        Frontend en React 19 + Vite + MUI
packages/shared Tipos y esquemas compartidos (agentes, eventos del chat, brief, lead)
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

- `LLM_MODE=mock` da respuestas de ejemplo sin IA ni costo (útil para trabajar la interfaz).
- `LLM_MODE=anthropic` usa Claude. En tu máquina basta con iniciar sesión con `ant auth login`
  (o definir `ANTHROPIC_API_KEY` en `apps/api/.env`).

```bash
npm run typecheck   # TypeScript en todos los paquetes
npm test            # pruebas del API y del frontend (Vitest)
npm run build       # web → apps/web/dist, API → apps/api/dist
npm start           # API de producción; sirve también el frontend compilado
```

## Configuración del API (`apps/api/.env`)

| Variable | Para qué sirve |
| --- | --- |
| `ANTHROPIC_API_KEY` | Clave de Claude (obligatoria en el servidor de producción) |
| `ANTHROPIC_MODEL` | Modelo (por defecto `claude-opus-5-5`) |
| `EFFORT_ROUTING` / `EFFORT_AGENTS` / `EFFORT_BRIEF` | Profundidad de razonamiento por tarea; menor = más rápido y barato |
| `MAX_TURNS_PER_CONVERSATION`, `MESSAGES_PER_HOUR_PER_IP`, `CONVERSATIONS_PER_DAY_PER_IP`, `MESSAGES_PER_DAY_TOTAL` | Límites anti-abuso para controlar el gasto. Los límites por IP se guardan en SQLite y sobreviven a los reinicios; el tope global cuenta mensajes y resúmenes generados |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Captcha de Cloudflare Turnstile al iniciar una conversación (opcional; sin las dos claves queda apagado). El widget debe permitir el dominio del frontend |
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
  -e ANTHROPIC_API_KEY=... -e HASH_SALT=... validador-ideas
```

Para Fly.io ya está listo `fly.toml`: `fly deploy --ha=false` publica la app con su volumen en `/data`.

Monta un volumen persistente en `/data` para conservar la base de datos SQLite.

**Opción B: separados.** Frontend estático (Vercel, Netlify o GitHub Pages) con `VITE_API_URL` apuntando al
API, y el API en un servicio de Node con `ALLOWED_ORIGINS` igual al dominio del frontend.

## Privacidad

- La IP del cliente no se guarda: solo un hash con sal (`HASH_SALT`) para limitar el abuso.
- Los datos de contacto se piden únicamente al final, con consentimiento explícito.
- Las estimaciones se muestran como orientativas; la cotización formal se hace en una sesión de diagnóstico.
