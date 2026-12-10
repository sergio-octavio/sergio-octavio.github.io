/* Analítica del portfolio con Microsoft Clarity.
   Solo se carga si el visitante lo acepta (RGPD / LSSI). Clarity ya graba de serie
   clics, mapas de calor, scroll, sesiones, clics de rabia y clics muertos; aquí se añaden
   eventos y etiquetas propios para poder filtrar y comparar sesiones en su panel. */
(function () {
  'use strict';

  // Pega aquí el Project ID de clarity.microsoft.com → Settings → Overview
  var CLARITY_ID = 'zqvhkeizp2';

  var KEY = 'analytics-consent';
  var MAX_AGE = 365 * 24 * 3600 * 1000; // se vuelve a preguntar a los 12 meses
  var COOKIES = ['_clck', '_clsk', 'CLID', 'ANONCHK', 'MR', 'MUID', 'SM'];
  var started = false;

  function consent() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY));
      return v && (Date.now() - v.t) < MAX_AGE ? v.s : null;
    } catch (e) { return null; }
  }
  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify({ s: state, t: Date.now() })); } catch (e) {}
  }
  function clearCookies() {
    COOKIES.forEach(function (n) {
      document.cookie = n + '=; Max-Age=0; path=/';
      document.cookie = n + '=; Max-Age=0; path=/; domain=' + location.hostname;
      document.cookie = n + '=; Max-Age=0; path=/; domain=.' + location.hostname;
    });
  }

  function ev(name) { if (started && window.clarity) window.clarity('event', name); }
  function tag(k, v) { if (started && window.clarity && v) window.clarity('set', k, String(v)); }
  function slug(t) {
    return (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  }

  function start() {
    if (started || !CLARITY_ID) return;
    started = true;
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
      t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
    })(window, document, 'clarity', 'script', CLARITY_ID);
    window.clarity('consent');
    track();
  }

  function track() {
    /* ---- Contexto de la visita (etiquetas para filtrar sesiones) ---- */
    var page = location.pathname.split('/').pop() || 'index.html';
    tag('pagina', page);
    tag('dispositivo', matchMedia('(max-width:640px)').matches ? 'movil'
      : matchMedia('(max-width:1100px)').matches ? 'tablet' : 'escritorio');
    tag('pantalla', screen.width + 'x' + screen.height);
    tag('idioma', navigator.language);
    tag('tema_sistema', matchMedia('(prefers-color-scheme:dark)').matches ? 'oscuro' : 'claro');
    tag('movimiento_reducido', matchMedia('(prefers-reduced-motion:reduce)').matches ? 'si' : 'no');
    var origin = 'directo';
    try {
      if (document.referrer) {
        var h = new URL(document.referrer).hostname;
        origin = h === location.hostname ? 'interno' : h.replace(/^www\./, '');
      }
    } catch (e) {}
    tag('origen', origin);
    var q = new URLSearchParams(location.search);
    ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) { tag(k, q.get(k)); });
    var visits = 1;
    try { visits = (+localStorage.getItem('visits') || 0) + 1; localStorage.setItem('visits', visits); } catch (e) {}
    tag('visita_numero', visits > 5 ? '5+' : visits);
    ev('pagina_' + slug(page));

    /* ---- Clics: qué se pulsa y en qué contexto ---- */
    document.addEventListener('click', function (e) {
      var el = e.target.closest('a, button');
      if (!el) return;
      var card = el.closest('.card');
      var where = card ? 'proyecto_' + slug(card.querySelector('h3') && card.querySelector('h3').textContent)
        : el.closest('.site-header') ? 'menu'
        : el.closest('.footer') ? 'pie'
        : el.closest('.hero') ? 'portada'
        : el.closest('section[id]') ? slug(el.closest('section[id]').id) : 'otro';

      if (el.tagName === 'BUTTON') {
        if (el.classList.contains('zoom')) ev('amplia_imagen_' + where);
        else if (el.classList.contains('menu-btn')) ev('abre_menu_movil');
        else if (el.dataset.consent) ev('cookies_' + el.dataset.consent);
        else if (el.id) ev('boton_' + slug(el.id));
        return;
      }
      var href = el.getAttribute('href') || '';
      if (/\.pdf($|\?)/i.test(href)) ev('descarga_cv_' + (/_EN/i.test(href) ? 'en' : 'es') + '_desde_' + where);
      else if (/^mailto:/i.test(href)) ev('clic_email_desde_' + where);
      else if (/linkedin\.com/i.test(href)) ev((card ? 'linkedin_' : 'clic_linkedin_desde_') + where);
      else if (/github\.com/i.test(href)) ev((card ? 'github_' : 'clic_github_desde_') + where);
      else if (href.charAt(0) === '#') ev('navega_a_' + slug(href.slice(1)) + '_desde_' + where);
      else if (/cookies\.html/.test(href)) ev('abre_politica_cookies');
      else if (/index\.html|^\.?\/?$/.test(href)) ev('vuelve_al_portfolio');
      else if (el.hostname && el.hostname !== location.hostname) ev('enlace_externo_' + slug(el.hostname));
    }, true);

    /* ---- Secciones: cuáles se ven y en cuáles se detienen a leer ---- */
    var sections = document.querySelectorAll('main section[id], main header[id], .hero[id]');
    if ('IntersectionObserver' in window && sections.length) {
      var seen = {}, timers = {}, current = null;
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var id = slug(en.target.id);
          if (en.isIntersecting) {
            current = id;
            if (!seen[id]) { seen[id] = 1; ev('ve_' + id); }
            // "lee" = la sección sigue visible 8 s seguidos
            timers[id] = setTimeout(function () { ev('lee_' + id); }, 8000);
          } else {
            clearTimeout(timers[id]);
          }
        });
      }, { threshold: 0.4 });
      sections.forEach(function (s) { io.observe(s); });
      // desde qué sección abandona la página
      addEventListener('pagehide', function () { if (current) ev('sale_desde_' + current); });
    }

    /* ---- Profundidad de scroll ---- */
    var marks = [25, 50, 75, 100], hit = {};
    function onScroll() {
      var max = document.documentElement.scrollHeight - innerHeight;
      var pct = max > 0 ? (scrollY / max) * 100 : 100;
      marks.forEach(function (m) { if (pct >= m - 1 && !hit[m]) { hit[m] = 1; ev('scroll_' + m); } });
    }
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    /* ---- Tiempo con la pestaña visible ---- */
    var active = 0, last = Date.now(), steps = [15, 30, 60, 120, 300, 600], done = {};
    setInterval(function () {
      var now = Date.now();
      if (document.visibilityState === 'visible') active += now - last;
      last = now;
      steps.forEach(function (s) {
        if (!done[s] && active >= s * 1000) { done[s] = 1; ev('tiempo_' + s + 's'); }
      });
    }, 1000);
    document.addEventListener('visibilitychange', function () {
      last = Date.now();
      ev(document.visibilityState === 'hidden' ? 'cambia_de_pestana' : 'vuelve_a_pestana');
    });

    /* ---- Formulario de contacto (sin grabar lo que se escribe) ---- */
    var form = document.querySelector('form');
    if (form) {
      var startedForm = false;
      form.addEventListener('focusin', function (e) {
        if (!startedForm) { startedForm = true; ev('formulario_empieza'); }
        if (e.target.name) ev('formulario_campo_' + slug(e.target.name));
      });
      form.addEventListener('submit', function () { ev('formulario_intento_envio'); });
      var status = form.querySelector('.form-status');
      if (status && 'MutationObserver' in window) {
        new MutationObserver(function () {
          if (status.classList.contains('ok')) ev('formulario_enviado');
          else if (status.classList.contains('ko')) ev('formulario_error');
        }).observe(status, { attributes: true, attributeFilter: ['class'] });
      }
    }

    /* ---- Otros gestos de interés ---- */
    document.addEventListener('copy', function () { ev('copia_texto'); });
    addEventListener('beforeprint', function () { ev('imprime_pagina'); });
  }

  window.Analytics = { consent: consent, save: save, clearCookies: clearCookies, start: start, event: ev };
  if (consent() === 'granted') start();
})();
