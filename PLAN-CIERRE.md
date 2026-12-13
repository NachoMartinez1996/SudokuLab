# Hoja de ruta PWA — SudokuLab

## Revisión PWA del 13/12/2026 · 1.2.13

- [x] Se corrigió el ancho del pie en móvil y se completaron los archivos de prueba de pistas, estado y caché que faltaban en npm test. Se mantiene el guardado de partida.
- [x] Pruebas locales con datos ficticios. Motor con solución única en los cuatro niveles, pistas en 81 posiciones, pausa, recuperación de partidas, respaldo, datos inválidos y activación voluntaria.
- [x] Guía común v1.1, versión visible, caché y novedades comprobadas. En Chromium se probaron los tres temas, la copia de enlace e invitación, los enlaces de contacto sin envío, teclado y foco del diálogo, reapertura sin red y actualización fallida y pospuesta.
- [ ] Instalar en Android e iOS y validar orientación, zoom, lector de pantalla, compartir y apertura de canales externos. Confirmar la continuidad de una partida al actualizar la aplicación instalada.

Los resultados corresponden a la rama de trabajo. La revisión no modifica las reglas ni los datos de producción.

## Antecedentes del 13/12/2026
- [x] Guía común, comprobación estática y versión visible corregida.
- Evidencia de código y alcance: Partida persistida y validada, historial de deshacer, pausa y avisos existentes; respaldo portable de partida incorporado en 1.2.11; validar en navegador.
