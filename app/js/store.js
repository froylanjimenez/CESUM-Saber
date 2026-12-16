// Almacenamiento de CESUM-Saber.
// Modo servidor: si la app se sirve con server/servidor.py, guarda en /api y el
// ranking es entre todos los estudiantes conectados.
// Modo local: si se abre el archivo directamente, guarda en este navegador y el
// ranking es entre los perfiles creados en este equipo.
(function () {
  const LS_PERFILES = "cesum-saber:perfiles";
  const LS_SESION = "cesum-saber:sesion";

  const hoy = () => fechaLocal(new Date());
  function fechaLocal(d) {
    const z = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }
  function semanaISO(d = new Date()) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dia = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dia);
    const ini = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    const n = Math.ceil(((t - ini) / 86400000 + 1) / 7);
    return `${t.getUTCFullYear()}-W${String(n).padStart(2, "0")}`;
  }

  function estadoNuevo(perfil) {
    return {
      v: 1,
      perfil,
      xp: 0,
      gemas: 30,
      vidas: 5,
      vidasTs: Date.now(),
      metaDiaria: 30,
      dias: {},
      racha: { actual: 0, mejor: 0, ultimoDia: null, protectores: 0 },
      lecciones: {},
      respuestas: {},
      errores: [],
      logros: {},
      xpSemana: {},
      simulacros: [],
      sonido: true,
    };
  }

  // Resumen público que se usa en el ranking
  function resumen(e) {
    const sem = semanaISO();
    const racha = rachaVigente(e);
    return {
      nombre: e.perfil.nombre,
      curso: e.perfil.curso,
      avatar: e.perfil.avatar,
      xp: e.xp,
      xpSemana: e.xpSemana[sem] || 0,
      semana: sem,
      racha,
      ultimoDia: e.racha.ultimoDia,
    };
  }

  function rachaVigente(e) {
    const u = e.racha.ultimoDia;
    if (!u) return 0;
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    return u === hoy() || u === fechaLocal(ayer) ? e.racha.actual : 0;
  }

  async function hash(texto) {
    if (crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    return btoa(unescape(encodeURIComponent(texto)));
  }

  // ---------- Backend local ----------
  const Local = {
    modo: "local",
    _perfiles() {
      try { return JSON.parse(localStorage.getItem(LS_PERFILES)) || {}; } catch { return {}; }
    },
    _guardarPerfiles(p) { localStorage.setItem(LS_PERFILES, JSON.stringify(p)); },
    async entrar(nombre, curso, pin, avatar) {
      const id = (nombre.trim() + "|" + curso.trim()).toLowerCase();
      const ps = this._perfiles();
      const h = await hash(id + ":" + pin);
      if (ps[id]) {
        if (ps[id].pin !== h) throw new Error("El PIN no coincide con ese nombre y curso.");
      } else {
        ps[id] = { pin: h, estado: estadoNuevo({ nombre: nombre.trim(), curso: curso.trim(), avatar }) };
        this._guardarPerfiles(ps);
      }
      localStorage.setItem(LS_SESION, id);
      return ps[id].estado;
    },
    async sesion() {
      const id = localStorage.getItem(LS_SESION);
      const ps = this._perfiles();
      return id && ps[id] ? ps[id].estado : null;
    },
    async guardar(estado) {
      const id = localStorage.getItem(LS_SESION);
      const ps = this._perfiles();
      if (!id || !ps[id]) return;
      ps[id].estado = estado;
      this._guardarPerfiles(ps);
    },
    async salir() { localStorage.removeItem(LS_SESION); },
    async ranking() {
      return Object.values(this._perfiles()).map((p) => resumen(p.estado));
    },
  };

  // ---------- Backend servidor ----------
  const Servidor = {
    modo: "servidor",
    token: localStorage.getItem("cesum-saber:token"),
    async _api(ruta, datos) {
      const r = await fetch("/api/" + ruta, {
        method: datos ? "POST" : "GET",
        headers: { "Content-Type": "application/json", "X-Token": this.token || "" },
        body: datos ? JSON.stringify(datos) : undefined,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Error del servidor");
      return j;
    },
    async entrar(nombre, curso, pin, avatar) {
      const j = await this._api("entrar", {
        nombre: nombre.trim(), curso: curso.trim(), pin, estadoNuevo: estadoNuevo({ nombre: nombre.trim(), curso: curso.trim(), avatar }),
      });
      this.token = j.token;
      localStorage.setItem("cesum-saber:token", j.token);
      return j.estado;
    },
    async sesion() {
      if (!this.token) return null;
      try { return (await this._api("estado")).estado; } catch { return null; }
    },
    async guardar(estado) {
      await this._api("guardar", { estado, resumen: resumen(estado) });
    },
    async salir() {
      try { await this._api("salir", {}); } catch {}
      this.token = null;
      localStorage.removeItem("cesum-saber:token");
    },
    async ranking() { return (await this._api("ranking")).ranking; },
  };

  async function detectar() {
    if (location.protocol === "file:") return Local;
    try {
      const r = await fetch("/api/ping", { cache: "no-store" });
      if (r.ok && (await r.json()).ok) return Servidor;
    } catch {}
    return Local;
  }

  window.Store = { detectar, estadoNuevo, resumen, rachaVigente, hoy, fechaLocal, semanaISO };
})();
