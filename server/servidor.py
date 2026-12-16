#!/usr/bin/env python3
"""Servidor de CESUM-Saber (versión beta).

Sirve la app y guarda el progreso de los estudiantes en un archivo JSON, para
que el ranking sea compartido entre todos los que se conecten (por ejemplo,
en la red del colegio). Solo usa la biblioteca estándar de Python.

Uso:
    python3 server/servidor.py              # http://localhost:8080
    python3 server/servidor.py --puerto 9000 --host 0.0.0.0

Los datos quedan en server/datos/usuarios.json.
"""
import argparse
import hashlib
import json
import os
import secrets
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
APP = RAIZ.parent / "app"
DATOS = RAIZ / "datos" / "usuarios.json"
LOCK = threading.Lock()
MAX_CUERPO = 2 * 1024 * 1024


def cargar():
    if DATOS.exists():
        return json.loads(DATOS.read_text(encoding="utf-8"))
    return {"usuarios": {}, "tokens": {}}


def guardar(db):
    DATOS.parent.mkdir(parents=True, exist_ok=True)
    tmp = DATOS.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, DATOS)


def hash_pin(pin, sal):
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(sal), 120_000).hex()


def clave_usuario(nombre, curso):
    return f"{nombre.strip().lower()}|{curso.strip().lower()}"


class Manejador(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(APP), **kw)

    def log_message(self, fmt, *args):
        if "/api/" in (self.path or ""):
            return
        super().log_message(fmt, *args)

    # ---- utilidades ----
    def _json(self, codigo, datos):
        cuerpo = json.dumps(datos, ensure_ascii=False).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(cuerpo)

    def _cuerpo(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_CUERPO:
            raise ValueError("Petición demasiado grande")
        return json.loads(self.rfile.read(n) or b"{}")

    def _usuario(self, db):
        tok = self.headers.get("X-Token", "")
        clave = db["tokens"].get(tok)
        return clave if clave in db["usuarios"] else None

    # ---- rutas ----
    def do_GET(self):
        if self.path.startswith("/api/"):
            return self._api_get(self.path[5:].split("?")[0])
        return super().do_GET()

    def do_POST(self):
        if not self.path.startswith("/api/"):
            return self._json(404, {"error": "No encontrado"})
        try:
            datos = self._cuerpo()
        except (ValueError, json.JSONDecodeError) as e:
            return self._json(400, {"error": str(e)})
        ruta = self.path[5:].split("?")[0]
        with LOCK:
            db = cargar()
            if ruta == "entrar":
                return self._entrar(db, datos)
            clave = self._usuario(db)
            if not clave:
                return self._json(401, {"error": "Sesión no válida"})
            if ruta == "guardar":
                u = db["usuarios"][clave]
                u["estado"] = datos.get("estado", u["estado"])
                u["resumen"] = datos.get("resumen", u.get("resumen", {}))
                guardar(db)
                return self._json(200, {"ok": True})
            if ruta == "salir":
                db["tokens"].pop(self.headers.get("X-Token", ""), None)
                guardar(db)
                return self._json(200, {"ok": True})
        return self._json(404, {"error": "Ruta desconocida"})

    def _api_get(self, ruta):
        if ruta == "ping":
            return self._json(200, {"ok": True, "app": "CESUM-Saber"})
        with LOCK:
            db = cargar()
        if ruta == "estado":
            clave = self._usuario(db)
            if not clave:
                return self._json(401, {"error": "Sesión no válida"})
            return self._json(200, {"estado": db["usuarios"][clave]["estado"]})
        if ruta == "ranking":
            if not self._usuario(db):
                return self._json(401, {"error": "Sesión no válida"})
            lista = [u.get("resumen") for u in db["usuarios"].values() if u.get("resumen")]
            return self._json(200, {"ranking": lista})
        return self._json(404, {"error": "Ruta desconocida"})

    def _entrar(self, db, d):
        nombre, curso, pin = str(d.get("nombre", "")), str(d.get("curso", "")), str(d.get("pin", ""))
        if not nombre.strip() or not curso.strip() or not (pin.isdigit() and len(pin) == 4):
            return self._json(400, {"error": "Escribe tu nombre, tu curso y un PIN de 4 dígitos."})
        clave = clave_usuario(nombre, curso)
        u = db["usuarios"].get(clave)
        if u:
            if not secrets.compare_digest(u["pin"], hash_pin(pin, u["sal"])):
                return self._json(403, {"error": "El PIN no coincide con ese nombre y curso."})
        else:
            sal = secrets.token_hex(16)
            estado = d.get("estadoNuevo") or {}
            u = {"pin": hash_pin(pin, sal), "sal": sal, "estado": estado, "resumen": None}
            db["usuarios"][clave] = u
        tok = secrets.token_urlsafe(24)
        db["tokens"][tok] = clave
        guardar(db)
        return self._json(200, {"token": tok, "estado": u["estado"]})


def main():
    ap = argparse.ArgumentParser(description="Servidor de CESUM-Saber")
    ap.add_argument("--host", default="127.0.0.1", help="Usa 0.0.0.0 para abrirlo a la red local")
    ap.add_argument("--puerto", type=int, default=8080)
    a = ap.parse_args()
    srv = ThreadingHTTPServer((a.host, a.puerto), Manejador)
    print(f"CESUM-Saber en http://{'localhost' if a.host in ('127.0.0.1', '0.0.0.0') else a.host}:{a.puerto}")
    if a.host == "0.0.0.0":
        print("Abierto a la red local: los estudiantes entran con la IP de este equipo.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.")


if __name__ == "__main__":
    main()
