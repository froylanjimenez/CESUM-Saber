#!/usr/bin/env python3
"""Extrae las preguntas de los cuadernillos oficiales del ICFES (Saber 11.º).

Para cada pregunta recorta la imagen exacta del PDF (enunciado, figuras,
tablas y opciones) y la asocia con su contexto ("RESPONDE LAS PREGUNTAS...")
y con la clave de la tabla de respuestas correctas del final del cuadernillo.

Uso:
    python3 scripts/extraer_preguntas.py

Requiere: poppler-utils (pdftotext, pdftoppm) y Pillow.
Salida:   app/data/banco.js  y  app/img/<area>/*.webp
"""
import html
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageChops

RAIZ = Path(__file__).resolve().parent.parent
FUENTES = RAIZ / "fuentes_icfes"
APP = RAIZ / "app"
DPI = 144
ESCALA = DPI / 72.0

AREAS = [
    # id, nombre, pdf, url oficial
    ("lectura", "Lectura Crítica", "lectura.pdf",
     "https://www.icfes.gov.co/wp-content/uploads/2026/10/09-Sept-cuadernillo-preguntas-lectura-critica-saber-11-2026.pdf"),
    ("matematicas", "Matemáticas", "matematicas.pdf",
     "https://www.icfes.gov.co/wp-content/uploads/2026/04/09-Marzo_Cuadernillo-de-Preguntas-Matematicas-Saber-11-2026.pdf"),
    ("ciencias", "Ciencias Naturales", "ciencias.pdf",
     "https://www.icfes.gov.co/wp-content/uploads/2026/03/24-feb-cuadernillo-preguntas-ciencias-naturales-saber-11-2026.pdf"),
    ("ingles", "Inglés", "ingles.pdf",
     "https://www.icfes.gov.co/wp-content/uploads/2025/12/16-octubre-cuadernillo-ingles-saber-11-2024.pdf"),
    ("sociales", "Sociales y Ciudadanas", "sociales.pdf",
     "http://icfes.acendra.com.co/wp-content/uploads/2024/12/06_PRACTICA_SOCIALES.pdf"),
]

