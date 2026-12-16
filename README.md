# CESUM-Saber (beta)

Práctica diaria y gamificada para la prueba **Saber 11.º**, con el espíritu de una app de idiomas:
camino de lecciones, XP, racha diaria, vidas, gemas, pistas, misiones, logros, ligas y ranking entre estudiantes.

Las preguntas son las **oficiales del ICFES**, recortadas tal cual de los cuadernillos de práctica
(enunciado, figuras, tablas y opciones), con su clave y la afirmación que evalúa cada una.

## Cómo usarla

**Versión en línea:** https://froylanjimenez.github.io/CESUM-Saber/ (modo local: el progreso se guarda en el navegador de cada estudiante; para el ranking compartido usa el servidor).

| Modo | Cómo | Ranking |
|---|---|---|
| **Servidor (recomendado en el colegio)** | `./iniciar.sh` y los estudiantes abren `http://IP-del-equipo:8080` | Compartido entre todos |
| Servidor solo en este equipo | `python3 server/servidor.py` → http://localhost:8080 | Compartido (en este equipo) |
| Sin servidor | Abrir `app/index.html` en el navegador | Solo perfiles de ese navegador |

Cada estudiante entra con **nombre, curso y un PIN de 4 dígitos** (el PIN se guarda cifrado).
Los datos del servidor quedan en `server/datos/usuarios.json` (haz copia de ese archivo para respaldar).

Solo se necesita Python 3 (sin librerías extra).

## Mecánicas

- **Camino por área**: unidades de 4 lecciones (~5 preguntas). Las preguntas que comparten un texto o contexto van juntas.
- **XP**: 10 por acierto (5 si usaste pista), +10 por terminar la lección y +10 si fue perfecta.
- **Racha 🔥**: sube cada día que cumples la meta diaria (20/30/50/80 XP, se elige en Perfil). El *protector de racha* 🧊 salva un día perdido.
- **Vidas ❤️**: 5; se pierde una por error en las lecciones y se recupera una cada 30 min o al terminar un repaso. Si fallas, la pregunta vuelve al final de la lección.
- **Gemas 💎**: por lecciones, misiones y logros. Sirven para descartar opciones incorrectas, recargar vidas y comprar protectores.
- **Pistas 💡**: una pista de estrategia gratis + qué evalúa la pregunta (afirmación oficial del ICFES), y descarte de opciones con gemas.
- **Repaso**: todas las preguntas falladas, hasta acertarlas.
- **Simulacro**: 15 preguntas de un área o 20 mixtas, a 2,2 min por pregunta, sin pistas; muestra aciertos por área y la revisión.
- **Ranking**: semanal (se reinicia los lunes), XP total y racha; filtro por curso; ligas Bronce → Diamante.
- **Perfil**: actividad de 14 días, precisión por área, afirmaciones a reforzar y logros.

## Banco de preguntas

| Área | Preguntas | Cuadernillo |
|---|---|---|
| Lectura Crítica | 49 | icfes.gov.co, sept. 2026 |
| Matemáticas | 50 | icfes.gov.co, marzo 2026 |
| Ciencias Naturales | 50 | icfes.gov.co, feb. 2026 |
| Inglés | 50 (2 exámenes) | icfes.gov.co, 2024 |
| Sociales y Ciudadanas | pendiente | ver abajo |

Fuente: https://www.icfes.gov.co/caja-de-herramientas-saber-11/practica/

**Sociales y Ciudadanas** (y los cuadernillos de "preguntas explicadas") están alojados en
`icfes.acendra.com.co`, que tiene el certificado de seguridad vencido. Para agregarlos:

1. Descarga manualmente `06_PRACTICA_SOCIALES.pdf` desde la página del ICFES.
2. Guárdalo como `fuentes_icfes/sociales.pdf`.
3. Ejecuta `python3 scripts/extraer_preguntas.py` (requiere `poppler-utils` y `Pillow`).

El mismo script regenera todo el banco (`app/data/banco.js` e `app/img/`) si se cambian los PDF.

### Pistas propias

En `app/data/pistas.js` se pueden escribir pistas por pregunta (ya hay ejemplos para Matemáticas)
y consejos generales por área. La clave es `area-numero`, por ejemplo `"matematicas-12"`
o, en Inglés, `"ingles-e2-14"`.

## Estructura

```
CESUM-Saber/
├── app/                 # la aplicación web (HTML, CSS, JS)
│   ├── data/banco.js    # generado: preguntas, claves y contextos
│   ├── data/pistas.js   # pistas editables
│   ├── img/<área>/      # recortes de cada pregunta y contexto
│   └── js/              # app.js (interfaz y juego), store.js (guardado)
├── server/servidor.py   # servidor y API del ranking
├── scripts/extraer_preguntas.py
├── fuentes_icfes/       # PDF originales del ICFES y su texto
└── iniciar.sh
```

## Pendiente para próximas versiones

- Sociales y Ciudadanas.
- Explicación de cada respuesta (los cuadernillos de "preguntas explicadas").
- Panel docente con el avance de cada estudiante.
- Instalación como app (PWA) y modo sin conexión.
