#!/usr/bin/env bash
# =================================================================================
#  CellClaw - Instalador Nativo para Termux Android
#  Uso:
#    bash setup.sh         → Menú automático (detecta si ya está instalado)
#    bash setup.sh --fresh → Forzar reinstalación completa
#    bash setup.sh --start → Solo arrancar el agente (sin reinstalar)
# =================================================================================

set -e

# ── Colores ───────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
BG_GREEN='\033[42;30m'
BG_CYAN='\033[46;30m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

CONF="$HOME/.cellclaw/cellclaw.json"
BOOT_SCRIPT="$HOME/.termux/boot/start-cellclaw.sh"

# ── Banner ────────────────────────────────────────────────────────────
show_banner() {
  echo -e "${CYAN}"
  echo "    🦞 CellClaw — Agente Android para Termux"
  echo "    ──────────────────────────────────────────"
  echo -e "${NC}"
}

# ── Solo arrancar (sin reinstalar) ───────────────────────────────────
do_start_only() {
  show_banner
  echo -e "${YELLOW}▶  Modo arranque rápido${NC}"

  if [ ! -f "$CONF" ]; then
    echo -e "${RED}❌ No se encontró la configuración ($CONF).${NC}"
    echo -e "${CYAN}→  Ejecuta 'bash setup.sh' para la instalación completa.${NC}"
    exit 1
  fi

  if ! command -v pm2 >/dev/null 2>&1; then
    echo -e "${YELLOW}→ PM2 no encontrado. Reinstalando...${NC}"
    npm install -g pm2
  fi

  # Activar Shizuku
  local RPATH=""
  for p in "$HOME/bin/rish" "/data/data/com.termux/files/usr/bin/rish"; do
    [ -f "$p" ] && { RPATH="$p"; break; }
  done
  command -v rish >/dev/null 2>&1 && RPATH="$(command -v rish)"

  if [ -n "$RPATH" ]; then
    if ! "$RPATH" -c "echo ok" 2>/dev/null | grep -q ok; then
      echo -e "${YELLOW}→ Activando Shizuku...${NC}"
      local SS="/sdcard/Android/data/moe.shizuku.privileged.api/files/start.sh"
      su -c "sh $SS" 2>/dev/null || adb shell sh "$SS" 2>/dev/null || true
      sleep 2
    fi
    if "$RPATH" -c "echo ok" 2>/dev/null | grep -q ok; then
      echo -e "${GREEN}✔  Shizuku activo.${NC}"
    else
      echo -e "${YELLOW}⚠  Shizuku no responde. Abre la app manualmente.${NC}"
    fi
  else
    echo -e "${YELLOW}⚠  rish no encontrado. Ejecuta: claw shizuku-setup${NC}"
  fi

  # Ir al directorio del proyecto
  local PDIR=""
  [ -f "$HOME/.cellclaw/project_dir" ] && PDIR="$(cat "$HOME/.cellclaw/project_dir")"
  if [ -z "$PDIR" ] || [ ! -d "$PDIR" ]; then
    PDIR="$(pwd)"
  fi
  cd "$PDIR" || true

  # Arrancar PM2 (delete + start es más fiable que resurrect)
  pm2 delete cellclaw 2>/dev/null || true
  if [ -f "pm2.config.js" ]; then
    pm2 start pm2.config.js
  else
    pm2 start index.js --name cellclaw
  fi
  pm2 save --force
  termux-wake-lock 2>/dev/null || true

  echo ""
  echo -e "${BG_GREEN}  ✔  CellClaw corriendo  ${NC}"
  echo ""
  echo -e "  ${CYAN}claw status${NC}   — Ver estado"
  echo -e "  ${CYAN}claw logs${NC}     — Ver logs"
  echo -e "  ${CYAN}claw help${NC}     — Todos los comandos"
  echo ""
}

