# 🦞 CellClaw

Agente IA autónomo para Android corriendo en **Termux**. Diseñado para operar sobre hardware ARM sin Docker ni dependencias nativas complejas, usando modelos de OpenRouter (DeepSeek, Claude, Gemini, etc.) por API y controlado exclusivamente vía Telegram.

---

## 📦 Instalación

```bash
# 1. Clona el proyecto en tu Termux
git clone https://github.com/tu-usuario/cellclaw ~/cellclaw
cd ~/cellclaw

# 2. Ejecuta el instalador
bash setup.sh
```

El instalador detecta automáticamente si CellClaw ya está instalado y ofrece un menú:

| Opción | Descripción |
|--------|-------------|
| `[1]` | **Arranque rápido** — Solo inicia el agente sin reinstalar nada |
| `[2]` | **Reconfigurar** — Cambia credenciales (API Key, Token, Modelo) |
| `[3]` | **Reinstalación completa** — Desde cero |

### Arranque directo (sin menú)

```bash
bash setup.sh --start   # Solo arranca el agente
bash setup.sh --fresh   # Reinstalación forzada desde cero
```

---

## 🖥️ Comandos en Termux (`claw`)

Después de la instalación, el comando `claw` queda disponible globalmente:

### Gestión del proceso

| Comando | Descripción |
|---------|-------------|
| `claw start` | Inicia CellClaw (sin reinstalar nada) |
| `claw stop` | Detiene el agente |
| `claw restart` | Reinicia el agente |
| `claw reload` | Recarga config del disco **sin cortar el servicio** |
| `claw status` | Estado del proceso + configuración actual |
| `claw save` | Guarda el estado en PM2 (persiste en reboot) |
| `claw autostart` | Activa el inicio automático al encender el teléfono |

### Logs

| Comando | Descripción |
|---------|-------------|
| `claw logs` | Últimas 50 líneas de log |
| `claw logs 200` | Últimas 200 líneas |
| `claw logs-live` | Log en tiempo real (Ctrl+C para salir) |
| `claw clear-logs` | Borra los archivos de log |

### Configuración (sin reiniciar el agente)

| Comando | Descripción |
|---------|-------------|
| `claw set-model` | Cambia el modelo LLM (muestra menú con opciones) |
| `claw set-model deepseek/deepseek-r1` | Cambia el modelo directamente |
| `claw set-key` | Cambia la API Key de OpenRouter (pide en modo seguro) |
| `claw set-token` | Cambia el Token del bot de Telegram |
| `claw config` | Muestra el archivo `cellclaw.json` actual |
| `claw config-edit` | Abre el config en `nano` para edición manual |

> ⚡ Después de `set-model` o `set-key`, ejecuta `claw reload` para aplicar sin reiniciar.

### Memoria y mantenimiento

| Comando | Descripción |
|---------|-------------|
| `claw clear-memory` | Borra el historial de conversaciones |
| `claw setup` | Ejecuta el instalador completo |
| `claw info` | Versiones de Node.js, PM2, python3... |
| `claw help` | Lista todos los comandos disponibles |

---

## 💬 Comandos en Telegram

Desde cualquier mensaje con el bot:

### Información

| Comando | Descripción |
|---------|-------------|
| `/start` | Saludo e info del agente |
| `/status` | Estado: modelo, uptime, mensajes en sesión |
| `/modelo` | Ver el modelo LLM activo |
| `/modelos` | Lista de modelos populares de OpenRouter |
| `/ayuda` | Todos los comandos disponibles |

### Cambiar configuración en caliente

| Comando | Descripción |
|---------|-------------|
| `/setmodel deepseek/deepseek-r1` | Cambia el modelo **instantáneamente** |
| `/setkey sk-or-v1-...` | Cambia la API Key **instantáneamente** |
| `/reload` | Recarga el archivo de config desde disco |

### Memoria

| Comando | Descripción |
|---------|-------------|
| `/clearmemory` | Borra el historial de conversación de tu sesión |

> 🔒 El bot **solo** responde al `chat_id` configurado. Cualquier otro ID es ignorado.

---

## ⚡ Flujos rápidos habituales

```bash
# Cambiar modelo desde Termux y aplicar sin reiniciar
claw set-model deepseek/deepseek-r1
claw reload

# Cambiar API Key de forma segura
claw set-key
# (Se pedirá en modo silencioso, sin mostrar la key en pantalla)
claw reload

# El agente se detuvo, arrancarlo de nuevo
claw start

# Ver qué está pasando en tiempo real
claw logs-live

# Ver estado completo
claw status
```

---

## 🏗️ Estructura del proyecto

```
cellclaw/
├── claw               # CLI manager para Termux
├── setup.sh           # Instalador con detección de instalación existente
├── index.js           # Punto de entrada
├── pm2.config.js      # Configuración del daemon PM2
├── cellclaw.template.json  # Plantilla de configuración
└── src/
    ├── agent/
    │   ├── runtime.js    # Motor del agente (llamadas al LLM)
    │   └── prompts.js    # Sistema de prompts y skills
    ├── channels/
    │   └── telegram.js   # Canal Telegram + comandos del sistema
    ├── config/
    │   └── loader.js     # Cargador de configuración
    ├── memory/
    │   └── store.js      # Persistencia de conversaciones
    └── tools/
        └── index.js      # Herramientas del agente
```

---

## 🔧 Archivo de configuración

Ubicación: `~/.cellclaw/cellclaw.json`

```json
{
  "llm": {
    "model": "deepseek/deepseek-chat",
    "apiKey": "sk-or-v1-...",
    "maxTokens": 4096,
    "temperature": 0.5
  },
  "telegram": {
    "token": "123456:ABCDE...",
    "allowFrom": ["TU_CHAT_ID"]
  },
  "workspace": "~/.cellclaw/workspace",
  "memory": {
    "maxHistory": 30,
    "persistPath": "~/.cellclaw/history"
  }
}
```

---

## 📋 Requisitos

- Android con **Termux** instalado (desde F-Droid)
- **Termux:Boot** (para inicio automático al encender)
- **Termux:API** (para herramientas del sistema)
- Node.js 18+ (se instala con `pkg install nodejs`)
- Cuenta en [OpenRouter](https://openrouter.ai) con API Key
- Bot de Telegram creado con [@BotFather](https://t.me/BotFather)
