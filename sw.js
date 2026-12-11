// Sistema de Inventarios Â· permite abrir la app aunque no haya seÃ±al.
// SÃºbelo en la MISMA carpeta que el archivo de la app, con el nombre "sw.js".
// No guarda nada del inventario (eso ya lo guarda la app en el telÃ©fono): solo la
// pÃ¡gina de la app y las herramientas (Excel, PDF, lector de cÃ³digos) para abrirlas sin internet.
// COPIA DE PRUEBAS: comparte dirección con producción en github.io; su caché lleva otro nombre para no tocar la de producción.
const CACHE = "wittpruebas-app-v1";
const LIB_HOSTS = /(^|\.)(cdn\.jsdelivr\.net|cdn\.sheetjs\.com|cdnjs\.cloudflare\.com|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;

self.addEventListener("install", ()=> self.skipWaiting());
self.addEventListener("activate", (e)=>{
  e.waitUntil((async ()=>{
    const keys = await caches.keys();
    await Promise.all(keys.filter(k=> k.startsWith("wittpruebas-app-") && k !== CACHE).map(k=> caches.delete(k)));
    await self.clients.claim();
  })());
});

// Avisos de Caseta (push): cada salida le suena y vibra a quien debe firmar, aunque la app estÃ© cerrada.
self.addEventListener("push", (e)=>{
  let d = {};
  try{ d = e.data ? e.data.json() : {}; }catch(_){ d = { titulo: "Control de unidades", cuerpo: e.data ? e.data.text() : "" }; }
  const url = d.url || self.registration.scope;
  e.waitUntil(self.registration.showNotification(d.titulo || "Control de unidades Â· Grupo Witt", {
    body: d.cuerpo || "Tienes un movimiento por firmar.",
    tag: d.tag || "caseta", renotify: true, requireInteraction: true,
    vibrate: d.urgente ? [700, 200, 700, 200, 700, 200, 1200] : [500, 150, 500, 150, 900],
    icon: "icono-192.png", badge: "icono-192.png", data: { url }
  }));
});
self.addEventListener("notificationclick", (e)=>{
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  let id = ""; try{ id = new URL(url, self.registration.scope).searchParams.get("firmar") || ""; }catch(_){}
  e.waitUntil((async ()=>{
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for(const v of ventanas){ if(v.url.startsWith(self.registration.scope)){ await v.focus(); if(id) v.postMessage({ firmar: id }); return; } }
    await self.clients.openWindow(url);
  })());
});

self.addEventListener("fetch", (e)=>{
  const req = e.request;
  if(req.method !== "GET") return;
  let url;
  try{ url = new URL(req.url); }catch(_){ return; }
  // Nunca se guarda lo de la nube (Supabase): registros, fotos y firmas van siempre en vivo.
  if(/supabase\.(co|in)$/.test(url.hostname) || url.pathname.includes("/rest/v1/") || url.pathname.includes("/storage/v1/") || url.pathname.includes("/realtime/")) return;

  // La pÃ¡gina de la app: primero internet (para recibir actualizaciones); sin seÃ±al, la copia guardada.
  if(req.mode === "navigate"){
    e.respondWith((async ()=>{
      try{
        // "no-cache": siempre le pregunta al servidor si hay versiÃ³n nueva (si no cambiÃ³, la respuesta es mÃ­nima).
        let res;
        try{ res = await fetch(req.url, { cache: "no-cache", credentials: "same-origin" }); }
        catch(err){ if(!navigator.onLine) throw err; res = await fetch(req); }
        if(res && res.ok){ const c = await caches.open(CACHE); c.put(req, res.clone()); c.put("__app__", res.clone()); }
        return res;
      }catch(_){
        const c = await caches.open(CACHE);
        const guardada = (await c.match(req, { ignoreSearch: true })) || (await c.match("__app__"));
        if(guardada) return guardada;
        // App nativa (Capacitor): la copia que trae el APK. Capacitor atiende los fetch del service worker y sirve
        // "sin-conexion.html" desde el APK (server.errorPath). En el navegador sin seÃ±al este fetch falla y queda el aviso.
        try{
          const copia = await fetch(new URL("sin-conexion.html", self.registration.scope).href, { cache: "no-store" });
          if(copia && copia.ok) return new Response(copia.body, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
        }catch(_){}
        return new Response("Sin seÃ±al y la app todavÃ­a no se habÃ­a guardado en este telÃ©fono. Ãbrela una vez con internet.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
    })());
    return;
  }

  // Herramientas (Excel, PDF, ZIP, lector de cÃ³digos, letras): de la copia guardada, y si no, de internet.
  if(LIB_HOSTS.test(url.hostname)){
    e.respondWith((async ()=>{
      const c = await caches.open(CACHE);
      const hit = await c.match(req);
      if(hit) return hit;
      const res = await fetch(req);
      if(res && (res.ok || res.type === "opaque")) c.put(req, res.clone());
      return res;
    })());
  }
});
