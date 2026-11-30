# Sudoku Lab

PWA de Sudoku en español, instalable y preparada para funcionar sin conexión. No necesita servidor propio, cuenta ni dependencias externas.

## Publicarla con GitHub Pages

El proyecto ya usa rutas relativas (`./`), por lo que funciona en GitHub Pages aunque se publique dentro de la ruta de un repositorio.

1. Creá un repositorio nuevo en GitHub.
2. Descomprimí el ZIP y subí **el contenido de esta carpeta directamente a la raíz del repositorio**. El archivo `index.html` debe quedar en la raíz, no dentro de una subcarpeta `sudoku-lab/`.
3. En el repositorio, entrá en **Settings → Pages**.
4. En **Build and deployment**, elegí **Deploy from a branch**, seleccioná la rama principal (`main`) y la carpeta `/(root)`. Guardá los cambios.
5. Cuando GitHub Pages publique el sitio, abrí la dirección que aparece en esa misma sección. En general tiene el formato `https://USUARIO.github.io/REPOSITORIO/`.
6. Abrí esa dirección en Chrome desde el celular o la computadora. Desde el menú del navegador podés instalar Sudoku Lab o agregarla a la pantalla de inicio, según el dispositivo.

GitHub Pages sirve el sitio mediante HTTPS, requisito para que funcione el service worker. La primera visita necesita conexión para descargar los archivos; después de que se complete el almacenamiento en caché, la aplicación puede abrirse sin conexión.

## Funciones

- Generación local de sudokus de dificultad fácil, intermedia, difícil y experta.
- Verificación de solución única antes de mostrar cada tablero.
- Selección de casillas y resaltado de fila, columna, bloque y números iguales.
- Ingreso por teclado físico o teclado numérico en pantalla.
- Modo de anotaciones manuales y visualización de candidatos posibles.
- Pistas, comprobación de errores y visualización de la solución.
- Deshacer y rehacer movimientos.
- Cronómetro, progreso y estadísticas.
- Guardado automático en el almacenamiento local del navegador.
- Instalación como aplicación y caché offline mediante service worker.

## Ejecutar localmente (opcional)

No necesitás este paso para usar GitHub Pages. Si alguna vez querés probar el proyecto en tu computadora antes de publicarlo, las PWA y los service workers requieren un contexto seguro: HTTPS o `localhost`. No alcanza con abrir `index.html` mediante `file://`.

Con Python 3 instalado, abrí una terminal dentro de esta carpeta y ejecutá:

```bash
python -m http.server 8080
```

Después visitá `http://localhost:8080` en el navegador.

## Archivos principales

- `index.html`: estructura de la aplicación.
- `styles.css`: diseño responsive.
- `app.js`: interfaz, controles, persistencia y estado de la partida.
- `engine.js`: generación, candidatos, detección de conflictos y conteo de soluciones.
- `manifest.json`: metadatos de instalación.
- `sw.js`: caché de recursos y funcionamiento offline.
- `icons/`: íconos PNG de instalación; `favicon.svg` es el favicon vectorial.
- `tests/engine.test.mjs`: pruebas automatizadas del motor.

## Notas sobre el generador

El generador crea una solución válida mediante búsqueda aleatorizada, sin limitarse a las permutaciones de un único patrón. Luego retira pistas una por una y utiliza un solucionador con búsqueda MRV para contar soluciones hasta un máximo de dos. Un tablero solo se acepta cuando el conteo devuelve exactamente una solución. La cantidad final de pistas puede variar ligeramente respecto del objetivo de dificultad cuando no se puede retirar otra pista sin perder unicidad. Los niveles son una aproximación basada en cantidad de pistas; no equivalen a una clasificación certificada por técnicas de resolución humanas.

Las partidas y estadísticas se guardan en el almacenamiento local del navegador. No se envían datos a ningún servidor.

## Cambios 1.1.0

- Los errores se cuentan en cada ingreso incorrecto distinto; comprobar, deshacer y rehacer no modifican el contador histórico. Las notas no son intentos.
- Revelar la solución finaliza sin victoria; completar con pistas se distingue de completar sin ellas. El progreso cuenta únicamente casillas correctas.
- El guardado conserva historial (hasta 120 movimientos), selección, pausa y modos. Una partida finalizada de v1 no permite recuperar si fue revelada o jugada; se identifica como finalizada (v1). Los errores no registrados por v1 no se pueden recuperar.
- Caché aislada por ruta del repositorio y actualización del service worker.
- Los candidatos son posibilidades locales de fila, columna y bloque, no una certificación de que el valor pertenece a la solución.

## Cambios 1.2.0 — Pistas razonadas

- Dar una pista no coloca números automáticamente. Presenta la técnica, la explicación y las coordenadas (F = fila, C = columna). Azul: casillas que apoyan la deducción. Amarillo: casillas afectadas. Candidatos tachados: descartes.
- Si hacen falta eliminaciones previas, se pueden recorrer las deducciones con Anterior/Siguiente. Las anotaciones visibles durante la pista son candidatos calculados, no se sobrescriben las anotaciones del usuario.
- La colocación es opcional: ingresá el número manualmente o usá el botón Colocar. La sesión se cierra cuando cambia el tablero. Cada consulta cuenta como una pista, no como un error.
- Técnicas implementadas: únicos candidatos, únicos lugares, pointing/claiming, subconjuntos desnudos y ocultos (2–4), X-Wing, XY-Wing y Swordfish. El motor deductivo no consulta la solución. La interfaz sí usa la solución para advertir sobre entradas incorrectas y como comprobación defensiva antes de colocar.
- Si las técnicas implementadas no bastan, se informa explícitamente. No se inventa una deducción ni se usa búsqueda como si fuera razonamiento humano.
- Se conserva el formato de guardado de 1.1.0; la sesión de explicación es temporal. Se actualiza la caché PWA, incluyendo hints.js para uso offline.
- Pruebas: npm test (Node.js, solo para desarrollo, no necesario para publicar en GitHub Pages). Incluye 120 tableros aleatorios, casos reproducibles de técnicas avanzadas, interacción DOM simulada y caché simulada. No sustituye una prueba visual en dispositivos reales.
