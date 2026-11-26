// Service worker: recebe as notificações push e abre o app ao tocar.
// Também guarda o necessário para a CHAMADA abrir sem internet (tatame sem sinal):
// os arquivos do app (/_next/static, que nunca mudam) e a última versão da tela de chamada.
const CACHE = "ma-offline-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("ma-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { titulo: event.data && event.data.text() }; }
  event.waitUntil(
    self.registration.showNotification(d.titulo || "Academia", {
      body: d.texto || "",
      icon: d.icone || "/icon-192.png",
      image: d.imagem || undefined,
      badge: "/icon-192.png",
      data: { url: d.url || "/", acoes: d.acoes || [] },
      actions: (d.acoes || []).map((a) => ({ action: a.id, title: a.titulo })),
      tag: d.tag || undefined,
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const dados = event.notification.data || {};
  // botão da notificação: tenta fazer direto (sem abrir o app); se não der, abre a tela da ação
  const acao = event.action && (dados.acoes || []).find((a) => a.id === event.action);
  if (acao) {
    const q = acao.url.split("?")[1] || "";
    event.waitUntil(
      fetch("/api/acao?" + q, { method: "POST", credentials: "include" })
        .then((r) => r.json().then((j) => ({ ok: r.ok && j.ok, j })))
        .then(({ ok, j }) => ok
          ? self.registration.showNotification("Feito ✓", { body: j.texto, icon: "/icon-192.png", tag: "acao-ok" })
          : self.clients.openWindow(acao.url + (acao.url.includes("?") ? "&" : "?") + "auto=1"))
        .catch(() => self.clients.openWindow(acao.url + (acao.url.includes("?") ? "&" : "?") + "auto=1"))
    );
    return;
  }
  const url = dados.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((abas) => {
      for (const aba of abas) {
        if ("focus" in aba) { aba.navigate(url); return aba.focus(); }
      }
      return self.clients.openWindow(url);
    })
  );
});

// Sem internet: arquivos do app vêm do aparelho; a tela da chamada abre na última versão guardada.
// Com internet, tudo vem da rede como sempre (a cópia guardada só é usada quando a rede falha).
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }))));
    return;
  }
  const chamada = /^\/[^/]+\/app\/chamada\/?$/.test(url.pathname);
  if (req.mode === "navigate" && chamada) {
    const chave = url.origin + url.pathname; // sem os filtros: uma cópia por academia
    event.respondWith(
      fetch(req).then((r) => { if (r.ok) caches.open(CACHE).then((c) => c.put(chave, r.clone())); return r; })
        .catch(() => caches.match(chave).then((hit) => hit || Response.error()))
    );
  }
});
