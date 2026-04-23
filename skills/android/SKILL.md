![Control Total](https://img.shields.io/badge/Estado-Shizuku_Requerido-red.svg)

# Control de UI Android

Esta skill enseña cómo navegar por la pantalla del dispositivo Android utilizando herramientas como dump UI, tap y text input.

## Procedimiento estándar
1. Primero, siempre ejecuta `android_ui_dump` para obtener la lista de los nodos interactivos.
2. Analiza el resulado (las coordenadas pre-computadas del centro).
3. Usa `android_tap(x, y)` usando exactamente las coordenadas proporcionadas en el dump, o usa `android_type` si es un campo de texto y necesitas rellenarlo.
4. Si la vista cambió significativamente o necesitas encontrar otro botón, haz otro `android_ui_dump`.

## Limitaciones
- Si una app tiene protecciones SECURE (ej: bancos), el volcado de UI o la captura de pantalla de Shizuku arrojarán errores.
- Cuando abras una app pesada o que requiere conectividad (ej: YouTube, Maps), puedes pausar un poco (`exec` con `sleep 1`) antes de hacer el dumper UI.