# ── Instalación / Re-instalación completa ────────────────────────────
do_full_install() {
  show_banner

  if [ -f "$CONF" ] && [ "$FORCE_FRESH" != "1" ]; then
    echo -e "${BG_CYAN}  ⚙  CellClaw ya está instalado  ${NC}"
    echo ""
    echo -e "  ${GREEN}[1]${NC} Arrancar el agente (rápido)"
    echo -e "  ${GREEN}[2]${NC} Reconfigurar credenciales"
    echo -e "  ${GREEN}[3]${NC} Reinstalación completa"
    echo -e "  ${GREEN}[4]${NC} Salir"
    echo ""
    read -rp "  Selección [1-4]: " CHOICE

    case "$CHOICE" in
      1) do_start_only; exit 0 ;;
      2)
        do_config_wizard
        do_apply_config
        echo -e "${GREEN}✔  Configuración actualizada.${NC}"
        echo -e "${CYAN}→  Aplica con: claw reload${NC}"
        do_install_claw_bin
        exit 0
        ;;
      3) FORCE_FRESH=1 ;;
      4) exit 0 ;;
      *) echo -e "${YELLOW}Opción inválida.${NC}"; exit 1 ;;
    esac
  fi

  # ── Paso 1: Almacenamiento ────────────────────────────────────────
  echo -e "${YELLOW}[1/7] Configurando almacenamiento...${NC}"
  if [ ! -d ~/storage/shared ]; then
    termux-setup-storage
    echo -e "${CYAN}→ Por favor concédale permiso a Termux y presione Enter...${NC}"
    read -r
  fi

  # ── Paso 2: Dependencias ──────────────────────────────────────────
  echo -e "\n${YELLOW}[2/7] Instalando dependencias de Termux...${NC}"
  
  if ! pkg update -y; then
    echo -e "\n${YELLOW}⚠ Detectado problema con el repositorio de Termux. Intentando usar el repositorio oficial...${NC}"
    echo "deb https://packages.termux.dev/apt/termux-main stable main" > "$PREFIX/etc/apt/sources.list"
    if ! pkg update -y; then
      echo -e "${RED}❌ Sigue fallando la actualización de repositorios.${NC}"
      echo -e "${CYAN}→ Por favor, ejecuta el comando 'termux-change-repo' manualmente, selecciona 'Main repository' y luego elige un servidor diferente (por ejemplo, 'Mirrors by Grimmler' o 'Tsinghua'). Después vuelve a intentar 'bash setup.sh'.${NC}"
      exit 1
    fi
  fi

  pkg upgrade -y
  pkg install -y git curl wget build-essential python termux-api nodejs openssl ncurses-utils android-tools

  # Agregar rutas del sistema Android al PATH (am, pm, dumpsys, input, etc.)
  if ! grep -q '/system/bin' ~/.bashrc 2>/dev/null; then
    echo 'export PATH="$PATH:/system/bin:/system/xbin:/vendor/bin"' >> ~/.bashrc
    echo -e "  ${GREEN}✔  /system/bin agregado al PATH permanentemente${NC}"
  fi
  export PATH="$PATH:/system/bin:/system/xbin:/vendor/bin"

  # ── Paso 3: Node.js / PM2 ─────────────────────────────────────────
  echo -e "\n${YELLOW}[3/7] Configurando Node.js y PM2...${NC}"
  export HOME=/data/data/com.termux/files/home

  node_version=$(node -v 2>/dev/null || echo "0")
  if [[ "$node_version" < "v18" ]]; then
    echo -e "${RED}❌ Node.js debe ser v18+. Actual: $node_version${NC}"
    exit 1
  fi

  npm install -g pnpm pm2
  pnpm config set package-import-method copy

  # ── Paso 4: Módulos del proyecto ──────────────────────────────────
  echo -e "\n${YELLOW}[4/7] Instalando módulos del proyecto...${NC}"
  mkdir -p ~/.cellclaw/workspace ~/.cellclaw/logs ~/.cellclaw/history

  if [ ! -d "node_modules" ]; then
    pnpm install
  fi

  # Guardar ruta del proyecto
  echo "$(pwd)" > "$HOME/.cellclaw/project_dir"

  # ── Configuración de credenciales ─────────────────────────────────
  do_config_wizard
  do_apply_config
  do_install_claw_bin

  # ── Paso 5: Shizuku ───────────────────────────────────────────────
  echo -e "\n${YELLOW}[5/7] Configurando Shizuku (acceso privilegiado)...${NC}"
  do_shizuku_setup

  # ── Paso 6: Auto-arranque ─────────────────────────────────────────
  echo -e "\n${YELLOW}[6/7] Configurando auto-arranque (Termux:Boot)...${NC}"
  mkdir -p ~/.termux/boot
  local THIS_DIR
  THIS_DIR="$(pwd)"
  cat > "$BOOT_SCRIPT" << EOF
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
# Shizuku
_S="/sdcard/Android/data/moe.shizuku.privileged.api/files/start.sh"
[ -f "\$_S" ] && { su -c "sh \$_S" 2>/dev/null; adb shell sh "\$_S" 2>/dev/null; } || true
sleep 3
# CellClaw
cd $THIS_DIR 2>/dev/null || true
pm2 resurrect 2>/dev/null || pm2 start pm2.config.js 2>/dev/null || true
pm2 save --force 2>/dev/null || true
EOF
  chmod +x "$BOOT_SCRIPT"
  termux-wake-lock 2>/dev/null || true

  # ── Paso 7: Iniciar PM2 ───────────────────────────────────────────
  echo -e "\n${YELLOW}[7/7] Iniciando CellClaw con PM2...${NC}"
  pm2 delete cellclaw 2>/dev/null || true
  pm2 start pm2.config.js
  pm2 save --force

  # ── Éxito ─────────────────────────────────────────────────────────
  echo ""
  echo -e "${GREEN}=================================================================${NC}"
  echo -e "${BG_GREEN}  ¡CellClaw instalado y corriendo con éxito!  ${NC}"
  echo -e "${GREEN}=================================================================${NC}"
  echo ""
  echo -e "  ${BOLD}Comandos (desde cualquier directorio):${NC}"
  echo ""
  echo -e "  ${CYAN}claw start${NC}             Inicia el agente + Shizuku"
  echo -e "  ${CYAN}claw stop${NC}              Detiene el agente"
  echo -e "  ${CYAN}claw restart${NC}           Reinicia el agente"
  echo -e "  ${CYAN}claw status${NC}            Estado del proceso"
  echo -e "  ${CYAN}claw logs${NC}              Ver logs"
  echo -e "  ${CYAN}claw set-model${NC}         Cambiar modelo LLM"
  echo -e "  ${CYAN}claw help${NC}              Todos los comandos"
  echo ""
  echo -e "  ${BOLD}Shizuku:${NC}"
  echo -e "  ${CYAN}claw shizuku-status${NC}    Estado de Shizuku"
  echo -e "  ${CYAN}claw shizuku-start${NC}     Arrancar servidor"
  echo -e "  ${CYAN}claw shizuku-setup${NC}     Asistente de configuración"
  echo ""
  echo -e "  Envía ${CYAN}/start${NC} a tu Bot de Telegram para comenzar."
  echo ""
}

