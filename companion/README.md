# CellClaw Companion App

Esta es la aplicación Android nativa para CellClaw que provee un **Accessibility Service** con un servidor HTTP embebido. Permite a CellClaw leer la pantalla, tocar y hacer swipes sin necesidad de root ni conexión ADB.

## Instalación desde PC (Recomendado)

Si tienes Android Studio o Java instalado en tu computadora:

1.Abre Android Studio y selecciona `File -> Open` y elige la carpeta `companion`.
2. Conecta tu teléfono mediante USB.
3. Presiona el botón de **Play** (Run) en Android Studio para instalarla directamente en tu teléfono.

O desde línea de comandos (en Windows):
```cmd
cd companion
gradlew installDebug
```

## Configuración en el Teléfono

Una vez instalada, notarás que **no tiene un ícono típico** en tu lanzador de apps (para mantenerla invisible/ligera).
Para activarla:
1. Ve a **Ajustes** -> **Accesibilidad**
2. Busca en "Servicios descargados" o "Aplicaciones instaladas" y selecciona **CellClaw Companion**.
3. Enciende el interruptor y dale a **Permitir**.

¡Listo! El agente de Termux en Node.js la detectará automáticamente (ping `http://127.0.0.1:8080`) y comenzará a usarla para leer la pantalla en milisegundos.
