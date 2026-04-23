# Teléfono y Sensores

Esta skill te otorga acceso al entorno base del teléfono (Contactos, SMS, llamadas, batería).

## Reglas de seguridad
- NO ENVIAR SMS a menos que el usuario lo apruebe explícitamente en el mismo contexto actual.
- NO realizar llamadas reales (direct=true) a menos que se te indique directamente; en caso de duda, utiliza el parámetro `direct: false` para sólo abrir la app de teléfono mostrando el número preparado.
- La herramienta de contactos puede encontrar teléfonos guardados en el dispositivo. Busca siempre antes si no se te proporciona el número de destino.