# ── Shizuku: instalación y activación ────────────────────────────────
do_shizuku_setup() {
  local SHIZUKU_PKG="moe.shizuku.privileged.api"
  local SHIZUKU_APK_URL="https://github.com/RikkaApps/Shizuku/releases/download/v13.6.0/shizuku-v13.6.0.r1086.2650830c-release.apk"
  local SHIZUKU_APK="/sdcard/Shizuku.apk"
  local SCRIPT_DIR
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  local LOCAL_APK="${SCRIPT_DIR}/vendor/shizuku/shizuku.apk"
  local SHIZUKU_START="/sdcard/Android/data/${SHIZUKU_PKG}/files/start.sh"

  mkdir -p "$HOME/bin"

  # 1. Ya está funcionando?
  if command -v rish >/dev/null 2>&1 && rish -c "echo ok" 2>/dev/null | grep -q ok; then
    echo -e "  ${GREEN}✔  Shizuku ya está activo y funcionando.${NC}"
    return 0
  fi

  # 2. Instalar APK si no está
  if ! pm list packages 2>/dev/null | grep -q "$SHIZUKU_PKG"; then
    if [ -f "$LOCAL_APK" ]; then
      echo -e "  → Usando APK incluido (vendor/shizuku/shizuku.apk)..."
      cp "$LOCAL_APK" "$SHIZUKU_APK"
    else
      echo -e "  → Descargando Shizuku desde GitHub..."
      if ! curl -L -o "$SHIZUKU_APK" "$SHIZUKU_APK_URL" --progress-bar 2>/dev/null; then
        echo -e "  ${YELLOW}⚠  No se pudo descargar. Instala manualmente: https://shizuku.rikka.app${NC}"
        return 1
      fi
    fi

    echo -e "  → Instalando Shizuku..."
    if pm install -r "$SHIZUKU_APK" 2>/dev/null; then
      echo -e "  ${GREEN}✔  Shizuku instalado.${NC}"
    elif command -v adb >/dev/null 2>&1; then
      adb install -r "$SHIZUKU_APK" 2>/dev/null && \
        echo -e "  ${GREEN}✔  Shizuku instalado vía ADB.${NC}" || \
        echo -e "  ${YELLOW}⚠  Instalación falló. Instala manualmente: $SHIZUKU_APK${NC}"
    else
      echo -e "  ${YELLOW}⚠  Instala el APK manualmente: $SHIZUKU_APK${NC}"
    fi
  else
    echo -e "  ${GREEN}✔  Shizuku ya instalado.${NC}"
  fi

  # 3. Activar servidor — root primero
  if su -c "echo shizuku_root_ok" 2>/dev/null | grep -q shizuku_root_ok; then
    echo -e "  → Root detectado. Iniciando Shizuku..."
    su -c "sh ${SHIZUKU_START}" 2>/dev/null && {
      echo -e "  ${GREEN}✔  Servidor Shizuku iniciado vía root.${NC}"
      _setup_rish
      return 0
    }
  fi

  # 3b. ADB loopback (Android 11+)
  local ANDROID_VER
  ANDROID_VER=$(getprop ro.build.version.release 2>/dev/null | cut -d'.' -f1)
  if [ "${ANDROID_VER:-0}" -ge 11 ] 2>/dev/null; then
    echo ""
    echo -e "  ${BG_CYAN}  Configuración de Shizuku vía ADB inalámbrico  ${NC}"
    echo ""
    echo -e "  Pasos ${BOLD}(UNA SOLA VEZ)${NC}:"
    echo -e "  ${CYAN}1.${NC} Ajustes → Opciones de desarrollador"
    echo -e "  ${CYAN}2.${NC} Activa 'Depuración inalámbrica'"
    echo -e "  ${CYAN}3.${NC} Pulsa sobre 'Depuración inalámbrica' (el texto)"
    echo -e "  ${CYAN}4.${NC} Pulsa 'Emparejar con código'"
    echo ""
    read -rp "  [Enter cuando tengas el diálogo abierto] " _
    echo ""
    read -rp "  Puerto de emparejamiento (ej: 45678): " PAIR_PORT
    read -rp "  Código de emparejamiento (6 dígitos): " PAIR_CODE

    if [ -n "$PAIR_PORT" ] && [ -n "$PAIR_CODE" ]; then
      echo -e "  → Emparejando..."
      if adb pair "localhost:${PAIR_PORT}" "${PAIR_CODE}" 2>/dev/null; then
        echo -e "  ${GREEN}✔  Emparejamiento exitoso.${NC}"
        echo ""
        echo -e "  Mira 'Escuchando en puerto XXXXX'"
        read -rp "  Puerto de conexión: " CONN_PORT

        if adb connect "localhost:${CONN_PORT}" 2>/dev/null | grep -q -E "(connected|already)"; then
          echo -e "  ${GREEN}✔  ADB conectado.${NC}"
          adb shell sh "${SHIZUKU_START}" 2>/dev/null && \
            echo -e "  ${GREEN}✔  Servidor Shizuku iniciado vía ADB.${NC}"
        fi
      else
        echo -e "  ${YELLOW}⚠  Emparejamiento fallido. Verifica puerto y código.${NC}"
      fi
    fi
  fi

  # 4. Instalar rish en el PATH
  _setup_rish

  # Verificación final
  if command -v rish >/dev/null 2>&1 && rish -c "echo ok" 2>/dev/null | grep -q ok; then
    echo -e "  ${GREEN}✔  Shizuku completamente configurado.${NC}"
  else
    echo -e "  ${YELLOW}⚠  Shizuku no activo. Puedes iniciarlo luego con:${NC}"
    echo -e "     ${CYAN}claw shizuku-start${NC}  o  ${CYAN}claw shizuku-setup${NC}"
  fi
}

