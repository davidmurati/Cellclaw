'use strict';

const execTool   = require('./exec');
const android    = require('./android');
const files      = require('./files');
const web        = require('./web');
const shizuku    = require('./shizuku');

// ── Tool Definitions (OpenAI function-calling format) ─────────────
const DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'exec',
      description: 'Ejecuta un comando shell en Termux. Usa esto para comandos que no tienen herramienta dedicada.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Comando bash a ejecutar' },
          timeout: { type: 'number', description: 'Timeout en ms (default 15000)' },
        },
        required: ['command'],
      },
    },
  },

  // ── Android / pantalla ──────────────────────────────
  {
    type: 'function',
    function: {
      name: 'android_ui_dump',
      description: 'Muestra todos los elementos de la interfaz actual del teléfono: textos, botones y coordenadas para hacer click. Úsala ANTES de android_tap para encontrar dónde hacer click.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_screenshot',
      description: 'Toma un screenshot de la pantalla. Úsalo para contexto visual cuando android_ui_dump no sea suficiente.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_tap',
      description: 'Hace un toque (click) en coordenadas X,Y de la pantalla.',
      parameters: {
        type: 'object',
        properties: {
          x: { type: 'number', description: 'Coordenada horizontal' },
          y: { type: 'number', description: 'Coordenada vertical' },
        },
        required: ['x', 'y'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_type',
      description: 'Escribe texto en el campo de entrada activo (como si se estuviera tecleando).',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: 'Texto a escribir' } },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_swipe',
      description: 'Desliza la pantalla (scroll, swipe).',
      parameters: {
        type: 'object',
        properties: {
          x1: { type: 'number' }, y1: { type: 'number' },
          x2: { type: 'number' }, y2: { type: 'number' },
          duration: { type: 'number', description: 'ms (default 300)' },
        },
        required: ['x1', 'y1', 'x2', 'y2'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_key',
      description: 'Presiona una tecla del sistema Android.',
      parameters: {
        type: 'object',
        properties: {
          key: {
            type: 'string',
            enum: ['back', 'home', 'enter', 'recent', 'delete', 'space', 'volume_up', 'volume_down'],
          },
        },
        required: ['key'],
      },
    },
  },

  // ── Apps ────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'android_open_app',
      description: 'Abre una app instalada. Acepta el nombre del paquete (com.google.android.youtube) o paquete/actividad.',
      parameters: {
        type: 'object',
        properties: {
          package: { type: 'string', description: 'Paquete de la app. Ej: com.spotify.music, com.whatsapp' },
          background: { type: 'boolean', description: 'Opcional. true=abrir en PANTALLA DIVIDIDA para poder observar al mismo tiempo que el usuario. false=pantalla completa (default).' },
        },
        required: ['package'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_open_url',
      description: 'Abre una URL en el navegador predeterminado.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_call',
      description: 'Abre el marcador con un número (direct=false) o llama directamente (direct=true). Siempre confirma con el usuario antes.',
      parameters: {
        type: 'object',
        properties: {
          number: { type: 'string' },
          direct: { type: 'boolean', description: 'true=llamar, false=solo abrir marcador' },
        },
        required: ['number'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_list_apps',
      description: 'Lista las apps instaladas en el teléfono.',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['user', 'system', 'all'], description: 'user=solo del usuario (default)' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_stop_app',
      description: 'Fuerza el cierre de una app.',
      parameters: {
        type: 'object',
        properties: { package: { type: 'string' } },
        required: ['package'],
      },
    },
  },

  // ── Contactos & SMS ─────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'android_contacts',
      description: 'Busca contactos del teléfono. Sin query devuelve todos.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Nombre parcial a buscar' } },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_sms_list',
      description: 'Lee mensajes SMS del teléfono.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'Cuántos leer (default 10)' },
          type:  { type: 'string', enum: ['inbox', 'sent', 'all'] },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_send_sms',
      description: 'Envía un SMS. IMPORTANTE: siempre pide confirmación al usuario antes de enviar.',
      parameters: {
        type: 'object',
        properties: {
          number:  { type: 'string' },
          message: { type: 'string' },
        },
        required: ['number', 'message'],
      },
    },
  },

  // ── Sensores ─────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'android_location',
      description: 'Obtiene la ubicación GPS actual del teléfono.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_battery',
      description: 'Muestra el estado actual de la batería.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_camera',
      description: 'Toma una foto con la cámara del teléfono.',
      parameters: {
        type: 'object',
        properties: {
          camera: { type: 'number', description: '0=trasera, 1=frontal' },
          path:   { type: 'string', description: 'Ruta donde guardar (default /sdcard/cellclaw_photo.jpg)' },
        },
        required: [],
      },
    },
  },

  // ── Multimedia & sistema ──────────────────────────────
  {
    type: 'function',
    function: {
      name: 'android_speak',
      description: 'Hace que el teléfono hable en voz alta con TTS.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          lang: { type: 'string', description: 'Locale (default es-ES)' },
        },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_notify',
      description: 'Muestra una notificación en el teléfono.',
      parameters: {
        type: 'object',
        properties: {
          title:   { type: 'string' },
          content: { type: 'string' },
        },
        required: ['title', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_vibrate',
      description: 'Hace vibrar el teléfono.',
      parameters: {
        type: 'object',
        properties: { duration: { type: 'number', description: 'ms (default 500)' } },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'android_screen_size',
      description: 'Devuelve la resolución de pantalla del teléfono (necesario para calcular coordenadas precisas).',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },

  // ── Archivos ──────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Lee el contenido de un archivo.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Escribe o crea un archivo con el contenido dado. SOBREESCRIBE el archivo si ya existe.',
      parameters: {
        type: 'object',
        properties: {
          path:    { type: 'string' },
          content: { type: 'string' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'append_file',
      description: 'Añade contenido al final de un archivo sin sobreescribirlo. Útil para mantener registros y la memoria de experiencia.',
      parameters: {
        type: 'object',
        properties: {
          path:    { type: 'string' },
          content: { type: 'string' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'Lista archivos y carpetas en un directorio.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Directorio a listar (default: workspace)' } },
        required: [],
      },
    },
  },

  // ── Web ───────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Busca información en internet (DuckDuckGo). Úsala para preguntas sobre el mundo real.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_fetch',
      description: 'Descarga y lee el contenido de una URL específica.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url'],
      },
    },
  },

  // ── Shizuku / Privilegiado ─────────────────────────────
  {
    type: 'function',
    function: {
      name: 'shizuku_status',
      description: 'Muestra el estado de Shizuku: si está instalado, el servidor activo y los privilegios disponibles.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_install_apk',
      description: 'Instala un APK en el teléfono sin intervención del usuario. Requiere Shizuku activo.',
      parameters: {
        type: 'object',
        properties: {
          path:    { type: 'string', description: 'Ruta local del archivo APK (ej: /sdcard/app.apk)' },
          replace: { type: 'boolean', description: 'Reemplazar si ya está instalado (default true)' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_uninstall_app',
      description: 'Desinstala una aplicación del teléfono sin intervención del usuario.',
      parameters: {
        type: 'object',
        properties: {
          package:  { type: 'string', description: 'Paquete de la app (ej: com.ejemplo.app)' },
          keepData: { type: 'boolean', description: 'Mantener datos tras desinstalar' },
        },
        required: ['package'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_clear_cache',
      description: 'Limpia el caché y los datos de una aplicación.',
      parameters: {
        type: 'object',
        properties: { package: { type: 'string', description: 'Paquete de la app' } },
        required: ['package'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_set_app_enabled',
      description: 'Habilita o deshabilita una aplicación del sistema o del usuario.',
      parameters: {
        type: 'object',
        properties: {
          package: { type: 'string' },
          enabled: { type: 'boolean', description: 'true=habilitar, false=deshabilitar' },
        },
        required: ['package', 'enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_set_permission',
      description: 'Concede o revoca un permiso de Android a una app específica.',
      parameters: {
        type: 'object',
        properties: {
          package:    { type: 'string', description: 'Paquete de la app' },
          permission: { type: 'string', description: 'Permiso Android (ej: android.permission.READ_CONTACTS)' },
          grant:      { type: 'boolean', description: 'true=conceder, false=revocar' },
        },
        required: ['package', 'permission', 'grant'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_set_wifi',
      description: 'Activa o desactiva el WiFi del teléfono.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_set_bluetooth',
      description: 'Activa o desactiva el Bluetooth del teléfono.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_set_mobile_data',
      description: 'Activa o desactiva los datos móviles.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_set_airplane_mode',
      description: 'Activa o desactiva el modo avión del teléfono.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_system_info',
      description: 'Muestra información completa del sistema: modelo, versión Android, resolución, memoria RAM.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_force_stop',
      description: 'Fuerza el cierre de una aplicación.',
      parameters: {
        type: 'object',
        properties: { package: { type: 'string' } },
        required: ['package'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shizuku_adb_shell',
      description: 'Ejecuta cualquier comando ADB shell con privilegios Shizuku. Úsalo para operaciones avanzadas no cubiertas por otras herramientas (ej: dumpsys, getprop, settings put, input...).',
      parameters: {
        type: 'object',
        properties: { command: { type: 'string', description: 'Comando ADB shell a ejecutar' } },
        required: ['command'],
      },
    },
  },
];

// ── Dispatcher ───────────────────────────────────────────────────
async function dispatch(name, args, config) {
  const ws = config?.workspace;

  switch (name) {
    // Shell
    case 'exec':             return execTool.exec(args);

    // Android UI
    case 'android_screenshot':  return android.screenshot(args);
    case 'android_ui_dump':     return android.uiDump(args);
    case 'android_tap':         return android.tap(args);
    case 'android_type':        return android.typeText(args);
    case 'android_swipe':       return android.swipe(args);
    case 'android_key':         return android.keyEvent(args);
    case 'android_screen_size': return android.screenSize();

    // Apps
    case 'android_open_app':    return android.openApp(args);
    case 'android_open_url':    return android.openUrl(args);
    case 'android_call':        return args.direct ? android.callNumber(args) : android.openDialer(args);
    case 'android_list_apps':   return android.listApps(args);
    case 'android_stop_app':    return android.stopApp(args);

    // Contacts & SMS
    case 'android_contacts':    return android.contacts(args);
    case 'android_sms_list':    return android.smsList(args);
    case 'android_send_sms':    return android.sendSms(args);

    // Sensors
    case 'android_location':    return android.getLocation();
    case 'android_battery':     return android.getBatteryStatus();
    case 'android_camera':      return android.cameraPhoto(args);

    // Multimedia
    case 'android_speak':       return android.speak(args);
    case 'android_notify':      return android.sendNotification(args);
    case 'android_vibrate':     return android.vibrate(args);

    // Files
    case 'read_file':   return files.readFile({ ...args, workspace: ws });
    case 'write_file':  return files.writeFile({ ...args, workspace: ws });
    case 'append_file': return files.appendFile({ ...args, workspace: ws });
    case 'list_files':  return files.listFiles({ ...args, workspace: ws });

    // Web
    case 'web_search':  return web.webSearch(args);
    case 'web_fetch':   return web.webFetch(args);

    // Shizuku / Privilegiado
    case 'shizuku_status':          return shizuku.shizukuStatus();
    case 'shizuku_install_apk':     return shizuku.installApk(args);
    case 'shizuku_uninstall_app':   return shizuku.uninstallApp(args);
    case 'shizuku_clear_cache':     return shizuku.clearAppCache(args);
    case 'shizuku_set_app_enabled': return shizuku.setAppEnabled(args);
    case 'shizuku_set_permission':  return shizuku.setPermission(args);
    case 'shizuku_set_wifi':        return shizuku.setWifi(args);
    case 'shizuku_set_bluetooth':   return shizuku.setBluetooth(args);
    case 'shizuku_set_mobile_data': return shizuku.setMobileData(args);
    case 'shizuku_set_airplane_mode': return shizuku.setAirplaneMode(args);
    case 'shizuku_system_info':     return shizuku.getSystemInfo();
    case 'shizuku_force_stop':      return shizuku.forceStop(args);
    case 'shizuku_adb_shell':       return shizuku.adbShell(args);

    default:
      return { success: false, output: `Herramienta desconocida: "${name}"` };
  }
}

function getDefinitions() { return DEFINITIONS; }

module.exports = { dispatch, getDefinitions };
