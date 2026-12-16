// CESUM-Saber: práctica gamificada para la prueba Saber 11.º
(function () {
  "use strict";

  // ---------- Configuración ----------
  const VIDAS_MAX = 5;
  const REGEN_MS = 30 * 60 * 1000; // una vida cada 30 min
  const XP_ACIERTO = 10;
  const XP_CON_PISTA = 5;
  const XP_LECCION = 10;
  const XP_PERFECTA = 10;
  const GEMAS_LECCION = 5;
  const COSTO_DESCARTE = 5;
  const COSTO_RECARGA = 30;
  const COSTO_PROTECTOR = 50;
  const TAM_LECCION = 5;

  const AREAS_META = {
    lectura: { icono: "📖", color: "#8B5CF6", oscuro: "#6D3FE0" },
    matematicas: { icono: "📐", color: "#F06A2C", oscuro: "#C94F16" },
    ciencias: { icono: "🧪", color: "#20A35A", oscuro: "#178246" },
    ingles: { icono: "🌎", color: "#2E86DE", oscuro: "#1F68B3" },
    sociales: { icono: "🏛️", color: "#D19A12", oscuro: "#A97B0A" },
  };

  const LIGAS = [
    { nombre: "Bronce", min: 0, icono: "🥉" },
    { nombre: "Plata", min: 200, icono: "🥈" },
    { nombre: "Oro", min: 600, icono: "🥇" },
    { nombre: "Esmeralda", min: 1500, icono: "💚" },
    { nombre: "Diamante", min: 3000, icono: "💎" },
  ];

  const AVATARES = ["🦜", "🐆", "🐸", "🦋", "🐢", "🦉", "🐬", "🦊", "🐼", "🦁", "🐙", "🌻"];

  const ELOGIOS = ["¡Excelente!", "¡Muy bien!", "¡Así se hace!", "¡Correcto!", "¡Genial!", "¡Vas volando!"];
  const ANIMOS = ["Casi…", "¡No te rindas!", "Revisa con calma", "De los errores se aprende"];

  // ---------- Estado global ----------
  let store, E; // backend y estado del usuario
  const B = window.BANCO;
  const P = window.PISTAS || {};
  const PA = window.PISTAS_AREA || {};
  const Q = {}; // id → pregunta
  const CTX = {}; // id → contexto
  const AREA = {}; // id → área
  B.areas.forEach((a) => {
    AREA[a.id] = a;
    a.preguntas.forEach((q) => (Q[q.id] = q));
    Object.entries(a.contextos).forEach(([k, c]) => (CTX[k] = c));
  });
  const CURSO = {}; // área → {unidades:[{lecciones:[...]}], lecciones:[...]}
  B.areas.forEach((a) => (CURSO[a.id] = construirCurso(a)));

  const $app = document.getElementById("app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const meta = (area) => AREAS_META[area] || { icono: "📘", color: "#0E9AA7", oscuro: "#0A7A85" };

  // ---------- Curso: lecciones y unidades ----------
  function construirCurso(area) {
    const grupos = [];
    area.preguntas.forEach((q) => {
      const g = grupos[grupos.length - 1];
      if (g && q.ctx && g.ctx === q.ctx) g.ids.push(q.id);
      else grupos.push({ ctx: q.ctx, ids: [q.id] });
    });
    // los bloques muy largos se parten en trozos de 4
    const piezas = [];
    grupos.forEach((g) => {
      for (let i = 0; i < g.ids.length; i += g.ids.length > 6 ? 4 : g.ids.length) piezas.push(g.ids.slice(i, i + (g.ids.length > 6 ? 4 : g.ids.length)));
    });
    const lecciones = [];
    let actual = [];
    piezas.forEach((p) => {
      if (actual.length && actual.length + p.length > TAM_LECCION + 1) {
        lecciones.push(actual);
        actual = [];
      }
      actual = actual.concat(p);
      if (actual.length >= TAM_LECCION) {
        lecciones.push(actual);
        actual = [];
      }
    });
    if (actual.length) {
      if (actual.length < 3 && lecciones.length) lecciones[lecciones.length - 1] = lecciones[lecciones.length - 1].concat(actual);
      else lecciones.push(actual);
    }
    const lista = lecciones.map((ids, i) => ({ id: `${area.id}-L${i + 1}`, n: i + 1, area: area.id, ids }));
    const unidades = [];
    for (let i = 0; i < lista.length; i += 4) unidades.push({ n: unidades.length + 1, lecciones: lista.slice(i, i + 4) });
    return { lecciones: lista, unidades };
  }

  function leccionDesbloqueada(area, idx) {
    if (idx === 0) return true;
    const prev = CURSO[area].lecciones[idx - 1];
    return !!E.lecciones[prev.id];
  }

  // ---------- Utilidades de estado ----------
  let tGuardar;
  function guardar() {
    clearTimeout(tGuardar);
    tGuardar = setTimeout(guardarYa, store.modo === "firebase" ? 1500 : 400);
  }

  function guardarYa() {
    clearTimeout(tGuardar);
    if (!E) return;
    store.guardar(E).catch((e) => toast("No se pudo guardar: " + esc(e.message), "error"));
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") guardarYa(); });

  function dia() {
    const h = Store.hoy();
    if (!E.dias[h]) E.dias[h] = { xp: 0, preguntas: 0, correctas: 0, serie: 0, mejorSerie: 0, misiones: {} };
    return E.dias[h];
  }

  function regenerarVidas() {
    if (E.vidas >= VIDAS_MAX) {
      E.vidasTs = Date.now();
      return;
    }
    const n = Math.floor((Date.now() - E.vidasTs) / REGEN_MS);
    if (n > 0) {
      E.vidas = Math.min(VIDAS_MAX, E.vidas + n);
      E.vidasTs += n * REGEN_MS;
      if (E.vidas >= VIDAS_MAX) E.vidasTs = Date.now();
      guardar();
    }
  }

  function minutosParaVida() {
    return Math.max(1, Math.ceil((REGEN_MS - (Date.now() - E.vidasTs)) / 60000));
  }

  function sumarXP(n) {
    if (n <= 0) return;
    const d = dia();
    E.xp += n;
    d.xp += n;
    const s = Store.semanaISO();
    E.xpSemana[s] = (E.xpSemana[s] || 0) + n;
    actualizarRacha();
    revisarMisiones();
  }

  function actualizarRacha() {
    const h = Store.hoy();
    const d = dia();
    if (d.xp < E.metaDiaria || E.racha.ultimoDia === h) return;
    const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
    const anteayer = new Date(); anteayer.setDate(anteayer.getDate() - 2);
    if (E.racha.ultimoDia === Store.fechaLocal(ayer)) E.racha.actual += 1;
    else if (E.racha.ultimoDia === Store.fechaLocal(anteayer) && E.racha.protectores > 0) {
      E.racha.protectores -= 1;
      E.racha.actual += 1;
      toast("🧊 Tu protector de racha salvó un día perdido", "info");
    } else E.racha.actual = 1;
    E.racha.ultimoDia = h;
    E.racha.mejor = Math.max(E.racha.mejor, E.racha.actual);
    pendientes.push({ tipo: "racha", n: E.racha.actual });
  }

  function misionesDeHoy() {
    const d = dia();
    return [
      { id: "meta", texto: `Gana ${E.metaDiaria} XP`, actual: d.xp, total: E.metaDiaria, premio: 5 },
      { id: "preg", texto: "Responde 15 preguntas", actual: d.preguntas, total: 15, premio: 5 },
      { id: "serie", texto: "Acierta 5 seguidas", actual: d.mejorSerie, total: 5, premio: 10 },
    ];
  }

  function revisarMisiones() {
    const d = dia();
    misionesDeHoy().forEach((m) => {
      if (m.actual >= m.total && !d.misiones[m.id]) {
        d.misiones[m.id] = true;
        E.gemas += m.premio;
        pendientes.push({ tipo: "mision", texto: m.texto, premio: m.premio });
      }
    });
  }

  // ---------- Logros ----------
  const LOGROS = [
    { id: "primera", icono: "🌱", nombre: "Primer paso", desc: "Completa tu primera lección", ok: () => Object.keys(E.lecciones).length >= 1 },
    { id: "perfecta", icono: "✨", nombre: "Impecable", desc: "Termina una lección sin errores", ok: () => Object.values(E.lecciones).some((l) => l.estrellas === 3) },
    { id: "racha3", icono: "🔥", nombre: "En llamas", desc: "Racha de 3 días", ok: () => E.racha.mejor >= 3 },
    { id: "racha7", icono: "📅", nombre: "Semana completa", desc: "Racha de 7 días", ok: () => E.racha.mejor >= 7 },
    { id: "racha30", icono: "🏔️", nombre: "Constancia de cóndor", desc: "Racha de 30 días", ok: () => E.racha.mejor >= 30 },
    { id: "cien", icono: "💯", nombre: "Cien preguntas", desc: "Responde 100 preguntas", ok: () => totalRespondidas() >= 100 },
    { id: "explorador", icono: "🧭", nombre: "Explorador", desc: "Practica en todas las áreas disponibles", ok: () => B.areas.every((a) => a.preguntas.some((q) => E.respuestas[q.id])) },
    { id: "simulacro", icono: "⏱️", nombre: "A prueba de reloj", desc: "Termina un simulacro", ok: () => E.simulacros.length >= 1 },
    { id: "area", icono: "🏆", nombre: "Área dominada", desc: "Completa todas las lecciones de un área", ok: () => B.areas.some((a) => CURSO[a.id].lecciones.every((l) => E.lecciones[l.id])) },
    { id: "xp1000", icono: "⚡", nombre: "Mil XP", desc: "Acumula 1.000 XP", ok: () => E.xp >= 1000 },
  ];

  function revisarLogros() {
    LOGROS.forEach((l) => {
      if (!E.logros[l.id] && l.ok()) {
        E.logros[l.id] = Store.hoy();
        E.gemas += 10;
        pendientes.push({ tipo: "logro", logro: l });
      }
    });
  }

  function totalRespondidas() {
    return Object.values(E.respuestas).reduce((s, r) => s + r.n, 0);
  }

  function liga(xp) {
    let l = LIGAS[0];
    LIGAS.forEach((x) => { if (xp >= x.min) l = x; });
    return l;
  }

  // ---------- Notificaciones ----------
  let pendientes = [];
  function toast(msg, tipo = "ok") {
    const t = document.createElement("div");
    t.className = "toast toast-" + tipo;
    t.innerHTML = msg;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add("visible"));
    setTimeout(() => { t.classList.remove("visible"); setTimeout(() => t.remove(), 400); }, 3200);
  }
  function mostrarPendientes() {
    const p = pendientes;
    pendientes = [];
    p.forEach((x, i) => setTimeout(() => {
      if (x.tipo === "racha") toast(`🔥 ¡Meta diaria cumplida! Racha de ${x.n} ${x.n === 1 ? "día" : "días"}`, "racha");
      if (x.tipo === "mision") toast(`🎯 Misión cumplida: ${esc(x.texto)} · +${x.premio} 💎`, "info");
      if (x.tipo === "logro") toast(`${x.logro.icono} Logro desbloqueado: <b>${esc(x.logro.nombre)}</b> · +10 💎`, "logro");
    }, i * 900));
  }

  // ---------- Sonido ----------
  let actx;
  function sonar(tipo) {
    if (!E || !E.sonido) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const notas = { ok: [660, 880], mal: [220, 180], fin: [523, 659, 784, 1046] }[tipo];
      notas.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = tipo === "mal" ? "square" : "sine";
        o.frequency.value = f;
        const t0 = actx.currentTime + i * 0.11;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(tipo === "mal" ? 0.05 : 0.15, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        o.connect(g).connect(actx.destination);
        o.start(t0); o.stop(t0 + 0.2);
      });
    } catch {}
  }

  // ---------- Confeti ----------
  function confeti() {
    const c = document.createElement("canvas");
    c.className = "confeti";
    c.width = innerWidth; c.height = innerHeight;
    document.body.appendChild(c);
    const ctx = c.getContext("2d");
    const colores = ["#F7B32B", "#0E9AA7", "#8B5CF6", "#F06A2C", "#20A35A", "#2E86DE"];
    const ps = Array.from({ length: 140 }, () => ({
      x: innerWidth / 2, y: innerHeight / 3, vx: (Math.random() - 0.5) * 14, vy: Math.random() * -12 - 4,
      r: Math.random() * 6 + 4, c: colores[(Math.random() * colores.length) | 0], a: Math.random() * 6,
    }));
    let f = 0;
    (function paso() {
      ctx.clearRect(0, 0, c.width, c.height);
      ps.forEach((p) => {
        p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += 0.2;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c;
        ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      });
      if (++f < 150) requestAnimationFrame(paso); else c.remove();
    })();
  }

  // ---------- Mascota ----------
  function mascota(tam = 96, animo = "feliz") {
    const ojo = animo === "triste" ? `<path d="M58 40 q4 4 8 0" stroke="#1F2A44" stroke-width="3" fill="none" stroke-linecap="round"/>`
      : `<circle cx="62" cy="40" r="5.5" fill="#1F2A44"/><circle cx="63.8" cy="38.2" r="1.8" fill="#fff"/>`;
    return `<svg class="mascota" width="${tam}" height="${tam}" viewBox="0 0 120 120" aria-hidden="true">
      <ellipse cx="58" cy="112" rx="26" ry="5" fill="#000" opacity=".08"/>
      <path d="M30 78 L8 104 L36 92 Z" fill="#0A7A85"/>
      <ellipse cx="54" cy="66" rx="30" ry="34" fill="#0E9AA7"/>
      <ellipse cx="58" cy="76" rx="17" ry="20" fill="#D9F7F4"/>
      <path d="M38 58 q-26 -6 -30 -30 q22 4 36 22 Z" fill="#F7B32B"/>
      <circle cx="62" cy="40" r="15" fill="#fff"/>
      ${ojo}
      <path d="M76 44 L114 38 L77 51 Z" fill="#1F2A44"/>
      <path d="M44 24 q6 -14 18 -10 q-8 4 -6 12 Z" fill="#E5484D"/>
      <circle cx="50" cy="52" r="4" fill="#F79AA0" opacity=".7"/>
    </svg>`;
  }

  // ---------- Estructura general ----------
  function barraSuperior() {
    regenerarVidas();
    const racha = Store.rachaVigente(E);
    const hecha = E.racha.ultimoDia === Store.hoy();
    return `<header class="barra">
      <a href="#/aprender" class="marca">${mascota(34)}<span>CESUM<b>-Saber</b></span></a>
      <div class="indicadores">
        <span class="ind ${hecha ? "ind-racha-on" : "ind-racha"}" title="Racha de días cumpliendo la meta">🔥 ${racha}</span>
        <span class="ind ind-gemas" title="Gemas">💎 ${E.gemas}</span>
        <span class="ind ind-vidas" title="${E.vidas < VIDAS_MAX ? "Próxima vida en " + minutosParaVida() + " min" : "Vidas completas"}">❤️ ${E.vidas}</span>
      </div>
    </header>`;
  }

  function navegacion(activa) {
    const items = [
      ["aprender", "🏠", "Aprender"],
      ["repaso", "🔁", "Repaso"],
      ["simulacro", "⏱️", "Simulacro"],
      ["ranking", "🏆", "Ranking"],
      ["perfil", AVATAR(), "Perfil"],
    ];
    return `<nav class="nav">${items.map(([id, ic, t]) =>
      `<a href="#/${id}" class="nav-item ${activa === id ? "activa" : ""}"><span class="nav-ic">${ic}</span><span class="nav-t">${t}</span></a>`).join("")}</nav>`;
  }
  const AVATAR = () => esc(E.perfil.avatar || "🦜");

  function lateral() {
    const ms = misionesDeHoy();
    const d = dia();
    return `<aside class="lateral">
      <section class="tarjeta">
        <h3>Meta diaria</h3>
        <div class="meta-dia">
          <div class="anillo" style="--p:${Math.min(100, (d.xp / E.metaDiaria) * 100)}"><span>${d.xp}<small>/${E.metaDiaria} XP</small></span></div>
          <p>${d.xp >= E.metaDiaria ? "¡Cumpliste la meta de hoy! 🔥" : `Te faltan <b>${E.metaDiaria - d.xp} XP</b> para mantener tu racha.`}</p>
        </div>
      </section>
      <section class="tarjeta">
        <h3>Misiones de hoy</h3>
        ${ms.map((m) => `<div class="mision ${d.misiones[m.id] ? "hecha" : ""}">
          <div class="mision-t"><span>${esc(m.texto)}</span><span>${d.misiones[m.id] ? "✅" : `+${m.premio} 💎`}</span></div>
          <div class="barra-prog"><i style="width:${Math.min(100, (m.actual / m.total) * 100)}%"></i></div>
          <small>${Math.min(m.actual, m.total)} / ${m.total}</small></div>`).join("")}
      </section>
      <section class="tarjeta">
        <h3>Tu liga</h3>
        <p class="liga-l">${liga(E.xp).icono} Liga ${liga(E.xp).nombre} · ${E.xp.toLocaleString("es-CO")} XP</p>
        <a class="btn btn-sec btn-bloque" href="#/ranking">Ver ranking</a>
      </section>
    </aside>`;
  }

  let ultimaVista = null;
  function pantalla(activa, contenido, conLateral = true) {
    if (activa !== ultimaVista || activa !== "aprender") window.scrollTo(0, 0);
    ultimaVista = activa;
    $app.innerHTML = `${barraSuperior()}<div class="cuerpo">${navegacion(activa)}<main class="principal">${contenido}</main>${conLateral ? lateral() : ""}</div>`;
    mostrarPendientes();
  }

  // ---------- Vista: entrada ----------
  function vistaEntrada(error) {
    const avatarSel = AVATARES[0];
    $app.innerHTML = `<div class="entrada">
      <div class="entrada-hero">
        ${mascota(150)}
        <h1>CESUM<b>-Saber</b></h1>
        <p>Prepárate para la prueba Saber 11.º con preguntas oficiales del ICFES, un poco cada día.</p>
      </div>
      <form class="tarjeta entrada-form" id="fEntrada" autocomplete="off">
        <h2>Entra o crea tu perfil</h2>
        ${error ? `<p class="error">${esc(error)}</p>` : ""}
        <label>Nombre y apellido<input name="nombre" required maxlength="40" placeholder="Ej.: Valentina Pérez"></label>
        <label>Curso<input name="curso" required maxlength="10" placeholder="Ej.: 11A"></label>
        <label>PIN de 4 dígitos<input name="pin" required inputmode="numeric" pattern="\\d{4}" maxlength="4" placeholder="••••" type="password"></label>
        <fieldset class="avatares"><legend>Elige tu avatar</legend>
          ${AVATARES.map((a, i) => `<label><input type="radio" name="avatar" value="${a}" ${i === 0 ? "checked" : ""}><span>${a}</span></label>`).join("")}
        </fieldset>
        <button class="btn btn-pri btn-bloque" type="submit">Empezar</button>
        <p class="nota">${store.modo === "firebase"
          ? "Tu progreso se guarda en la nube: entra con el mismo nombre, curso y PIN desde cualquier celular o computador."
          : store.modo === "servidor"
          ? "Conectado al servidor del colegio: tu progreso y el ranking se comparten con tu curso."
          : "Modo local: tu progreso se guarda en este navegador. Para competir con tu curso, el docente debe abrir la app desde el servidor."}</p>
      </form>
    </div>`;
    void avatarSel;
    document.getElementById("fEntrada").onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      try {
        E = await store.entrar(f.get("nombre"), f.get("curso"), f.get("pin"), f.get("avatar"));
        location.hash = "#/aprender";
        router();
      } catch (e) {
        vistaEntrada(e.message);
      }
    };
  }

  // ---------- Vista: aprender (camino) ----------
  function areaActual() {
    const h = location.hash.split("/")[2];
    if (h && AREA[h]) { E.ultimaArea = h; return h; }
    return E.ultimaArea && AREA[E.ultimaArea] ? E.ultimaArea : B.areas[0].id;
  }

  function vistaAprender() {
    const area = areaActual();
    const curso = CURSO[area];
    const m = meta(area);
    const hechas = curso.lecciones.filter((l) => E.lecciones[l.id]).length;
    let siguiente = curso.lecciones.findIndex((l, i) => !E.lecciones[l.id] && leccionDesbloqueada(area, i));
    const chips = B.areas.map((a) => {
      const mm = meta(a.id);
      const t = CURSO[a.id].lecciones.length, h = CURSO[a.id].lecciones.filter((l) => E.lecciones[l.id]).length;
      return `<a href="#/aprender/${a.id}" class="chip ${a.id === area ? "activa" : ""}" style="--c:${mm.color};--co:${mm.oscuro}">
        <span>${mm.icono}</span>${esc(a.nombre)}<small>${h}/${t}</small></a>`;
    }).join("");

    let idx = 0;
    const camino = curso.unidades.map((u) => {
      const nodos = u.lecciones.map((l) => {
        const i = idx++;
        const des = leccionDesbloqueada(area, i);
        const reg = E.lecciones[l.id];
        const esSig = i === siguiente;
        const offset = Math.round(Math.sin(i * 1.1) * 70);
        const estrellas = reg ? "★".repeat(reg.estrellas) + "☆".repeat(3 - reg.estrellas) : "";
        return `<div class="nodo-fila" style="--x:${offset}px">
          ${esSig ? `<div class="burbuja">¡Empieza aquí!</div>` : ""}
          <button class="nodo ${reg ? "hecho" : ""} ${des ? "" : "bloqueado"} ${esSig ? "siguiente" : ""}" data-leccion="${l.id}" ${des ? "" : "disabled"}
            aria-label="Lección ${l.n}${des ? "" : " (bloqueada)"}">
            <span>${reg ? "✓" : des ? (esSig ? "★" : l.n) : "🔒"}</span>
          </button>
          ${estrellas ? `<div class="estrellas">${estrellas}</div>` : ""}
        </div>`;
      }).join("");
      return `<section class="unidad" style="--c:${m.color};--co:${m.oscuro}">
        <div class="unidad-cab">
          <div><small>${esc(AREA[area].nombre)} · Unidad ${u.n}</small><h2>Preguntas ${Q[u.lecciones[0].ids[0]].num}–${Q[u.lecciones[u.lecciones.length - 1].ids.slice(-1)[0]].num}${AREA[area].id === "ingles" ? ` · Examen ${Q[u.lecciones[0].ids[0]].examen}${Q[u.lecciones[0].ids[0]].examen !== Q[u.lecciones[u.lecciones.length - 1].ids.slice(-1)[0]].examen ? "–2" : ""}` : ""}</h2></div>
          <span class="unidad-ic">${m.icono}</span>
        </div>
        <div class="camino">${nodos}</div>
      </section>`;
    }).join("");

    const avisoSociales = !AREA.sociales ? `<div class="tarjeta aviso">🏛️ <b>Sociales y Ciudadanas</b> llegará en la siguiente versión: el cuadernillo oficial está en un servidor del ICFES con el certificado vencido. Ver <code>README.md</code> para agregarlo.</div>` : "";

    pantalla("aprender", `
      <div class="chips">${chips}</div>
      <div class="saludo">${mascota(64)}<div><b>¡Hola, ${esc(E.perfil.nombre.split(" ")[0])}!</b><br>
        ${hechas === curso.lecciones.length ? "Completaste todas las lecciones de esta área. ¡Repasa o haz un simulacro!" : `Llevas ${hechas} de ${curso.lecciones.length} lecciones de ${esc(AREA[area].nombre)}.`}</div></div>
      ${avisoSociales}
      ${camino}
      <p class="fuente">Preguntas tomadas de <a href="${esc(AREA[area].fuente)}" target="_blank" rel="noopener">cuadernillo oficial de ${esc(AREA[area].nombre)} del ICFES</a>.</p>`);

    $app.querySelectorAll("[data-leccion]").forEach((b) => (b.onclick = () => abrirLeccion(b.dataset.leccion, b)));
    const sig = $app.querySelector(".nodo.siguiente");
    if (sig && !sesionInicioScroll) { sig.scrollIntoView({ block: "center" }); sesionInicioScroll = true; }
  }
  let sesionInicioScroll = false;

  function abrirLeccion(id, boton) {
    const area = id.split("-L")[0];
    const l = CURSO[area].lecciones.find((x) => x.id === id);
    const reg = E.lecciones[id];
    document.querySelectorAll(".popover").forEach((p) => p.remove());
    const pop = document.createElement("div");
    pop.className = "popover";
    pop.style.setProperty("--c", meta(area).color);
    pop.style.setProperty("--co", meta(area).oscuro);
    pop.innerHTML = `<h3>Lección ${l.n}</h3>
      <p>${l.ids.length} preguntas${reg ? ` · Mejor resultado: ${"★".repeat(reg.estrellas)}${"☆".repeat(3 - reg.estrellas)}` : ""}</p>
      <button class="btn btn-blanco btn-bloque">${reg ? "Practicar de nuevo" : "Empezar +" + (l.ids.length * XP_ACIERTO + XP_LECCION) + " XP"}</button>`;
    boton.parentElement.appendChild(pop);
    pop.querySelector("button").onclick = () => {
      regenerarVidas();
      if (E.vidas <= 0) return sinVidas();
      iniciarSesion({ modo: "leccion", leccion: l, ids: l.ids.slice() });
    };
    setTimeout(() => document.addEventListener("click", function cerrar(ev) {
      if (!pop.contains(ev.target) && ev.target !== boton && !boton.contains(ev.target)) { pop.remove(); document.removeEventListener("click", cerrar); }
    }), 0);
  }

  function sinVidas() {
    modal(`${mascota(90, "triste")}<h2>Te quedaste sin vidas</h2>
      <p>Recuperas una vida cada 30 minutos (la próxima en ${minutosParaVida()} min). También puedes ganar una vida haciendo un repaso de tus errores.</p>
      <div class="modal-acciones">
        <button class="btn btn-pri" data-a="recargar" ${E.gemas < COSTO_RECARGA ? "disabled" : ""}>Recargar vidas · ${COSTO_RECARGA} 💎</button>
        <a class="btn btn-sec" href="#/repaso" data-a="cerrar">Ir a Repaso</a>
      </div>`, (a) => {
      if (a === "recargar" && E.gemas >= COSTO_RECARGA) {
        E.gemas -= COSTO_RECARGA; E.vidas = VIDAS_MAX; E.vidasTs = Date.now(); guardar(); router();
        toast("❤️ ¡Vidas recargadas!");
      }
    });
  }

  function modal(html, alAccion) {
    const m = document.createElement("div");
    m.className = "modal-fondo";
    m.innerHTML = `<div class="modal">${html}<button class="modal-x" data-a="cerrar" aria-label="Cerrar">✕</button></div>`;
    document.body.appendChild(m);
    m.onclick = (ev) => {
      const a = ev.target.closest("[data-a]")?.dataset.a;
      if (ev.target === m || a) {
        m.remove();
        if (a && alAccion) alAccion(a);
      }
    };
    return m;
  }

  // ---------- Sesión de preguntas ----------
  let S = null; // sesión activa

  function iniciarSesion(opts) {
    S = {
      ...opts,
      cola: opts.ids.map((id) => ({ id, repetida: false })),
      pos: 0,
      totalUnicas: opts.ids.length,
      correctasUnicas: new Set(),
      fallidas: new Set(),
      xp: 0,
      serie: 0,
      inicio: Date.now(),
      respuestasSim: {},
    };
    if (S.modo === "simulacro") S.limite = S.ids.length * 2.2 * 60 * 1000;
    prepararPregunta();
  }

  function prepararPregunta() {
    const item = S.cola[S.pos];
    S.actual = { ...item, q: Q[item.id], sel: null, estado: "responder", descartadas: new Set(), pistaUsada: false, pistaVista: false };
    vistaPregunta();
  }

  function vistaPregunta() {
    const { q } = S.actual;
    const area = q.area;
    const m = meta(area);
    const ctx = q.ctx ? CTX[q.ctx] : null;
    const progreso = S.modo === "simulacro" ? (S.pos / S.cola.length) * 100 : (S.correctasUnicas.size / S.totalUnicas) * 100;
    const etiqueta = area === "ingles"
      ? `Inglés · Examen ${q.examen} · Pregunta ${q.num} <small>(ítem ${q.item} de ${q.items} del bloque)</small>`
      : `${esc(AREA[area].nombre)} · Pregunta ${q.num}`;
    const enunciadoIngles = area === "ingles"
      ? `<div class="enunciado-ingles"><p>Responde la <b>pregunta ${q.num}</b> del bloque de contexto${q.items > 1 ? ` (es el ítem ${q.item} de ${q.items}, en orden)` : ""}.</p></div>` : "";
    const opciones = q.opciones.map((o, i) => `<button class="opcion ${S.actual.descartadas.has(o) ? "descartada" : ""}" data-op="${o}" ${S.actual.descartadas.has(o) ? "disabled" : ""}>
        <kbd>${i + 1}</kbd><span>${o}</span></button>`).join("");

    $app.innerHTML = `<div class="sesion" style="--c:${m.color};--co:${m.oscuro}">
      <div class="sesion-cab">
        <button class="btn-icono" id="salir" aria-label="Salir">✕</button>
        <div class="barra-prog grande"><i style="width:${progreso}%"></i></div>
        ${S.modo === "leccion" ? `<span class="ind ind-vidas">❤️ ${E.vidas}</span>` : ""}
        ${S.modo === "simulacro" ? `<span class="ind" id="reloj">⏱️</span>` : ""}
        ${S.modo === "repaso" ? `<span class="ind">🔁 Repaso</span>` : ""}
      </div>
      <div class="sesion-cuerpo ${ctx ? "con-ctx" : ""}">
        ${ctx ? `<section class="contexto">
          <details ${S.ctxCerrado === q.ctx ? "" : "open"} id="ctxDet"><summary>Texto o información de contexto</summary>
          <img src="${ctx.img}" alt="${esc(ctx.texto.slice(0, 300))}" class="zoom" loading="eager"></details>
        </section>` : ""}
        <section class="pregunta">
          <p class="etiqueta">${etiqueta}${S.actual.repetida ? ` <span class="repetida">↻ otra vez</span>` : ""}</p>
          ${q.img ? `<img src="${q.img}" alt="${esc((q.texto || "").slice(0, 400))}" class="zoom">` : ""}
          ${enunciadoIngles}
          <p class="instruccion">Elige tu respuesta:</p>
          <div class="opciones n${q.opciones.length}">${opciones}</div>
          ${S.modo !== "simulacro" ? `<button class="btn-pista" id="pista">💡 Pista</button><div id="pistaCaja"></div>` : ""}
        </section>
      </div>
      <footer class="sesion-pie" id="pie">
        <div class="pie-int">
          ${S.modo === "simulacro" ? `<button class="btn btn-sec" id="saltar">Saltar</button>` : `<span></span>`}
          <button class="btn btn-pri" id="comprobar" disabled>${S.modo === "simulacro" ? "Siguiente" : "Comprobar"}</button>
        </div>
      </footer>
    </div>`;

    $app.querySelectorAll(".opcion").forEach((b) => (b.onclick = () => seleccionar(b.dataset.op)));
    document.getElementById("comprobar").onclick = comprobar;
    document.getElementById("salir").onclick = salirSesion;
    const sal = document.getElementById("saltar");
    if (sal) sal.onclick = () => { S.actual.sel = null; avanzarSimulacro(); };
    const pb = document.getElementById("pista");
    if (pb) pb.onclick = mostrarPista;
    const det = document.getElementById("ctxDet");
    if (det) det.ontoggle = () => { S.ctxCerrado = det.open ? null : q.ctx; };
    activarZoom();
    if (S.modo === "simulacro") tickReloj();
    window.scrollTo(0, 0);
  }

  function activarZoom() {
    $app.querySelectorAll("img.zoom").forEach((img) => (img.onclick = () => {
      const z = document.createElement("div");
      z.className = "zoom-fondo";
      z.innerHTML = `<img src="${img.src}" alt=""><button class="modal-x" aria-label="Cerrar">✕</button>`;
      z.onclick = () => z.remove();
      document.body.appendChild(z);
    }));
  }

  let relojT;
  function tickReloj() {
    clearTimeout(relojT);
    const el = document.getElementById("reloj");
    if (!el || !S || S.modo !== "simulacro") return;
    const resta = S.limite - (Date.now() - S.inicio);
    if (resta <= 0) { toast("⏱️ Se acabó el tiempo del simulacro", "info"); return terminarSimulacro(); }
    const mm = Math.floor(resta / 60000), ss = Math.floor((resta % 60000) / 1000);
    el.textContent = `⏱️ ${mm}:${String(ss).padStart(2, "0")}`;
    el.classList.toggle("urgente", resta < 120000);
    relojT = setTimeout(tickReloj, 1000);
  }

  function seleccionar(op) {
    if (S.actual.estado !== "responder" || S.actual.descartadas.has(op)) return;
    S.actual.sel = op;
    $app.querySelectorAll(".opcion").forEach((b) => b.classList.toggle("sel", b.dataset.op === op));
    document.getElementById("comprobar").disabled = false;
  }

  function mostrarPista() {
    const { q } = S.actual;
    const caja = document.getElementById("pistaCaja");
    const restantes = q.opciones.filter((o) => o !== q.r && !S.actual.descartadas.has(o));
    const generales = PA[q.area] || [];
    const propia = P[q.id] || generales[q.num % Math.max(1, generales.length)] || "Lee con calma el enunciado completo antes de elegir.";
    const evalua = q.afirmacion ? `<p class="pista-evalua"><b>Qué evalúa:</b> ${esc(q.afirmacion)}</p>` : q.nivel ? `<p class="pista-evalua"><b>Nivel:</b> ${esc(q.nivel)} (MCER)</p>` : "";
    caja.innerHTML = `<div class="pista">
      <p>${mascota(40)} <span>${esc(propia)}</span></p>
      ${evalua}
      <button class="btn btn-sec btn-peq" id="descartar" ${restantes.length <= 1 || E.gemas < COSTO_DESCARTE || S.actual.estado !== "responder" ? "disabled" : ""}>
        Descartar una opción incorrecta · ${COSTO_DESCARTE} 💎</button>
      <small>Usar pistas reduce el XP de la pregunta a ${XP_CON_PISTA}.</small>
    </div>`;
    if (!S.actual.pistaVista) { S.actual.pistaVista = true; S.actual.pistaUsada = true; }
    document.getElementById("descartar").onclick = () => {
      const r = q.opciones.filter((o) => o !== q.r && !S.actual.descartadas.has(o));
      if (r.length <= 1 || E.gemas < COSTO_DESCARTE) return;
      const o = r[(Math.random() * r.length) | 0];
      E.gemas -= COSTO_DESCARTE;
      S.actual.descartadas.add(o);
      if (S.actual.sel === o) S.actual.sel = null;
      const btn = $app.querySelector(`.opcion[data-op="${o}"]`);
      btn.classList.add("descartada"); btn.classList.remove("sel"); btn.disabled = true;
      document.getElementById("comprobar").disabled = !S.actual.sel;
      guardar();
      mostrarPista();
    };
  }

  function registrarRespuesta(q, ok) {
    const r = E.respuestas[q.id] || { n: 0, ok: 0 };
    r.n += 1; if (ok) r.ok += 1; r.ultima = ok; r.fecha = Store.hoy();
    E.respuestas[q.id] = r;
    const d = dia();
    d.preguntas += 1;
    if (ok) { d.correctas += 1; d.serie += 1; d.mejorSerie = Math.max(d.mejorSerie, d.serie); }
    else d.serie = 0;
    if (!ok && !E.errores.includes(q.id)) E.errores.push(q.id);
    if (ok && S.modo === "repaso") E.errores = E.errores.filter((x) => x !== q.id);
  }

  function comprobar() {
    if (S.modo === "simulacro") return avanzarSimulacro();
    const a = S.actual;
    if (a.estado === "feedback") return siguiente();
    if (!a.sel) return;
    const q = a.q;
    const ok = a.sel === q.r;
    a.estado = "feedback";
    registrarRespuesta(q, ok);
    let ganado = 0;
    if (ok) {
      S.correctasUnicas.add(q.id);
      S.serie += 1;
      ganado = a.pistaUsada ? XP_CON_PISTA : XP_ACIERTO;
      if (a.repetida) ganado = Math.ceil(ganado / 2);
      S.xp += ganado;
      sumarXP(ganado);
      sonar("ok");
    } else {
      S.fallidas.add(q.id);
      S.serie = 0;
      sonar("mal");
      if (S.modo === "leccion") {
        E.vidas = Math.max(0, E.vidas - 1);
        if (E.vidas < VIDAS_MAX && E.vidas === VIDAS_MAX - 1) E.vidasTs = Date.now();
        if (!a.repetida) S.cola.push({ id: q.id, repetida: true });
      }
    }
    guardar();
    $app.querySelectorAll(".opcion").forEach((b) => {
      b.disabled = true;
      if (b.dataset.op === q.r) b.classList.add("correcta");
      else if (b.dataset.op === a.sel) b.classList.add("incorrecta");
    });
    const pista = document.getElementById("pista"); if (pista) pista.disabled = true;
    const evalua = q.afirmacion ? `<p class="fb-evalua">Esta pregunta evalúa: ${esc(q.afirmacion)}</p>` : "";
    const pie = document.getElementById("pie");
    pie.className = "sesion-pie " + (ok ? "fb-ok" : "fb-mal");
    pie.innerHTML = `<div class="pie-int">
      <div class="fb">
        <span class="fb-ic">${ok ? "✓" : "✕"}</span>
        <div><h3>${ok ? ELOGIOS[(Math.random() * ELOGIOS.length) | 0] + (S.serie >= 3 ? ` · ${S.serie} seguidas 🔥` : "") : ANIMOS[(Math.random() * ANIMOS.length) | 0]}</h3>
        ${ok ? `<p>+${ganado} XP${a.pistaUsada ? " (con pista)" : ""}</p>` : `<p>Respuesta correcta: <b>${q.r}</b>${S.modo === "leccion" && !a.repetida ? " · volverá al final de la lección" : ""}</p>`}
        ${!ok ? evalua : ""}</div>
      </div>
      <button class="btn ${ok ? "btn-ok" : "btn-mal"}" id="comprobar">Continuar</button>
    </div>`;
    document.getElementById("comprobar").onclick = siguiente;
    const vidasEl = $app.querySelector(".sesion-cab .ind-vidas");
    if (vidasEl) { vidasEl.textContent = `❤️ ${E.vidas}`; if (!ok) vidasEl.classList.add("pierde"); }
    $app.querySelector(".barra-prog.grande i").style.width = (S.correctasUnicas.size / S.totalUnicas) * 100 + "%";
    mostrarPendientes();
  }

  function siguiente() {
    if (S.modo === "leccion" && E.vidas <= 0 && S.pos < S.cola.length - 1) return leccionFallida();
    S.pos += 1;
    if (S.pos >= S.cola.length) return terminarSesion();
    prepararPregunta();
  }

  function avanzarSimulacro() {
    const a = S.actual;
    S.respuestasSim[a.q.id] = a.sel;
    if (a.sel) registrarRespuesta(a.q, a.sel === a.q.r);
    S.pos += 1;
    if (S.pos >= S.cola.length) return terminarSimulacro();
    prepararPregunta();
  }

  function salirSesion() {
    modal(`${mascota(80, "triste")}<h2>¿Seguro que quieres salir?</h2><p>${S.modo === "simulacro" ? "Perderás el avance de este simulacro." : "Perderás el avance de esta lección (el XP ganado se conserva)."}</p>
      <div class="modal-acciones"><button class="btn btn-pri" data-a="seguir">Seguir practicando</button><button class="btn btn-sec" data-a="salir">Salir</button></div>`,
    (a) => { if (a === "salir") { clearTimeout(relojT); S = null; guardar(); router(); } });
  }

  function leccionFallida() {
    const area = S.leccion ? S.leccion.area : null;
    S = null;
    guardar();
    $app.innerHTML = `<div class="resultado">${mascota(130, "triste")}
      <h1>Te quedaste sin vidas</h1>
      <p>No pasa nada: equivocarse es parte de aprender. Repasa tus errores para ganar una vida o espera ${minutosParaVida()} min.</p>
      <div class="resultado-acc"><a class="btn btn-pri" href="#/repaso">Ir a Repaso</a><a class="btn btn-sec" href="#/aprender/${area || ""}">Volver al camino</a></div></div>`;
  }

  function terminarSesion() {
    const s = S;
    S = null;
    const errores = s.fallidas.size;
    const unicas = s.totalUnicas;
    const precision = Math.round(((unicas - errores) / unicas) * 100);
    let bono = 0, gemas = 0, estrellas = 0;
    if (s.modo === "leccion") {
      estrellas = errores === 0 ? 3 : precision >= 60 ? 2 : 1;
      bono = XP_LECCION + (errores === 0 ? XP_PERFECTA : 0);
      gemas = GEMAS_LECCION + (errores === 0 ? 5 : 0);
      const prev = E.lecciones[s.leccion.id];
      E.lecciones[s.leccion.id] = { estrellas: Math.max(estrellas, prev ? prev.estrellas : 0), intentos: (prev ? prev.intentos : 0) + 1, fecha: Store.hoy() };
    }
    if (s.modo === "repaso") {
      bono = 5; gemas = 2;
      if (E.vidas < VIDAS_MAX) { E.vidas += 1; toast("❤️ +1 vida por repasar"); }
    }
    sumarXP(bono);
    E.gemas += gemas;
    revisarLogros();
    guardar();
    sonar("fin");
    confeti();
    const min = Math.max(1, Math.round((Date.now() - s.inicio) / 60000));
    const area = s.leccion ? s.leccion.area : null;
    $app.innerHTML = `<div class="resultado">
      ${mascota(140)}
      <h1>${s.modo === "repaso" ? "¡Repaso completado!" : errores === 0 ? "¡Lección perfecta!" : "¡Lección completada!"}</h1>
      ${s.modo === "leccion" ? `<div class="estrellas grandes">${"★".repeat(estrellas)}${"☆".repeat(3 - estrellas)}</div>` : ""}
      <div class="res-tarjetas">
        <div class="res-t amarilla"><small>XP total</small><b>⚡ ${s.xp + bono}</b></div>
        <div class="res-t verde"><small>Precisión</small><b>🎯 ${precision} %</b></div>
        <div class="res-t azul"><small>Tiempo</small><b>⏱️ ${min} min</b></div>
      </div>
      ${gemas ? `<p>+${gemas} 💎 gemas</p>` : ""}
      <div class="resultado-acc"><a class="btn btn-pri" href="#/aprender/${area || ""}">Continuar</a></div>
    </div>`;
    mostrarPendientes();
  }

  function terminarSimulacro() {
    clearTimeout(relojT);
    const s = S;
    S = null;
    const filas = s.ids.map((id) => ({ q: Q[id], r: s.respuestasSim[id] || null }));
    const porArea = {};
    filas.forEach(({ q, r }) => {
      porArea[q.area] = porArea[q.area] || { ok: 0, n: 0 };
      porArea[q.area].n += 1;
      if (r === q.r) porArea[q.area].ok += 1;
    });
    const ok = filas.filter((f) => f.r === f.q.r).length;
    const pct = Math.round((ok / filas.length) * 100);
    const min = Math.round((Date.now() - s.inicio) / 60000);
    E.simulacros.push({ fecha: Store.hoy(), area: s.areaSim, ok, n: filas.length, min, porArea });
    sumarXP(ok * 2);
    revisarLogros();
    guardar();
    sonar("fin");
    if (pct >= 60) confeti();
    $app.innerHTML = `<div class="resultado ancho">
      ${mascota(110, pct >= 50 ? "feliz" : "triste")}
      <h1>Simulacro terminado</h1>
      <div class="res-tarjetas">
        <div class="res-t verde"><small>Aciertos</small><b>${ok} / ${filas.length}</b></div>
        <div class="res-t amarilla"><small>Porcentaje</small><b>${pct} %</b></div>
        <div class="res-t azul"><small>Tiempo</small><b>${min} min</b></div>
      </div>
      <p class="nota">El porcentaje de aciertos es una guía de práctica; no equivale al puntaje oficial del ICFES. +${ok * 2} XP</p>
      ${Object.keys(porArea).length > 1 ? `<div class="tarjeta">${Object.entries(porArea).map(([a, v]) => barraArea(a, v.ok, v.n)).join("")}</div>` : ""}
      <details class="tarjeta revision"><summary>Revisar respuestas</summary>
        <table><thead><tr><th>Pregunta</th><th>Tu respuesta</th><th>Correcta</th></tr></thead><tbody>
        ${filas.map(({ q, r }) => `<tr class="${r === q.r ? "ok" : "mal"}"><td>${esc(AREA[q.area].nombre)} ${q.examen ? "E" + q.examen + "-" : ""}${q.num}</td><td>${r || "—"}</td><td>${q.r}</td></tr>`).join("")}
        </tbody></table></details>
      <div class="resultado-acc"><a class="btn btn-pri" href="#/simulacro">Volver</a></div>
    </div>`;
    mostrarPendientes();
  }

  function barraArea(a, ok, n) {
    const m = meta(a);
    const pct = n ? Math.round((ok / n) * 100) : 0;
    return `<div class="barra-area"><span>${m.icono} ${esc(AREA[a].nombre)}</span>
      <div class="barra-prog" style="--c:${m.color}"><i style="width:${pct}%;background:${m.color}"></i></div><b>${n ? pct + " %" : "—"}</b></div>`;
  }

  // ---------- Vista: repaso ----------
  function vistaRepaso() {
    const errores = E.errores.filter((id) => Q[id]);
    const porArea = {};
    errores.forEach((id) => (porArea[Q[id].area] = (porArea[Q[id].area] || 0) + 1));
    pantalla("repaso", `
      <h1 class="titulo">Repaso de errores</h1>
      <div class="tarjeta repaso-hero">${mascota(80)}
        <div><p>${errores.length ? `Tienes <b>${errores.length}</b> ${errores.length === 1 ? "pregunta" : "preguntas"} por repasar. Al acertarlas salen de la lista, y al terminar un repaso ganas una vida ❤️.` : "¡No tienes errores pendientes! Cuando falles una pregunta aparecerá aquí para que la repases."}</p>
        ${errores.length ? `<button class="btn btn-pri" data-area="">Repasar todo (hasta 8)</button>` : ""}</div>
      </div>
      <div class="grid-areas">${Object.entries(porArea).map(([a, n]) => `<button class="tarjeta area-btn" data-area="${a}" style="--c:${meta(a).color}">
        <span class="area-ic">${meta(a).icono}</span><b>${esc(AREA[a].nombre)}</b><small>${n} por repasar</small></button>`).join("")}</div>
      <div class="tarjeta">
        <h3>Protector de racha 🧊</h3>
        <p>Si un día no cumples tu meta, el protector mantiene tu racha. Tienes <b>${E.racha.protectores}</b>.</p>
        <button class="btn btn-sec" id="comprarProt" ${E.gemas < COSTO_PROTECTOR || E.racha.protectores >= 2 ? "disabled" : ""}>Comprar · ${COSTO_PROTECTOR} 💎</button>
      </div>`);
    $app.querySelectorAll("[data-area]").forEach((b) => (b.onclick = () => {
      const lista = errores.filter((id) => !b.dataset.area || Q[id].area === b.dataset.area);
      // conserva juntas las preguntas del mismo contexto
      lista.sort((x, y) => (Q[x].area + (Q[x].ctx || x)).localeCompare(Q[y].area + (Q[y].ctx || y)));
      iniciarSesion({ modo: "repaso", ids: lista.slice(0, 8) });
    }));
    const cp = document.getElementById("comprarProt");
    if (cp) cp.onclick = () => {
      if (E.gemas < COSTO_PROTECTOR) return;
      E.gemas -= COSTO_PROTECTOR; E.racha.protectores += 1; guardar(); toast("🧊 Protector de racha comprado"); vistaRepaso();
    };
  }

  // ---------- Vista: simulacro ----------
  function mezclar(a) {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [b[i], b[j]] = [b[j], b[i]]; }
    return b;
  }

  // Elige preguntas al azar respetando los bloques de contexto
  function elegir(area, n) {
    const grupos = {};
    AREA[area].preguntas.forEach((q) => { const k = q.ctx || q.id; (grupos[k] = grupos[k] || []).push(q.id); });
    const out = [];
    for (const g of mezclar(Object.values(grupos))) {
      if (out.length >= n) break;
      out.push(...g.slice(0, n - out.length));
    }
    return out;
  }

  function vistaSimulacro() {
    const hist = E.simulacros.slice(-6).reverse();
    pantalla("simulacro", `
      <h1 class="titulo">Simulacro</h1>
      <p class="sub">Responde contra el reloj (2,2 minutos por pregunta, como en la prueba real), sin pistas ni vidas. Al final ves tus resultados y las respuestas correctas.</p>
      <div class="grid-areas">
        <button class="tarjeta area-btn" data-sim="mixto" style="--c:#0E9AA7"><span class="area-ic">🎯</span><b>Mixto</b><small>${B.areas.length * 5} preguntas · todas las áreas</small></button>
        ${B.areas.map((a) => `<button class="tarjeta area-btn" data-sim="${a.id}" style="--c:${meta(a.id).color}"><span class="area-ic">${meta(a.id).icono}</span><b>${esc(a.nombre)}</b><small>15 preguntas</small></button>`).join("")}
      </div>
      ${hist.length ? `<div class="tarjeta"><h3>Tus últimos simulacros</h3><table class="tabla"><thead><tr><th>Fecha</th><th>Tipo</th><th>Aciertos</th><th>Tiempo</th></tr></thead><tbody>
        ${hist.map((h) => `<tr><td>${h.fecha}</td><td>${h.area === "mixto" ? "Mixto" : esc(AREA[h.area]?.nombre || h.area)}</td><td>${h.ok}/${h.n} (${Math.round((h.ok / h.n) * 100)} %)</td><td>${h.min} min</td></tr>`).join("")}
      </tbody></table></div>` : ""}`);
    $app.querySelectorAll("[data-sim]").forEach((b) => (b.onclick = () => {
      const t = b.dataset.sim;
      const ids = t === "mixto" ? B.areas.flatMap((a) => elegir(a.id, 5)) : elegir(t, 15);
      iniciarSesion({ modo: "simulacro", ids, areaSim: t });
    }));
  }

  // ---------- Vista: ranking ----------
  async function vistaRanking() {
    const filtro = (location.hash.split("/")[2] || "semana");
    pantalla("ranking", `<h1 class="titulo">Ranking</h1><p class="sub">Cargando…</p>`);
    let lista = [];
    try { lista = await store.ranking(); } catch (e) { toast("No se pudo cargar el ranking: " + esc(e.message), "error"); }
    const yo = Store.resumen(E);
    const esYo = (r) => r.nombre === yo.nombre && r.curso === yo.curso;
    if (!lista.some(esYo)) lista.push(yo);
    // los datos guardados pueden ser de otra semana o de una racha ya rota
    const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
    const vigentes = [Store.hoy(), Store.fechaLocal(ayer)];
    lista = lista.map((r) => (esYo(r) ? yo : {
      ...r,
      xpSemana: r.semana === Store.semanaISO() ? r.xpSemana : 0,
      racha: vigentes.includes(r.ultimoDia) ? r.racha : 0,
    }));
    const soloCurso = filtro.endsWith("-curso");
    const base = filtro.replace("-curso", "");
    if (soloCurso) lista = lista.filter((r) => r.curso.toLowerCase() === yo.curso.toLowerCase());
    const clave = base === "semana" ? "xpSemana" : base === "racha" ? "racha" : "xp";
    lista.sort((a, b) => b[clave] - a[clave] || b.xp - a.xp);
    const medalla = (i) => ["🥇", "🥈", "🥉"][i] || i + 1;
    const tab = (id, t) => `<a href="#/ranking/${id}${soloCurso ? "-curso" : ""}" class="tab ${base === id ? "activa" : ""}">${t}</a>`;
    const lig = liga(E.xp);
    const sigLiga = LIGAS[LIGAS.indexOf(lig) + 1];
    $app.querySelector(".principal").innerHTML = `
      <h1 class="titulo">Ranking</h1>
      <div class="tarjeta liga-cab">
        <span class="liga-ic">${lig.icono}</span>
        <div><b>Liga ${lig.nombre}</b><p>${sigLiga ? `Te faltan ${(sigLiga.min - E.xp).toLocaleString("es-CO")} XP para la Liga ${sigLiga.nombre} ${sigLiga.icono}` : "¡Estás en la liga más alta!"}</p></div>
      </div>
      <div class="tabs">${tab("semana", "Esta semana")}${tab("total", "XP total")}${tab("racha", "Racha")}</div>
      <label class="filtro"><input type="checkbox" id="soloCurso" ${soloCurso ? "checked" : ""}> Solo mi curso (${esc(yo.curso)})</label>
      <ol class="ranking">
        ${lista.slice(0, 50).map((r, i) => `<li class="${esYo(r) ? "yo" : ""} ${i < 3 ? "podio" : ""}">
          <span class="pos">${medalla(i)}</span><span class="av">${esc(r.avatar || "🙂")}</span>
          <span class="nom">${esc(r.nombre)}<small>${esc(r.curso)} · ${liga(r.xp).icono} ${liga(r.xp).nombre}</small></span>
          <span class="pts">${clave === "racha" ? "🔥 " + r.racha : r[clave].toLocaleString("es-CO") + " XP"}</span></li>`).join("")}
      </ol>
      <p class="nota">${store.modo === "firebase" ? "Ranking en vivo de todos los estudiantes de CESUM-Saber. La tabla semanal se reinicia cada lunes." : store.modo === "servidor" ? "Ranking compartido del servidor del colegio. La tabla semanal se reinicia cada lunes." : "Modo local: el ranking muestra los perfiles creados en este equipo. Usa el servidor para competir con todo tu curso."}</p>`;
    document.getElementById("soloCurso").onchange = (ev) => { location.hash = `#/ranking/${base}${ev.target.checked ? "-curso" : ""}`; };
  }

  // ---------- Vista: perfil ----------
  function vistaPerfil() {
    const tot = totalRespondidas();
    const okTot = Object.values(E.respuestas).reduce((s, r) => s + r.ok, 0);
    // precisión por área
    const porArea = B.areas.map((a) => {
      let ok = 0, n = 0;
      a.preguntas.forEach((q) => { const r = E.respuestas[q.id]; if (r) { ok += r.ok; n += r.n; } });
      return barraArea(a.id, ok, n);
    }).join("");
    // afirmaciones más débiles
    const afs = {};
    Object.entries(E.respuestas).forEach(([id, r]) => {
      const q = Q[id]; if (!q || !q.afirmacion) return;
      const k = q.area + "|" + q.afirmacion;
      afs[k] = afs[k] || { ok: 0, n: 0, area: q.area, t: q.afirmacion };
      afs[k].ok += r.ok; afs[k].n += r.n;
    });
    const debiles = Object.values(afs).filter((a) => a.n >= 2).sort((a, b) => a.ok / a.n - b.ok / b.n).slice(0, 4);
    // actividad últimos 14 días
    const dias = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return Store.fechaLocal(d); });
    const maxXp = Math.max(E.metaDiaria, ...dias.map((d) => (E.dias[d] ? E.dias[d].xp : 0)));
    pantalla("perfil", `
      <div class="perfil-cab tarjeta"><span class="perfil-av">${AVATAR()}</span>
        <div><h1>${esc(E.perfil.nombre)}</h1><p>Curso ${esc(E.perfil.curso)} · ${liga(E.xp).icono} Liga ${liga(E.xp).nombre}</p></div></div>
      <div class="stats">
        <div class="stat"><b>🔥 ${Store.rachaVigente(E)}</b><small>Racha actual</small></div>
        <div class="stat"><b>🏅 ${E.racha.mejor}</b><small>Mejor racha</small></div>
        <div class="stat"><b>⚡ ${E.xp.toLocaleString("es-CO")}</b><small>XP total</small></div>
        <div class="stat"><b>🎯 ${tot ? Math.round((okTot / tot) * 100) : 0} %</b><small>Precisión (${tot} resp.)</small></div>
      </div>
      <div class="tarjeta"><h3>Actividad de las últimas 2 semanas</h3>
        <div class="actividad">${dias.map((d) => { const x = E.dias[d] ? E.dias[d].xp : 0; return `<div class="act-col" title="${d}: ${x} XP"><i style="height:${(x / maxXp) * 100}%" class="${x >= E.metaDiaria ? "meta" : ""}"></i><small>${d.slice(8)}</small></div>`; }).join("")}</div>
        <p class="nota">Las barras doradas son días en que cumpliste la meta.</p></div>
      <div class="tarjeta"><h3>Precisión por área</h3>${porArea}</div>
      ${debiles.length ? `<div class="tarjeta"><h3>Para reforzar</h3><ul class="debiles">${debiles.map((d) => `<li>${meta(d.area).icono} ${esc(d.t)} <b>${Math.round((d.ok / d.n) * 100)} %</b></li>`).join("")}</ul></div>` : ""}
      <div class="tarjeta"><h3>Logros</h3><div class="logros">${LOGROS.map((l) => `<div class="logro ${E.logros[l.id] ? "ok" : ""}" title="${esc(l.desc)}"><span>${l.icono}</span><b>${esc(l.nombre)}</b><small>${esc(l.desc)}</small></div>`).join("")}</div></div>
      <div class="tarjeta"><h3>Ajustes</h3>
        <label class="ajuste">Meta diaria
          <select id="meta">${[[20, "Casual · 20 XP"], [30, "Normal · 30 XP"], [50, "Serio · 50 XP"], [80, "Intenso · 80 XP"]].map(([v, t]) => `<option value="${v}" ${E.metaDiaria === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="ajuste">Sonido <input type="checkbox" id="sonido" ${E.sonido ? "checked" : ""}></label>
        <button class="btn btn-sec" id="salirCuenta">Cerrar sesión</button>
      </div>
      <p class="fuente">Banco de preguntas: cuadernillos oficiales del ICFES (Saber 11.º), generado el ${esc(B.generado)}. ${B.areas.map((a) => `<a href="${esc(a.fuente)}" target="_blank" rel="noopener">${esc(a.nombre)}</a>`).join(" · ")}</p>`);
    document.getElementById("meta").onchange = (ev) => { E.metaDiaria = +ev.target.value; actualizarRacha(); guardar(); vistaPerfil(); };
    document.getElementById("sonido").onchange = (ev) => { E.sonido = ev.target.checked; guardar(); };
    document.getElementById("salirCuenta").onclick = async () => { await store.salir(); E = null; vistaEntrada(); };
  }

  // ---------- Router ----------
  function router() {
    if (!E) return vistaEntrada();
    if (S) return; // no interrumpir una sesión activa
    const r = location.hash.split("/")[1] || "aprender";
    ({ aprender: vistaAprender, repaso: vistaRepaso, simulacro: vistaSimulacro, ranking: vistaRanking, perfil: vistaPerfil }[r] || vistaAprender)();
  }

  // Teclado: 1-7 o A-G eligen, Enter comprueba/continúa
  document.addEventListener("keydown", (ev) => {
    if (!S || !S.actual || ev.target.matches("input,select,textarea")) return;
    const q = S.actual.q;
    let op = null;
    if (/^[1-7]$/.test(ev.key)) op = q.opciones[+ev.key - 1];
    else if (/^[a-gA-G]$/.test(ev.key)) op = ev.key.toUpperCase();
    if (op && q.opciones.includes(op)) seleccionar(op);
    if (ev.key === "Enter") { const b = document.getElementById("comprobar"); if (b && !b.disabled) b.click(); }
  });

  window.addEventListener("hashchange", router);
  setInterval(() => { if (E && !S) { const v = E.vidas; regenerarVidas(); if (v !== E.vidas) router(); } }, 60000);

  (async function inicio() {
    store = await Store.detectar();
    window.CESUM = { get store() { return store; }, get estado() { return E; } }; // útil para depurar
    E = await store.sesion();
    if (E) {
      // migraciones suaves
      const base = Store.estadoNuevo(E.perfil);
      Object.keys(base).forEach((k) => { if (E[k] === undefined) E[k] = base[k]; });
      revisarLogros();
    }
    router();
  })();
})();