_setup_rish() {
  local DEST="$HOME/bin"
  mkdir -p "$DEST"

  local paths=(
    "/data/user/0/moe.shizuku.privileged.api/files/rish"
    "/data/data/moe.shizuku.privileged.api/files/rish"
  )

  for src in "${paths[@]}"; do
    if [ -f "$src" ]; then
      cp "$src" "${DEST}/rish"
      chmod +x "${DEST}/rish"
      echo -e "  ${GREEN}✔  rish instalado en ${DEST}/rish${NC}"
      break
    fi
  done

  if ! grep -q 'HOME/bin' ~/.bashrc 2>/dev/null; then
    echo 'export PATH="$HOME/bin:$PATH"' >> ~/.bashrc
  fi
  export PATH="$HOME/bin:$PATH"
}

# ── Wizard de credenciales ────────────────────────────────────────────
do_config_wizard() {
  echo ""
  echo -e "${BG_GREEN}  Configuración de Credenciales  ${NC}"
  echo ""

  read -rp "1. API Key de OpenRouter (sk-or-v1-...): " LLM_KEY
  [ -z "$LLM_KEY" ] && { echo -e "${RED}❌ Obligatorio.${NC}"; exit 1; }

  read -rp "2. Chat ID de Telegram (numérico): " CHAT_ID
  [ -z "$CHAT_ID" ] && { echo -e "${RED}❌ Obligatorio.${NC}"; exit 1; }

  read -rp "3. Token del Bot de Telegram: " BOT_TOKEN
  [ -z "$BOT_TOKEN" ] && { echo -e "${RED}❌ Obligatorio.${NC}"; exit 1; }

  read -rp "4. Modelo [Enter = deepseek/deepseek-chat]: " LLM_MODEL
  [ -z "$LLM_MODEL" ] && LLM_MODEL="deepseek/deepseek-chat"

  read -rp "5. Delay de reinicio ms [Enter = 5000]: " RESTART_DELAY
  [ -z "$RESTART_DELAY" ] && RESTART_DELAY="5000"

  export LLM_KEY LLM_MODEL BOT_TOKEN CHAT_ID RESTART_DELAY
}

