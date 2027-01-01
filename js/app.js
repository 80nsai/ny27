/* NY27 — guía web móvil. Sin frameworks ni compilación.
   Contenido: data/dia-1.json … data/dia-6.json. Estructura y textos: UX.md. Visual y movimiento: DESIGN.md.
   Datos del usuario (gastos y cambios de la lista): solo en el localStorage de este móvil, nunca en el repositorio.

   Tiempo: Open-Meteo (https://open-meteo.com), servicio gratuito sin clave ni tarjeta.
   Open-Meteo pide atribución (CC BY 4.0). Pendiente de decidir dónde mostrarla. */
(function () {
  'use strict';

  var DIAS = [1, 2, 3, 4, 5, 6];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var SECCIONES = [['lugares', 'Lugares'], ['comer', 'Comer'], ['tiendas', 'Tiendas'], ['cine', 'Cine'], ['wc', 'WC']];
  var PASOS = [['linea', 'Línea'], ['salida', 'Salida'], ['direccion', 'Dirección'], ['transbordos', 'Transbordos'], ['llegada', 'Llegada']];

  // Manhattan (ubicación fija; la app no usa la ubicación del móvil)
  var TIEMPO_URL = 'https://api.open-meteo.com/v1/forecast?latitude=40.7831&longitude=-73.9712' +
    '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min' +
    '&temperature_unit=celsius&timezone=America%2FNew_York&forecast_days=1';

  // Código del tiempo del servicio (WMO) -> icono de icons/. Dos nombres = [día, noche].
  // Sin icono propio (niebla, llovizna helada, lluvia helada) y códigos desconocidos: cloudy.svg
  var ICONO_TIEMPO = {
    0: ['day', 'night'], 1: ['day', 'night'],
    2: ['cloudy-day-1', 'cloudy-night-1'],
    3: 'cloudy',
    51: 'rainy-1', 53: 'rainy-1', 55: 'rainy-3',
    61: 'rainy-1', 63: 'rainy-3', 65: 'rainy-6',
    80: 'rainy-1', 81: 'rainy-3', 82: 'rainy-6',
    71: 'snowy-3', 73: 'snowy-5', 75: 'snowy-6', 77: 'snowy-3',
    85: 'snowy-3', 86: 'snowy-6',
    95: 'thunder', 96: 'thunder', 99: 'thunder'
  };
  function iconoTiempo(codigo, esDia) {
    var e = ICONO_TIEMPO[codigo];
    if (Array.isArray(e)) return e[esDia ? 0 : 1];
    return e || 'cloudy';
  }

  var REDUCIR = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var estado = {
    datos: {},            // n -> contenido del día (o null si no se pudo cargar)
    dia: 1,
    tiempo: { estado: 'cargando' },
    pantalla: null,       // 'dia' | 'zona' | 'transporte'
    inicioHecho: false,
    scrollDia: 0
  };

  var raiz = document.getElementById('app');

  /* ---------- Datos del usuario, solo en este móvil (localStorage) ---------- */
  // Gastos y cambios de la lista no viajan a GitHub ni a ningún servidor.
  var CLAVE_GASTOS = 'ny27-gastos-v1', CLAVE_LISTA = 'ny27-lista-v1';
  function leerLS(clave) {
    try { var v = JSON.parse(localStorage.getItem(clave) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; }
  }
  function escribirLS(clave, v) {
    try { localStorage.setItem(clave, JSON.stringify(v)); } catch (e) { /* sin almacenamiento: la app sigue funcionando */ }
  }
  var gastos = leerLS(CLAVE_GASTOS) || {};
  gastos.limites = gastos.limites || {};      // n -> límite del día en céntimos (ausente = sin límite)
  gastos.traspasos = gastos.traspasos || {};  // n -> céntimos que el día n pasa al día n+1 (solo si el autor lo decide)
  gastos.gastos = gastos.gastos || {};        // n -> [{ id, con, imp }]
  gastos.sig = gastos.sig || 0;
  var lista = leerLS(CLAVE_LISTA) || {};
  lista.zonas = lista.zonas || {};            // zona -> sección -> { orden, ocultos, edit, nuevos }
  lista.sig = lista.sig || 0;
  function guardarGastos() { escribirLS(CLAVE_GASTOS, gastos); }
  function guardarLista() { escribirLS(CLAVE_LISTA, lista); }

  var ed = nuevoEd();   // estado de la edición de lista (no se guarda)
  function nuevoEd() { return { on: false, exportTxt: null, descartar: false, foco: null, acceso: null }; }

  /* ---------- Utilidades ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function txt(v) { return (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).trim() : ''; }
  function elementos(a) { return Array.isArray(a) ? a.filter(function (e) { return e && txt(e.nombre); }) : []; }

  function parseFecha(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  function fechaLarga(iso) { var f = parseFecha(iso); return f ? f.d + ' de ' + MESES[f.m - 1] : ''; }
  function fechaCorta(iso) { var f = parseFecha(iso); return f ? String(f.d) : ''; }

  // Movimiento de entrada (DESIGN.md, sección 11). Con "reducir movimiento", sin animación.
  function cls(tipo) { return REDUCIR ? '' : ' anim-' + tipo; }
  function sty(ms) { return REDUCIR || !ms ? '' : ' style="--d:' + ms + 'ms"'; }
  function retrasoTarjeta(i, base) { return i < 6 ? base + i * 120 : base; }

  // Enlace a Google Maps: abre la ficha del sitio (nombre + dirección), no la ruta
  function mapsUrl(e) {
    var q = [txt(e.nombre), txt(e.direccion)].filter(Boolean).join(', ');
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  }

  /* ---------- Datos ---------- */
  // Formato plano: lista "zonas" en orden de visita, cada una con su campo "tramo" ("mañana", "tarde").
  // Se agrupa en tramos consecutivos para que la app trabaje siempre con "tramos".
  function agruparZonas(zonas) {
    var tramos = [], actual = null;
    zonas.forEach(function (z) {
      if (!z) return;
      var et = txt(z.tramo);
      et = et ? et.charAt(0).toUpperCase() + et.slice(1).toLowerCase() : '';
      if (!actual || (et && et !== actual.etiqueta)) {
        actual = { etiqueta: et, zonas: [] };
        tramos.push(actual);
      }
      actual.zonas.push(z);
    });
    return tramos;
  }

  function normalizar(d) {
    if (!d || typeof d !== 'object') return null;
    if (!Array.isArray(d.tramos) && Array.isArray(d.zonas)) d.tramos = agruparZonas(d.zonas);
    var k = 0;
    (Array.isArray(d.tramos) ? d.tramos : []).forEach(function (t) {
      (t && Array.isArray(t.zonas) ? t.zonas : []).forEach(function (z) {
        if (z) { k++; z._id = txt(z.id) || ('z' + k); }
      });
    });
    return d;
  }

  function cargarDia(n) {
    return fetch('data/dia-' + n + '.json', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) { throw new Error('http'); } return r.json(); })
      .then(function (d) { estado.datos[n] = normalizar(d); })
      .catch(function () { estado.datos[n] = null; });
  }

  function diaDeHoy() {
    var t = new Date();
    var p = function (x) { return (x < 10 ? '0' : '') + x; };
    var iso = t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
    for (var i = 0; i < DIAS.length; i++) {
      var d = estado.datos[DIAS[i]];
      if (d && d.fecha === iso) return DIAS[i];
    }
    return 1;
  }

  function zonasDelDia(n) {
    var d = estado.datos[n], out = [];
    if (!d || !Array.isArray(d.tramos)) return out;
    d.tramos.forEach(function (t) {
      (t && Array.isArray(t.zonas) ? t.zonas : []).forEach(function (z) { if (z && txt(z.nombre)) out.push(z); });
    });
    return out;
  }
  function buscarZona(n, id) {
    var zs = zonasDelDia(n);
    for (var i = 0; i < zs.length; i++) { if (zs[i]._id === id) return zs[i]; }
    return null;
  }

  /* ---------- Tiempo ---------- */
  function pedirTiempo() {
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var corte = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    fetch(TIEMPO_URL, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) { throw new Error('http'); } return r.json(); })
      .then(function (j) {
        var t = j && j.current && j.current.temperature_2m;
        var mx = j && j.daily && j.daily.temperature_2m_max && j.daily.temperature_2m_max[0];
        var mn = j && j.daily && j.daily.temperature_2m_min && j.daily.temperature_2m_min[0];
        [t, mx, mn].forEach(function (v) { if (typeof v !== 'number' || !isFinite(v)) { throw new Error('datos'); } });
        var codigo = j.current.weather_code;
        var esDia = j.current.is_day !== 0;
        estado.tiempo = { estado: 'ok', actual: Math.round(t), max: Math.round(mx), min: Math.round(mn), icono: iconoTiempo(codigo, esDia) };
      })
      .catch(function () { estado.tiempo = { estado: 'error' }; })
      .then(function () { clearTimeout(corte); pintarTiempo(); });
  }

  function pintarTiempo() {
    var temp = document.getElementById('t-actual');
    var pil = document.getElementById('t-pildora');
    if (!temp || !pil) return;
    var t = estado.tiempo;
    if (t.estado === 'ok') {
      temp.textContent = t.actual + '°';
      temp.hidden = false;
      pil.innerHTML = '<img src="icons/weather/' + t.icono + '.svg" alt="" width="24" height="24"><span>Máx. ' + t.max + '°</span><span aria-hidden="true">·</span><span>Mín. ' + t.min + '°</span>';
      pil.hidden = false;
    } else if (t.estado === 'error') {
      temp.hidden = true;
      pil.innerHTML = '<span>Sin datos</span>';
      pil.hidden = false;
    } else {
      temp.hidden = true;
      pil.hidden = true;
    }
  }

  /* ---------- Iconos en línea (edición y gastos) ---------- */
  function svgI(p) { return '<svg class="isvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }
  var IC = {
    chevron: svgI('<path d="M9 6l6 6-6 6"/>'),
    cruz: svgI('<path d="M6 6l12 12M18 6L6 18"/>'),
    editar: svgI('<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12.4 14.6a2 2 0 0 1-.9.5l-2.9.8a.5.5 0 0 1-.6-.6l.8-2.9a2 2 0 0 1 .5-.9z"/>'),
    ok: svgI('<path d="M20 6L9 17l-5-5"/>'),
    ajustes: svgI('<path d="M10 5H3M12 19H3M14 3v4M16 17v4M21 12h-9M21 19h-5M21 5h-7M8 10v4M8 12H3"/>'),
    papelera: svgI('<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>'),
    mas: svgI('<path d="M5 12h14M12 5v14"/>'),
    grip: '<svg class="isvg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>'
  };

  /* ---------- Gastos (importes en céntimos, enteros) ---------- */
  function dolares(c) {
    var v = c / 100;
    return v.toLocaleString('es-ES', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }) + ' $';
  }
  function totalDia(n) { return (gastos.gastos[n] || []).reduce(function (a, g) { return a + g.imp; }, 0); }
  function totalViaje() { return DIAS.reduce(function (a, n) { return a + totalDia(n); }, 0); }
  function aCentimos(t) {
    t = String(t).trim().replace(/\s/g, '').replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
    var c = Math.round(parseFloat(t) * 100);
    return c > 0 && c <= 10000000 ? c : null;
  }
  // Límite de cada día: el suyo, menos lo que pasa al día siguiente, más lo que recibe del anterior
  function entra(d) { return d > 1 && gastos.limites[d - 1] ? (gastos.traspasos[d - 1] || 0) : 0; }
  function sale(d) { return gastos.limites[d] ? (gastos.traspasos[d] || 0) : 0; }
  function limiteDia(d) {
    var base = gastos.limites[d];
    return base ? Math.max(0, base - sale(d) + entra(d)) : null;
  }
  // Estado del día frente al límite: importes, texto, clase y porcentaje de la barra
  function medida(n) {
    var gastado = totalDia(n), lim = limiteDia(n);
    if (lim === null) return { gastado: gastado, lim: null, pct: 0, sobre: false, msg: '' };
    var dif = lim - gastado;
    return {
      gastado: gastado, lim: lim, sobre: dif < 0,
      pct: lim > 0 ? Math.min(100, Math.round(gastado / lim * 100)) : 100,
      msg: dif > 0 ? 'Te quedan ' + dolares(dif) : dif < 0 ? 'Te has pasado ' + dolares(-dif) : 'Has llegado justo al límite'
    };
  }
  function htmlBarra(m) {
    if (m.lim === null) return '';
    return '<div class="barra' + (m.sobre ? ' sobre' : '') + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + m.pct + '"><i style="width:' + m.pct + '%"></i></div>';
  }
  function htmlResumenGasto(n, retraso) {
    var m = medida(n);
    return '<button type="button" class="resumen' + cls('sube') + '"' + sty(retraso) + ' data-gastos="1">' +
      '<span class="resumen-fila"><span class="resumen-cat">Gasto del día</span>' + IC.chevron + '</span>' +
      '<span class="resumen-linea">' + dolares(m.gastado) + (m.lim !== null ? ' <small>de ' + dolares(m.lim) + '</small>' : '') + '</span>' +
      htmlBarra(m) +
      (m.msg ? '<span class="resumen-msg' + (m.sobre ? ' sobre' : '') + '">' + m.msg + '</span>' : '') +
      '</button>';
  }

  /* ---------- Lista: datos del JSON + cambios del móvil ---------- */
  // Cada elemento se identifica por su "id" (si el JSON lo trae) o por su nombre. No por su posición:
  // así los cambios hechos en el móvil siguen en su sitio aunque se reordene o se amplíe un JSON.
  function slug(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function clave(v) { return String(v).replace(/[|~+]/g, '-'); }
  function zkey(n, z) { return n + ':' + clave(txt(z.id) || slug(z.nombre)); }
  function itemsBase(z, sec) {
    var vistos = {};
    return elementos(z[sec]).map(function (e) {
      var k = clave(txt(e.id) || slug(e.nombre) || 'x');
      vistos[k] = (vistos[k] || 0) + 1;
      if (vistos[k] > 1) k += '~' + vistos[k];
      var o = { nombre: txt(e.nombre), direccion: txt(e.direccion), descripcion: txt(e.descripcion) };
      return { id: k, nombre: o.nombre, direccion: o.direccion, descripcion: o.descripcion, base: true, orig: o };
    });
  }
  function cambiosDe(zk, sec, crear) {
    var c = lista.zonas;
    if (!c[zk]) { if (!crear) return null; c[zk] = {}; }
    if (!c[zk][sec]) { if (!crear) return null; c[zk][sec] = { orden: [], ocultos: [], edit: {}, nuevos: [] }; }
    return c[zk][sec];
  }
  function vacioC(x) { return !(x.orden.length || x.ocultos.length || x.nuevos.length || Object.keys(x.edit).length); }
  function tieneCambios(zk) {
    var c = lista.zonas[zk];
    return !!c && Object.keys(c).some(function (k) { return !vacioC(c[k]); });
  }
  function itemsZona(z, zk, sec) {
    var c = cambiosDe(zk, sec, false) || { orden: [], ocultos: [], edit: {}, nuevos: [] };
    var todos = itemsBase(z, sec).concat(c.nuevos.filter(function (n) { return ed.on || txt(n.nombre); }).map(function (n) {
      return { id: n.id, nombre: n.nombre, direccion: n.direccion, descripcion: n.descripcion, nuevo: true };
    }));
    todos.forEach(function (e) {
      var m = c.edit[e.id];
      if (m && e.base) {
        e.nombre = m.nombre; e.direccion = m.direccion; e.descripcion = m.descripcion;
        e.editado = m.nombre !== e.orig.nombre || m.direccion !== e.orig.direccion || m.descripcion !== e.orig.descripcion;
      }
    });
    var vis = todos.filter(function (e) { return c.ocultos.indexOf(e.id) < 0; });
    var ocultos = todos.filter(function (e) { return c.ocultos.indexOf(e.id) >= 0; });
    if (c.orden.length) {   // los ids de "orden" que ya no existen se ignoran
      vis = vis.map(function (e, k) { var p = c.orden.indexOf(e.id); return { e: e, p: p < 0 ? 1000 + k : p }; })
        .sort(function (a, b) { return a.p - b.p; }).map(function (x) { return x.e; });
    }
    return { vis: vis, ocultos: ocultos };
  }
  // Al salir de la edición: descarta filas nuevas vacías y ediciones sin nombre
  function limpiar(zk) {
    var c = lista.zonas[zk];
    if (!c) return;
    Object.keys(c).forEach(function (sec) {
      var x = c[sec];
      x.nuevos = x.nuevos.filter(function (n) { return txt(n.nombre); });
      x.nuevos.forEach(function (n) { n.nombre = n.nombre.trim(); n.direccion = n.direccion.trim(); n.descripcion = n.descripcion.trim(); });
      var vivos = x.nuevos.map(function (n) { return n.id; });
      x.orden = x.orden.filter(function (id) { return id.charAt(0) !== '+' || vivos.indexOf(id) >= 0; });
      Object.keys(x.edit).forEach(function (id) {
        var m = x.edit[id];
        if (!txt(m.nombre)) delete x.edit[id];
        else { m.nombre = m.nombre.trim(); m.direccion = m.direccion.trim(); m.descripcion = m.descripcion.trim(); }
      });
      if (vacioC(x)) delete c[sec];
    });
    if (!Object.keys(c).length) delete lista.zonas[zk];
    guardarLista();
  }
  // Texto con los cambios de todas las zonas, para pasarlos al JSON desde el ordenador
  function construirExport() {
    var out = [];
    DIAS.forEach(function (n) {
      zonasDelDia(n).forEach(function (z) {
        var zk = zkey(n, z);
        SECCIONES.forEach(function (s) {
          var c = cambiosDe(zk, s[0], false);
          if (!c || vacioC(c)) return;
          var l = itemsZona(z, zk, s[0]), it = { dia: n, zona: z.nombre, seccion: s[1] };
          var nu = c.nuevos.filter(function (x) { return txt(x.nombre); });
          if (nu.length) it.anadir = nu.map(function (x) { return { nombre: x.nombre, direccion: x.direccion, descripcion: x.descripcion }; });
          var edt = l.vis.concat(l.ocultos).filter(function (e) { return e.base && e.editado; });
          if (edt.length) it.editar = edt.map(function (e) { return { antes: e.orig.nombre, nombre: e.nombre, direccion: e.direccion, descripcion: e.descripcion }; });
          var oc = l.ocultos.filter(function (e) { return e.base; });
          if (oc.length) it.ocultar = oc.map(function (e) { return e.orig.nombre; });
          var natural = itemsBase(z, s[0]).map(function (e) { return e.id; }).concat(nu.map(function (x) { return x.id; }))
            .filter(function (id) { return c.ocultos.indexOf(id) < 0; }).join();
          var actual = l.vis.filter(function (e) { return e.base || txt(e.nombre); }).map(function (e) { return e.id; }).join();
          if (c.orden.length && actual !== natural) it.orden = l.vis.filter(function (e) { return e.base || txt(e.nombre); }).map(function (e) { return e.nombre; });
          if (Object.keys(it).length > 3) out.push(it);
        });
      });
    });
    return out.length ? JSON.stringify({ cambios: out }, null, 2) : 'Sin cambios que exportar.';
  }
  // Las cajas de texto crecen con su contenido para que los textos largos se vean enteros
  function ajustar(ambito) {
    Array.prototype.forEach.call(ambito.querySelectorAll('textarea.ed-campo'), function (t) {
      if (!t.offsetParent) return;
      t.style.height = 'auto'; t.style.height = Math.max(44, t.scrollHeight + 4) + 'px';
    });
  }

  /* ---------- Pantalla Día ---------- */
  function htmlTabs() {
    return DIAS.map(function (n) {
      var d = estado.datos[n], f = d && d.fecha, sel = n === estado.dia;
      return '<button type="button" class="tab" role="tab" data-dia="' + n + '" aria-selected="' + sel + '"' +
        ' aria-label="Día ' + n + (f ? ', ' + esc(fechaLarga(f)) : '') + '">' +
        '<span class="tab-fecha">' + (esc(fechaCorta(f)) || '&nbsp;') + '</span>' +
        '<span class="tab-num">' + n + '</span></button>';
    }).join('');
  }

  function htmlTransTarjeta(tr, retraso) {
    var min = txt(tr.minutos);
    return '<button type="button" class="tarjeta-trans' + cls('sube') + '"' + sty(retraso) + ' data-ir="transporte">' +
      '<span class="ic ic-tren"></span>' +
      '<span class="trans-texto"><span class="trans-titulo">Cómo llegar</span>' +
      (min ? '<span class="trans-sub">' + esc(min) + ' min</span>' : '') + '</span>' +
      '<span class="ic ic-chevron"></span></button>';
  }

  function htmlZonaTarjeta(z, retraso) {
    return '<button type="button" class="tarjeta-zona' + cls('sube') + '"' + sty(retraso) + ' data-zona="' + esc(z._id) + '">' +
      '<span class="zona-nombre">' + esc(z.nombre) + '</span>' +
      '<span class="zona-flecha"><span class="ic ic-flecha"></span></span></button>';
  }

  function tieneTransporte(tr) {
    if (!tr || typeof tr !== 'object') return false;
    return ['minutos', 'linea', 'salida', 'direccion', 'transbordos', 'llegada'].some(function (k) { return txt(tr[k]) !== ''; });
  }

  function htmlRuta(n, base) {
    var d = estado.datos[n];
    if (!d) return '';
    var modulos = [];
    (Array.isArray(d.tramos) ? d.tramos : []).forEach(function (t) {
      if (!t) return;
      var items = [];
      (Array.isArray(t.zonas) ? t.zonas : []).forEach(function (z) {
        if (z && txt(z.nombre)) items.push({ tipo: 'zona', z: z });
      });
      modulos.push({ etiqueta: txt(t.etiqueta), items: items });
    });
    // Cómo llegar es el primer paso de la ruta (dentro del primer módulo)
    if (tieneTransporte(d.transporte)) {
      if (!modulos.length) modulos.push({ etiqueta: '', items: [] });
      modulos[0].items.unshift({ tipo: 'trans', tr: d.transporte });
    }
    var html = '', i = 0;
    modulos.forEach(function (m) {
      if (!m.items.length) return;
      var tarjetas = '', primero = null;
      m.items.forEach(function (it) {
        var r = retrasoTarjeta(i++, base);
        if (primero === null) primero = r;
        tarjetas += it.tipo === 'trans' ? htmlTransTarjeta(it.tr, r) : htmlZonaTarjeta(it.z, r);
      });
      html += '<section class="modulo">' +
        (m.etiqueta ? '<p class="etiqueta' + cls('sube') + '"' + sty(primero) + '>' + esc(m.etiqueta) + '</p>' : '') +
        tarjetas + '</section>';
    });
    estado.nTarj = i;   // nº de tarjetas de la ruta: la tarjeta de gasto entra detrás
    return html;
  }

  function renderDia(completa) {
    var n = estado.dia, d = estado.datos[n];
    document.documentElement.className = 'pantalla-dia';
    estado.pantalla = 'dia';
    var base = completa ? 600 : 0;
    raiz.innerHTML =
      '<main class="pantalla">' +
      '<img class="dia-hero" src="img/cabecera.png" alt="" width="393" height="218" draggable="false">' +
      '<header class="dia-cab' + (completa ? cls('funde') : '') + '">' +
        '<div class="dia-cab-texto"><p class="d-xl">NY27</p><p class="d-xl" id="t-actual" hidden></p></div>' +
        '<div class="pildora" id="t-pildora" hidden></div>' +
      '</header>' +
      '<div class="dia-cuerpo">' +
        '<div' + (completa ? ' class="' + cls('sube').trim() + '"' + sty(300) : '') + '>' +
          '<nav class="tabs" role="tablist" aria-label="Días">' + htmlTabs() + '</nav>' +
          '<p class="fecha-dia" id="fecha-dia">' + esc(d ? fechaLarga(d.fecha) : '') + '</p>' +
        '</div>' +
        '<div class="ruta" id="ruta">' + htmlRuta(n, base) + '</div>' +
        '<div id="resumen-gasto">' + htmlResumenGasto(n, retrasoTarjeta(estado.nTarj || 0, base)) + '</div>' +
      '</div></main>';
    pintarTiempo();
  }

  // Cambio de tab: solo se animan las tarjetas del nuevo día
  function cambiarDia(n) {
    if (n === estado.dia) return;
    estado.dia = n;
    history.replaceState(history.state, '', '#/dia/' + n);
    var d = estado.datos[n];
    Array.prototype.forEach.call(raiz.querySelectorAll('.tab'), function (b) {
      b.setAttribute('aria-selected', String(+b.getAttribute('data-dia') === n));
    });
    document.getElementById('fecha-dia').textContent = d ? fechaLarga(d.fecha) : '';
    document.getElementById('ruta').innerHTML = htmlRuta(n, 0);
    document.getElementById('resumen-gasto').innerHTML = htmlResumenGasto(n, retrasoTarjeta(estado.nTarj || 0, 0));
  }

  /* ---------- Pantalla Zona ---------- */
  function htmlVolver() {
    return '<button type="button" class="volver" data-volver><span class="ic ic-volver"></span><span>Volver</span></button>';
  }

  function elementoEdicion(sec, e) {
    var ref = sec + '|' + e.id, abierto = !e.direccion;   // la dirección se muestra abierta si está vacía
    function campo(c, ph, v, extra) {
      return '<textarea class="ed-campo' + (c === 'descripcion' ? ' ed-desc' : '') + '" rows="1" data-campo="' + c + '" data-ref="' + esc(ref) + '" autocomplete="off" maxlength="' +
        (c === 'nombre' ? 80 : c === 'direccion' ? 120 : 160) + '" placeholder="' + ph + '" aria-label="' + ph + '"' + (extra || '') + '>' + esc(v) + '</textarea>';
    }
    return '<li class="ed-li" data-id="' + esc(e.id) + '"><div class="elemento ed' + (abierto ? ' abierto' : '') + '">' +
      '<div class="fila-ed"><button type="button" class="grip" data-grip="' + esc(ref) + '" aria-label="Mover ' + esc(e.nombre) + '">' + IC.grip + '</button>' +
      campo('nombre', 'Nombre', e.nombre, ' data-idinput="' + esc(e.id) + '"') +
      '<button type="button" class="circ" data-detalle="1" aria-expanded="' + abierto + '" aria-label="Dirección">' + IC.ajustes + '</button>' +
      '<button type="button" class="circ peligro" data-borrarel="' + esc(ref) + '" aria-label="' + (e.nuevo ? 'Borrar' : 'Ocultar') + ' ' + esc(e.nombre) + '">' + IC.papelera + '</button></div>' +
      campo('descripcion', 'Descripción (opcional)', e.descripcion) +
      '<p class="res-el"' + (e.direccion ? '' : ' hidden') + '>' + esc(e.direccion) + '</p>' +
      '<div class="detalle">' + campo('direccion', 'Dirección (para Maps)', e.direccion) + '</div></div></li>';
  }

  function renderZona(n, id, conservar) {
    var z = buscarZona(n, id);
    if (!z) { irDiaSinHistorial(); return; }
    var zk = zkey(n, z), y = window.pageYOffset;
    document.documentElement.className = 'pantalla-clara';
    estado.pantalla = 'zona';
    estado.zonaAct = { n: n, id: id, zk: zk };

    var secciones = SECCIONES.map(function (s) { return { key: s[0], nombre: s[1], it: itemsZona(z, zk, s[0]) }; })
      .filter(function (s) { return ed.on || s.it.vis.length; });
    var act = ed.acceso && secciones.some(function (s) { return s.key === ed.acceso; }) ? ed.acceso : (secciones[0] && secciones[0].key);

    var accesos = secciones.map(function (s) {
      return '<button type="button" class="acceso" data-acceso="' + s.key + '" aria-pressed="' + (s.key === act) + '">' + s.nombre + '</button>';
    }).join('');

    var animar = !REDUCIR && !conservar, fila = 0;
    var cuerpo = secciones.map(function (s) {
      var lis = s.it.vis.map(function (e) {
        if (ed.on) return elementoEdicion(s.key, e);
        var desc = txt(e.descripcion);
        return '<li' + (animar ? ' class="anim-sube"' : '') + (animar ? sty(retrasoTarjeta(fila++, 0)) : '') + '>' +
          '<a class="elemento" href="' + esc(mapsUrl(e)) + '" target="_blank" rel="noopener">' +
          '<span class="elemento-texto"><span class="elemento-nombre">' + esc(e.nombre) + '</span>' +
          (desc ? '<span class="elemento-desc" style="display:block">' + esc(desc) + '</span>' : '') + '</span>' +
          '<span class="ic ic-pin"></span></a></li>';
      }).join('');
      var h = '<section class="seccion" id="sec-' + s.key + '">' +
        '<h2 class="seccion-titulo"><span class="ic ic-sec ic-' + s.key + '"></span>' + s.nombre + '</h2>';
      h += lis ? '<ul class="lista" data-sec="' + s.key + '">' + lis + '</ul>' : '<p class="sin-el">Sin elementos</p>';
      if (ed.on) {
        h += '<button type="button" class="anadir-el" data-nuevo="' + s.key + '">' + IC.mas + 'Añadir a ' + s.nombre + '</button>';
        if (s.it.ocultos.length) {
          h += '<div class="ocultos"><p class="oc-tit">Ocultos (' + s.it.ocultos.length + ')</p>' + s.it.ocultos.map(function (e) {
            return '<div class="oculto"><span>' + esc(e.nombre) + '</span><button type="button" class="enlace" data-restaurar="' + esc(s.key + '|' + e.id) + '">Restaurar</button></div>';
          }).join('') + '</div>';
        }
      }
      return h + '</section>';
    }).join('');

    raiz.innerHTML =
      '<main class="pantalla pantalla-interior">' +
      '<div class="fila-sup">' + htmlVolver() +
        '<button type="button" class="icono-ed" data-editando="1" aria-pressed="' + ed.on + '" aria-label="' + (ed.on ? 'Terminar edición' : 'Editar lista') + '">' + (ed.on ? IC.ok : IC.editar) + '</button></div>' +
      '<header class="zona-cab"><h1>' + esc(z.nombre) + '</h1>' +
        (txt(z.descripcion) ? '<p>' + esc(z.descripcion) + '</p>' : '') + '</header>' +
      (secciones.length ? '<nav class="accesos" aria-label="Secciones de la zona">' + accesos + '</nav>' : '') +
      (secciones.length ? '<div class="secciones">' + cuerpo + '</div>' : '') +
      (ed.on ? '<section class="fin-z"><h2 class="seccion-titulo">Mis cambios</h2>' +
        '<p class="nota-p">Se guardan solo en este móvil. Exporta los de todas las zonas para pasarlos a la lista.</p>' +
        '<button type="button" class="boton secundario" data-exportar="1">Exportar mis cambios</button>' +
        (ed.exportTxt !== null ? '<textarea id="exp" class="exp" readonly rows="8" aria-label="Cambios exportados">' + esc(ed.exportTxt) + '</textarea><button type="button" class="boton" data-copiar="1">Copiar</button><p class="nota-p" id="exp-msg"></p>' : '') +
        (tieneCambios(zk) ? '<button type="button" class="enlace" data-descartar="1">' + (ed.descartar ? '¿Seguro? Toca otra vez para descartar' : 'Descartar cambios de esta zona') + '</button>' : '') +
        '</section>' : '') +
      '</main>';
    ajustar(raiz);
    window.scrollTo(0, conservar ? y : 0);
    if (ed.foco) {
      var f = ed.foco.slice(0, 2) === 'g:' ? raiz.querySelector('[data-grip$="|' + ed.foco.slice(2) + '"]') : raiz.querySelector('[data-idinput="' + ed.foco + '"]');
      ed.foco = null; if (f) f.focus();
    }
  }

  function moverElemento(za, sec, id, dir) {
    var z = buscarZona(za.n, za.id);
    var ids = itemsZona(z, za.zk, sec).vis.map(function (x) { return x.id; }), k = ids.indexOf(id), k2 = k + dir;
    if (k < 0 || k2 < 0 || k2 >= ids.length) return false;
    var t = ids[k]; ids[k] = ids[k2]; ids[k2] = t;
    cambiosDe(za.zk, sec, true).orden = ids; guardarLista();
    return true;
  }

  // Acciones de la edición de lista. Devuelve true si el botón era de la edición.
  function accionEdicion(b) {
    var d = b.dataset, za = estado.zonaAct, p, c;
    if (!za) return false;
    if (!d.descartar) ed.descartar = false;
    if (d.editando !== undefined) {
      if (ed.on) limpiar(za.zk);
      ed.on = !ed.on; ed.exportTxt = null; renderZona(za.n, za.id, true); return true;
    }
    if (d.nuevo) {
      c = cambiosDe(za.zk, d.nuevo, true);
      var id = '+' + (++lista.sig);
      c.nuevos.push({ id: id, nombre: '', direccion: '', descripcion: '' });
      ed.foco = id; guardarLista(); renderZona(za.n, za.id, true); return true;
    }
    if (d.detalle) {
      var caja = b.closest('.elemento'), ab = caja.classList.toggle('abierto');
      b.setAttribute('aria-expanded', String(ab));
      if (ab) ajustar(caja);
      else {
        var rs = caja.querySelector('.res-el'), tx = caja.querySelector('[data-campo="direccion"]').value.trim();
        rs.textContent = tx; rs.hidden = !tx;
      }
      return true;
    }
    if (d.borrarel) {
      p = d.borrarel.split('|'); c = cambiosDe(za.zk, p[0], true);
      if (p[1].charAt(0) === '+') {
        c.nuevos = c.nuevos.filter(function (x) { return x.id !== p[1]; });
        c.orden = c.orden.filter(function (x) { return x !== p[1]; });
      } else if (c.ocultos.indexOf(p[1]) < 0) c.ocultos.push(p[1]);
      guardarLista(); renderZona(za.n, za.id, true); return true;
    }
    if (d.restaurar) {
      p = d.restaurar.split('|'); c = cambiosDe(za.zk, p[0], true);
      c.ocultos = c.ocultos.filter(function (x) { return x !== p[1]; });
      guardarLista(); renderZona(za.n, za.id, true); return true;
    }
    if (d.exportar) {
      limpiar(za.zk); ed.exportTxt = construirExport(); renderZona(za.n, za.id, true);
      var ta = document.getElementById('exp'); if (ta) ta.scrollIntoView({ block: 'center' });
      return true;
    }
    if (d.copiar) {
      var ta2 = document.getElementById('exp'), msg = document.getElementById('exp-msg');
      var manual = function () {
        try { ta2.focus(); ta2.select(); msg.textContent = document.execCommand('copy') ? 'Copiado.' : 'Selecciona el texto y cópialo.'; }
        catch (x) { msg.textContent = 'Selecciona el texto y cópialo.'; }
      };
      try { navigator.clipboard.writeText(ed.exportTxt).then(function () { msg.textContent = 'Copiado.'; }, manual); } catch (x) { manual(); }
      return true;
    }
    if (d.descartar) {
      if (!ed.descartar) { ed.descartar = true; renderZona(za.n, za.id, true); }
      else { delete lista.zonas[za.zk]; ed.descartar = false; ed.exportTxt = null; guardarLista(); renderZona(za.n, za.id, true); }
      return true;
    }
    return false;
  }

  /* ---------- Pantalla Gastos ---------- */
  function renderGastos(n) {
    document.documentElement.className = 'pantalla-clara';
    estado.pantalla = 'gastos';
    var d = estado.datos[n], f = d && d.fecha, lim = gastos.limites[n];
    raiz.innerHTML =
      '<main class="pantalla pantalla-interior">' +
      htmlVolver() +
      '<header class="g-cab"><span class="g-ovalo" role="img" aria-label="Día ' + n + (f ? ', ' + esc(fechaLarga(f)) : '') + '"><span class="tab-fecha">' + (esc(fechaCorta(f)) || '&nbsp;') + '</span><span class="tab-num">' + n + '</span></span><h1>Gastos</h1></header>' +
      '<section class="hero' + cls('sube') + '"><div class="hero-cab"><p class="cat">Gastado este día</p><button type="button" class="editar" data-editar="1">' + (lim ? 'Editar límite' : 'Poner límite') + '</button></div><div id="g-resumen"></div><div id="g-traspaso"></div></section>' +
      '<section><h2 class="titulo-sec">Añadir gasto</h2>' +
        '<label class="campo" for="importe"><input id="importe" inputmode="decimal" autocomplete="off" placeholder="Importe" aria-label="Importe en dólares"><span>$</span></label>' +
        '<label class="campo" for="concepto"><input id="concepto" autocomplete="off" maxlength="60" placeholder="Concepto (opcional)" aria-label="Concepto"></label>' +
        '<p class="error" id="error" hidden></p>' +
        '<button type="button" class="boton" id="anadir">Añadir</button></section>' +
      '<section><h2 class="titulo-sec">Gastos del día</h2><div id="g-lista"></div></section>' +
      '<section><h2 class="titulo-sec">Total del viaje</h2><div id="g-viaje"></div></section>' +
      '<section id="sec-limite"><h2 class="titulo-sec">Límite de este día</h2>' +
        '<label class="campo" for="limite"><input id="limite" inputmode="decimal" autocomplete="off" placeholder="Sin límite" value="' + (lim ? esc(String(lim / 100).replace('.', ',')) : '') + '" aria-label="Límite de este día en dólares"><span>$</span></label>' +
        '<p class="ayuda">Solo para este día. Déjalo vacío para no poner límite.</p></section>' +
      '</main>';
    pintarGastos();
  }

  // Zonas que cambian al añadir, borrar o cambiar el límite (no se toca el campo con el foco)
  function pintarGastos() {
    var n = estado.dia, m = medida(n);
    var eb = raiz.querySelector('.editar'); if (eb) eb.textContent = gastos.limites[n] ? 'Editar límite' : 'Poner límite';
    document.getElementById('g-resumen').innerHTML =
      '<p class="cifra">' + dolares(m.gastado) + (m.lim !== null ? ' <small>de ' + dolares(m.lim) + '</small>' : '') + '</p>' +
      htmlBarra(m) +
      '<p class="resumen-msg' + (m.sobre ? ' sobre' : '') + '" style="margin-top:12px">' + (m.msg || 'Sin límite diario') + '</p>';

    var n1 = n + 1, ent = entra(n), sal = sale(n), t = '';
    if (m.lim !== null && ent) t += '<p class="traspaso">+ ' + dolares(ent) + ' traspasados del Día ' + (n - 1) + '</p>';
    if (m.lim !== null && sal) t += '<p class="traspaso">− ' + dolares(sal) + ' traspasados al Día ' + n1 + '<button type="button" class="enlace" data-deshacer="1">Deshacer</button></p>';
    var resto = m.lim === null ? 0 : m.lim - m.gastado;
    if (n < 6 && resto > 0 && limiteDia(n1) !== null) t += '<button type="button" class="boton secundario" data-traspasar="1">Sumar ' + dolares(resto) + ' al Día ' + n1 + '</button>';
    document.getElementById('g-traspaso').innerHTML = t;

    var gs = gastos.gastos[n] || [];
    document.getElementById('g-lista').innerHTML = gs.length
      ? '<ul class="g-lista">' + gs.slice().reverse().map(function (g) {
          return '<li class="gasto"><span class="gasto-con' + (g.con ? '' : ' vacio') + '">' + (g.con ? esc(g.con) : 'Sin concepto') + '</span><span class="gasto-imp">' + dolares(g.imp) + '</span>' +
            '<button type="button" class="borrar" data-borrar="' + g.id + '" aria-label="Borrar gasto ' + esc(g.con || 'sin concepto') + '">' + IC.cruz + '</button></li>';
        }).join('') + '</ul>'
      : '<p class="vacia">Aún no hay gastos este día.</p>';

    document.getElementById('g-viaje').innerHTML =
      DIAS.map(function (d) {
        var dm = medida(d);
        return '<div class="dias-fila' + (dm.sobre ? ' sobre' : '') + '"><b>Día ' + d + '</b>' + (d === n ? '<span class="actual">Este día</span>' : '') + '<span>' + dolares(dm.gastado) + '</span></div>';
      }).join('') +
      '<div class="total-fila"><b>Total</b><b>' + dolares(totalViaje()) + '</b></div>';
  }

  function anadirGasto() {
    var inp = document.getElementById('importe'), con = document.getElementById('concepto'), err = document.getElementById('error');
    var c = aCentimos(inp.value);
    if (c === null) {
      err.textContent = 'Escribe un importe mayor que 0, con hasta 2 decimales.';
      err.hidden = false; inp.focus(); return;
    }
    err.hidden = true;
    var n = estado.dia;
    (gastos.gastos[n] = gastos.gastos[n] || []).push({ id: ++gastos.sig, con: con.value.trim(), imp: c });
    inp.value = ''; con.value = '';
    guardarGastos(); pintarGastos(); inp.focus();
  }

  function accionGastos(b) {
    var n = estado.dia;
    if (b.dataset.borrar) {
      var id = +b.dataset.borrar;
      gastos.gastos[n] = (gastos.gastos[n] || []).filter(function (g) { return g.id !== id; });
      guardarGastos(); pintarGastos(); return true;
    }
    if (b.dataset.traspasar) {
      var resto = limiteDia(n) - totalDia(n);
      if (resto > 0) { gastos.traspasos[n] = (gastos.traspasos[n] || 0) + resto; guardarGastos(); pintarGastos(); }
      return true;
    }
    if (b.dataset.deshacer) { delete gastos.traspasos[n]; guardarGastos(); pintarGastos(); return true; }
    if (b.dataset.editar) { document.getElementById('sec-limite').scrollIntoView({ block: 'center' }); return true; }
    if (b.id === 'anadir') { anadirGasto(); return true; }
    return false;
  }

  /* ---------- Pantalla Cómo llegar ---------- */
  function renderTransporte(n) {
    var d = estado.datos[n];
    if (!d || !tieneTransporte(d.transporte)) { irDiaSinHistorial(); return; }
    var tr = d.transporte;
    var zs = zonasDelDia(n);
    var destino = zs.length ? zs[0].nombre : '';
    document.documentElement.className = 'pantalla-clara';
    estado.pantalla = 'transporte';

    var pasos = PASOS.filter(function (p) { return txt(tr[p[0]]) !== ''; });
    var html = pasos.map(function (p, i) {
      var k = p[0], v = esc(txt(tr[k]));
      var cuerpo;
      if (k === 'linea') {
        cuerpo = '<div class="paso-tarjeta paso-linea"><span class="paso-cat">' + p[1] + '</span><span class="linea-circulo">' + v + '</span></div>';
      } else {
        var grande = (k === 'transbordos' || k === 'llegada');
        cuerpo = '<div class="paso-tarjeta"><span class="paso-cat">' + p[1] + '</span><span class="paso-valor' + (grande ? ' h4' : '') + '">' + v + '</span></div>';
      }
      return '<div class="paso' + cls('sube') + '"' + sty(retrasoTarjeta(i, 0)) + '>' + (i > 0 ? '<div class="conector"></div>' : '') + cuerpo + '</div>';
    }).join('');

    raiz.innerHTML =
      '<main class="pantalla pantalla-interior">' +
      htmlVolver() +
      '<header class="trans-cab"><div class="trans-cab-fila"><span class="ic ic-tren"></span><h1>Cómo llegar</h1></div>' +
        (destino ? '<p>' + esc(destino) + '</p>' : '') + '</header>' +
      '<div class="pasos">' + html + '</div></main>';
  }

  /* ---------- Navegación (dos niveles) ---------- */
  function leerRuta() {
    var p = (location.hash || '').replace(/^#\/?/, '').split('/');
    var dia = parseInt(p[1], 10);
    var zona = null;
    try { zona = p[2] ? decodeURIComponent(p[2]) : null; } catch (e) { zona = null; }
    return { pant: p[0], dia: DIAS.indexOf(dia) >= 0 ? dia : null, zona: zona };
  }

  function pintar() {
    var r = leerRuta();
    if (estado.pantalla === 'zona' && estado.zonaAct) limpiar(estado.zonaAct.zk);   // al salir de la ficha se descartan filas vacías
    if (r.dia !== null) estado.dia = r.dia;
    if (r.pant === 'zona' && r.dia !== null && r.zona) {
      ed = nuevoEd();
      renderZona(estado.dia, r.zona);
      window.scrollTo(0, 0);
    } else if (r.pant === 'gastos' && r.dia !== null) {
      renderGastos(estado.dia);
      window.scrollTo(0, 0);
    } else if (r.pant === 'transporte' && r.dia !== null) {
      renderTransporte(estado.dia);
      window.scrollTo(0, 0);
    } else {
      var primera = !estado.inicioHecho;
      renderDia(primera);
      estado.inicioHecho = true;
      window.scrollTo(0, primera ? 0 : estado.scrollDia);
    }
  }

  function ir(hash) {
    if (estado.pantalla === 'dia') estado.scrollDia = window.pageYOffset || 0;
    var n = ((history.state && history.state.n) || 0) + 1;
    history.pushState({ n: n }, '', hash);
    pintar();
  }

  function irDiaSinHistorial() {
    history.replaceState({ n: 0 }, '', '#/dia/' + estado.dia);
    pintar();
  }

  function volver() {
    if (history.state && history.state.n > 0) history.back();
    else irDiaSinHistorial();
  }

  raiz.addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b || !raiz.contains(b)) return;
    if (estado.pantalla === 'zona' && accionEdicion(b)) return;
    if (estado.pantalla === 'gastos' && accionGastos(b)) return;
    if (b.hasAttribute('data-dia')) {
      cambiarDia(parseInt(b.getAttribute('data-dia'), 10));
    } else if (b.hasAttribute('data-gastos')) {
      ir('#/gastos/' + estado.dia);
    } else if (b.hasAttribute('data-zona')) {
      ir('#/zona/' + estado.dia + '/' + encodeURIComponent(b.getAttribute('data-zona')));
    } else if (b.hasAttribute('data-ir')) {
      ir('#/transporte/' + estado.dia);
    } else if (b.hasAttribute('data-volver')) {
      volver();
    } else if (b.hasAttribute('data-acceso')) {
      var k = b.getAttribute('data-acceso');
      ed.acceso = k;
      Array.prototype.forEach.call(raiz.querySelectorAll('.acceso'), function (x) {
        x.setAttribute('aria-pressed', String(x === b));
      });
      var sec = document.getElementById('sec-' + k);
      if (sec) sec.scrollIntoView({ block: 'start' });   // salto directo, sin animación
    }
  });

  // Edición en línea: cada cambio se guarda al escribir
  raiz.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.classList && t.classList.contains('ed-campo') && estado.zonaAct) {
      ajustar(t.parentNode);
      var p = t.dataset.ref.split('|'), caja = t.closest('.elemento'), c = cambiosDe(estado.zonaAct.zk, p[0], true);
      var v = {
        nombre: caja.querySelector('[data-campo="nombre"]').value,
        direccion: caja.querySelector('[data-campo="direccion"]').value,
        descripcion: caja.querySelector('[data-campo="descripcion"]').value
      };
      if (p[1].charAt(0) === '+') c.nuevos.forEach(function (x) { if (x.id === p[1]) { x.nombre = v.nombre; x.direccion = v.direccion; x.descripcion = v.descripcion; } });
      else c.edit[p[1]] = v;
      guardarLista();
      return;
    }
    if (t.id === 'limite') {
      var s = t.value.trim(), lim = s === '' ? null : aCentimos(s);
      if (s !== '' && lim === null) return;   // texto a medias: no se cambia nada
      if (lim === null) delete gastos.limites[estado.dia]; else gastos.limites[estado.dia] = lim;
      guardarGastos(); pintarGastos();
    }
  });
  raiz.addEventListener('keydown', function (ev) {
    var t = ev.target;
    if (ev.key === 'Enter' && t.classList && (t.classList.contains('ed-campo') || t.id === 'limite')) { ev.preventDefault(); t.blur(); return; }
    if (ev.key === 'Enter' && (t.id === 'importe' || t.id === 'concepto')) { ev.preventDefault(); anadirGasto(); return; }
    var g = t.closest && t.closest('.grip');
    if (g && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && estado.zonaAct) {   // alternativa a arrastrar
      ev.preventDefault();
      var q = g.dataset.grip.split('|');
      if (moverElemento(estado.zonaAct, q[0], q[1], ev.key === 'ArrowUp' ? -1 : 1)) { ed.foco = 'g:' + q[1]; renderZona(estado.zonaAct.n, estado.zonaAct.id, true); }
    }
  });
  // Reordenar arrastrando el asa (dedo o ratón)
  var arrastre = null;
  raiz.addEventListener('pointerdown', function (ev) {
    var g = ev.target.closest && ev.target.closest('.grip');
    if (!g) return;
    ev.preventDefault();
    var li = g.closest('li');
    arrastre = { li: li, ul: li.parentNode, y0: ev.clientY, pid: ev.pointerId };
    li.classList.add('arrastrando');
    try { g.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura: se arrastra igualmente */ }
  });
  raiz.addEventListener('pointermove', function (ev) {
    if (!arrastre || ev.pointerId !== arrastre.pid) return;
    var li = arrastre.li, sig, ant, f;
    li.style.transform = 'translateY(' + (ev.clientY - arrastre.y0) + 'px)';
    var r = li.getBoundingClientRect(), centro = r.top + r.height / 2;
    sig = li.nextElementSibling;
    if (sig && centro > sig.getBoundingClientRect().top + sig.offsetHeight / 2) {
      f = sig.offsetHeight + 8; arrastre.ul.insertBefore(sig, li); arrastre.y0 += f;
      li.style.transform = 'translateY(' + (ev.clientY - arrastre.y0) + 'px)'; return;
    }
    ant = li.previousElementSibling;
    if (ant && centro < ant.getBoundingClientRect().top + ant.offsetHeight / 2) {
      f = ant.offsetHeight + 8; arrastre.ul.insertBefore(li, ant); arrastre.y0 -= f;
      li.style.transform = 'translateY(' + (ev.clientY - arrastre.y0) + 'px)';
    }
  });
  function soltar(ev) {
    if (!arrastre || ev.pointerId !== arrastre.pid) return;
    var ul = arrastre.ul, sec = ul.dataset.sec, za = estado.zonaAct;
    arrastre.li.style.transform = ''; arrastre.li.classList.remove('arrastrando');
    var ids = Array.prototype.map.call(ul.querySelectorAll(':scope > li[data-id]'), function (x) { return x.dataset.id; });
    arrastre = null;
    if (!za) return;
    cambiosDe(za.zk, sec, true).orden = ids; guardarLista(); renderZona(za.n, za.id, true);
  }
  raiz.addEventListener('pointerup', soltar);
  raiz.addEventListener('pointercancel', soltar);

  window.addEventListener('popstate', pintar);

  /* ---------- Arranque ---------- */
  function arrancar() {
    pedirTiempo();   // se pide al abrir la app
    Promise.all(DIAS.map(cargarDia)).then(function () {
      estado.dia = diaDeHoy();   // cada apertura vuelve al día de hoy (o al Día 1 antes del viaje)
      history.replaceState({ n: 0 }, '', location.pathname + location.search + '#/dia/' + estado.dia);
      pintar();
    });
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('service-worker.js').catch(function () { /* sin conexión o sin permiso: la app sigue funcionando */ });
    });
  }

  arrancar();
})();