WORD_RE = re.compile(
    r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>')
PAGE_RE = re.compile(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>', re.S)


def leer_paginas(pdf):
    """Devuelve una lista de páginas; cada página es una lista de líneas
    [(y0, y1, texto, palabras)] ordenadas de arriba hacia abajo."""
    out = subprocess.run(["pdftotext", "-bbox", str(pdf), "-"],
                         capture_output=True, text=True, check=True).stdout
    paginas = []
    for w, h, cuerpo in PAGE_RE.findall(out):
        palabras = [(float(a), float(b), float(c), float(d), html.unescape(t))
                    for a, b, c, d, t in WORD_RE.findall(cuerpo)]
        palabras.sort(key=lambda p: (round(p[1]), p[0]))
        lineas = []
        for p in palabras:
            if lineas and abs(lineas[-1][0] - p[1]) < 3:
                lineas[-1][3].append(p)
                lineas[-1][1] = max(lineas[-1][1], p[3])
            else:
                lineas.append([p[1], p[3], "", [p]])
        for l in lineas:
            l[3].sort(key=lambda p: p[0])
            l[2] = " ".join(p[4] for p in l[3])
        paginas.append({"w": float(w), "h": float(h), "lineas": lineas})
    return paginas


def limites_contenido(pag):
    """Zona útil de la página: debajo del encabezado y encima del número de página."""
    top, bottom = 0.0, pag["h"]
    for y0, y1, txt, _ in pag["lineas"]:
        if y0 < 95 and ("Cuadernillo" in txt or txt.startswith("Prueba")):
            top = max(top, y1 + 2)
        if y0 > pag["h"] - 70 and re.fullmatch(r"\d{1,3}", txt.strip()):
            bottom = min(bottom, y0 - 3)
    return top, bottom


def es_responde(txt):
    return bool(re.match(r"RESPOND[EA] (LAS PREGUNTAS|LA PREGUNTA)", txt.strip()))


def rango_responde(txt):
    nums = [int(n) for n in re.findall(r"\d+", txt)]
    if not nums:
        return None
    if len(nums) == 1:
        return [nums[0]]
    if " Y " in txt:
        return [nums[0], nums[1]]
    return list(range(nums[0], nums[1] + 1))


def marcadores(paginas, area):
    """Lista ordenada de marcadores (pagina, y, tipo, datos)."""
    ms = []
    examen = 1
    fin = False
    for i, pag in enumerate(paginas):
        lineas = pag["lineas"]
        for j, (y0, y1, txt, _) in enumerate(lineas):
            t = txt.strip()
            if fin:
                break
            if t.startswith("Tabla de respuestas"):
                ms.append((i, y0, "fin", None))
                fin = True
                break
            m = re.fullmatch(r"Pregunta (\d+)", t)
            if m:
                ms.append((i, y0, "pregunta", int(m.group(1))))
                continue
            if es_responde(t):
                texto = t
                # el rango puede continuar en la línea siguiente
                if not re.search(r"\d+\s*(A|Y)\s*\d+|LA PREGUNTA \d+", t) and j + 1 < len(lineas):
                    texto = t + " " + lineas[j + 1][2]
                ms.append((i, y0, "contexto", {"rango": rango_responde(texto), "examen": examen}))
                continue
            if area == "ingles":
                if re.fullmatch(r"EXAMEN (\d)", t):
                    examen = int(t.split()[1])
                    ms.append((i, y0, "corte", None))
                elif re.match(r"·\s*Parte \d+\s*·", t):
                    ms.append((i, y0, "corte", None))
    return ms


def recortar(paginas, imgs, ms, k):
    """Recorta la región desde el marcador k hasta el siguiente marcador.
    Devuelve (lista de imágenes PIL, texto)."""
    pi, y, _, _ = ms[k]
    pf, yf, _, _ = ms[k + 1] if k + 1 < len(ms) else (len(paginas) - 1, None, None, None)
    piezas, textos = [], []
    for p in range(pi, pf + 1):
        top, bottom = limites_contenido(paginas[p])
        y0 = (y - 4) if p == pi else top
        y1 = (yf - 4) if (p == pf and yf is not None) else bottom
        if y1 - y0 < 8:
            continue
        im = imgs[p]
        caja = (0, int(y0 * ESCALA), im.width, int(y1 * ESCALA))
        pieza = recortar_blanco(im.crop(caja))
        if pieza is not None:
            piezas.append(pieza)
        textos += [l[2] for l in paginas[p]["lineas"] if y0 <= l[0] < y1]
    return piezas, "\n".join(textos)


def recortar_blanco(im):
    gris = im.convert("L")
    fondo = Image.new("L", gris.size, 255)
    diff = ImageChops.difference(gris, fondo).point(lambda v: 255 if v > 18 else 0)
    bb = diff.getbbox()
    if not bb:
        return None
    m = 14
    bb = (max(bb[0] - m, 0), max(bb[1] - m, 0), min(bb[2] + m, im.width), min(bb[3] + m, im.height))
    return im.crop(bb)


def unir(piezas):
    if len(piezas) == 1:
        return piezas[0]
    w = max(p.width for p in piezas)
    h = sum(p.height for p in piezas)
    lienzo = Image.new("RGB", (w, h), "white")
    y = 0
    for p in piezas:
        lienzo.paste(p, (0, y))
        y += p.height
    return lienzo


def leer_claves(paginas, area):
    """Lee la tabla de respuestas correctas: {(examen, num): {resp, afirmacion|nivel}}."""
    claves = {}
    examen = 1
    en_tabla = False
    afirm_buffer = []
    for pag in paginas:
        for y0, y1, txt, palabras in pag["lineas"]:
            t = txt.strip()
            if t.startswith("Tabla de respuestas"):
                en_tabla = True
                m = re.search(r"Examen (\d)", t)
                if m:
                    examen = int(m.group(1))
                afirm_buffer = []
                continue
            if not en_tabla:
                continue
            if area == "ingles":
                m = re.fullmatch(r"(\d+)\s+([A-H])\s+(Pre A1|A1|A2|B1|B2)", t)
                if m:
                    claves[(examen, int(m.group(1)))] = {"r": m.group(2), "nivel": m.group(3)}
                continue
            m = re.fullmatch(r"(\d+)\s+([A-D])", t)
            if m:  # tabla simple de dos columnas (Matemáticas)
                claves[(1, int(m.group(1)))] = {"r": m.group(2)}
                continue
            # fila: número a la izquierda, letra a la derecha, afirmación en medio
            izq = [p for p in palabras if p[0] < 110]
            der = [p for p in palabras if p[0] > 380 and re.fullmatch(r"[A-D]", p[4])]
            medio = " ".join(p[4] for p in palabras if 110 <= p[0] <= 380)
            if izq and re.fullmatch(r"\d+", izq[0][4]) and der:
                n = int(izq[0][4])
                if medio:
                    afirm_buffer.append(medio)
                claves[(1, n)] = {"r": der[0][4], "_pend": True, "_buf": list(afirm_buffer)}
                afirm_buffer = []
                ultimo = (1, n)
                continue
            if re.fullmatch(r"\d{1,3}", t) or t.startswith(("Cuadernillo", "Prueba", "Posición", "correcta", "Respuesta", "Calle", "Bogotá", "Líneas", "Tel")):
                continue
            if medio and not izq:
                afirm_buffer.append(medio)
    # La afirmación se reparte en líneas encima/debajo del número; se reconstruye
    # agrupando las líneas entre filas: la mitad superior va con la fila.
    return claves


def afirmaciones_por_bloques(paginas):
    """Reconstruye las afirmaciones usando los bloques de texto de la columna central,
    asignando cada línea a la fila numerada cuya y está más cerca."""
    filas, textos = [], []
    en_tabla = False
    for pi, pag in enumerate(paginas):
        for y0, y1, txt, palabras in pag["lineas"]:
            if txt.strip().startswith("Tabla de respuestas"):
                en_tabla = True
            if not en_tabla:
                continue
            izq = [p for p in palabras if p[0] < 110 and re.fullmatch(r"\d+", p[4])]
            if izq and any(p[0] > 380 and re.fullmatch(r"[A-D]", p[4]) for p in palabras):
                filas.append((pi, (y0 + y1) / 2, int(izq[0][4])))
            medio = " ".join(p[4] for p in palabras if 110 <= p[0] <= 380)
            if medio and not medio.startswith(("Afirmación", "Tabla")) and "respuestas correctas" not in medio and y0 > 95:
                textos.append((pi, (y0 + y1) / 2, medio))
    res = {}
    for pi, yc, txt in textos:
        cand = [f for f in filas if f[0] == pi]
        if not cand:
            continue
        f = min(cand, key=lambda f: abs(f[1] - yc))
        res.setdefault(f[2], []).append((yc, txt))
    return {n: " ".join(t for _, t in sorted(v)) for n, v in res.items()}


def letras_bloque(texto):
    if re.search(r"\(A\s*-\s*G\)|A\s*-\s*G\b", texto):
        return list("ABCDEFG")
    if re.search(r"marque A, B, C o D|\bD\.\s", texto):
        return list("ABCD")
    return list("ABC")


def procesar(area, nombre, pdf_nombre, url, tmp):
    pdf = FUENTES / pdf_nombre
    if not pdf.exists():
        print(f"  ! {pdf_nombre} no existe; se omite {nombre}")
        return None
    paginas = leer_paginas(pdf)
    pref = Path(tmp) / area
    subprocess.run(["pdftoppm", "-r", str(DPI), "-png", str(pdf), str(pref)], check=True)
    archivos = sorted(Path(tmp).glob(f"{area}-*.png"), key=lambda p: int(p.stem.split("-")[-1]))
    imgs = [Image.open(a).convert("RGB") for a in archivos]

    ms = marcadores(paginas, area)
    claves = leer_claves(paginas, area)
    afirm = afirmaciones_por_bloques(paginas) if area != "ingles" else {}
    carpeta = APP / "img" / area
    if carpeta.exists():
        shutil.rmtree(carpeta)
    carpeta.mkdir(parents=True)

    def guardar(im, nombre_img):
        ruta = carpeta / f"{nombre_img}.webp"
        im.save(ruta, "WEBP", quality=82, method=6)
        return f"img/{area}/{nombre_img}.webp"

    preguntas, contextos = [], {}
    ctx_activo = None
    for k, (p, y, tipo, dato) in enumerate(ms):
        if tipo == "contexto":
            piezas, texto = recortar(paginas, imgs, ms, k)
            if not piezas or not dato["rango"]:
                continue
            ex = dato["examen"]
            cid = f"{area}-e{ex}-c{dato['rango'][0]}" if area == "ingles" else f"{area}-c{dato['rango'][0]}"
            contextos[cid] = {"img": guardar(unir(piezas), cid.split("-", 1)[1]), "texto": texto,
                              "rango": dato["rango"], "examen": ex}
            ctx_activo = cid
            if area == "ingles":
                letras = letras_bloque(texto)
                for i, n in enumerate(dato["rango"]):
                    c = claves.get((ex, n))
                    if not c:
                        print(f"  ! sin clave {area} examen {ex} pregunta {n}")
                        continue
                    preguntas.append({
                        "id": f"{area}-e{ex}-{n}", "area": area, "num": n, "examen": ex,
                        "ctx": cid, "img": None, "opciones": letras, "r": c["r"],
                        "nivel": c["nivel"], "item": i + 1, "items": len(dato["rango"]),
                    })
        elif tipo == "pregunta":
            piezas, texto = recortar(paginas, imgs, ms, k)
            c = claves.get((1, dato))
            if not c:
                print(f"  ! sin clave {area} pregunta {dato}")
                continue
            ctx = None
            if ctx_activo and dato in contextos[ctx_activo]["rango"]:
                ctx = ctx_activo
            preguntas.append({
                "id": f"{area}-{dato}", "area": area, "num": dato, "ctx": ctx,
                "img": guardar(unir(piezas), f"p{dato:02d}"), "texto": texto,
                "opciones": list("ABCD"), "r": c["r"], "afirmacion": afirm.get(dato, ""),
            })
    print(f"  {nombre}: {len(preguntas)} preguntas, {len(contextos)} contextos, {len(claves)} claves")
    return {"id": area, "nombre": nombre, "fuente": url, "preguntas": preguntas, "contextos": contextos}


def main():
    banco = {"generado": "", "areas": []}
    with tempfile.TemporaryDirectory() as tmp:
        for area, nombre, pdf, url in AREAS:
            print(f"> {nombre}")
            r = procesar(area, nombre, pdf, url, tmp)
            if r:
                banco["areas"].append(r)
    from datetime import date
    banco["generado"] = date.today().isoformat()
    (APP / "data").mkdir(parents=True, exist_ok=True)
    js = "// Generado por scripts/extraer_preguntas.py — no editar a mano.\nwindow.BANCO = " + \
         json.dumps(banco, ensure_ascii=False, indent=1) + ";\n"
    (APP / "data" / "banco.js").write_text(js, encoding="utf-8")
    total = sum(len(a["preguntas"]) for a in banco["areas"])
    print(f"Total: {total} preguntas → app/data/banco.js")


if __name__ == "__main__":
    sys.exit(main())