do_apply_config() {
  echo -e "  Escribiendo configuración en $CONF..."
  cp cellclaw.template.json "$CONF"
  sed -i "s|<TU_OPENROUTER_API_KEY>|$LLM_KEY|g"     "$CONF"
  sed -i "s|<TU_TELEGRAM_BOT_TOKEN>|$BOT_TOKEN|g"   "$CONF"
  sed -i "s|<TU_CHAT_ID>|$CHAT_ID|g"                "$CONF"
  sed -i "s|<TU_OPENROUTER_MODEL>|$LLM_MODEL|g"     "$CONF"
  echo -e "  ${GREEN}✔  Configuración guardada.${NC}"
}

do_install_claw_bin() {
  local claw_script
  claw_script="$(pwd)/claw"
  if [ -f "$claw_script" ]; then
    chmod +x "$claw_script"
    local bin_dest="$PREFIX/bin/claw"
    ln -sf "$claw_script" "$bin_dest" 2>/dev/null || cp "$claw_script" "$bin_dest"
    chmod +x "$bin_dest"
    echo -e "  ${GREEN}✔  Comando 'claw' instalado globalmente.${NC}"
  fi
}

# ── Entry point ───────────────────────────────────────────────────────
FORCE_FRESH=0

case "${1:-}" in
  --start)  do_start_only; exit 0 ;;
  --fresh)  FORCE_FRESH=1; do_full_install ;;
  *)        do_full_install ;;
esac
