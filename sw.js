const PREFIX = `sudoku-lab:${self.registration.scope}:`;
const CACHE_NAME = `${PREFIX}1.2.16`;
const APP_SHELL = ["./pwa-offline.js","./pwa-latest.js?v=1", './', './index.html','./pwa-contact.js?v=1', './styles.css', './app.js', './pwa-update.js?v=4', './pwa-dialogs.js?v=1', './engine.js', './hints.js', './manifest.json', './favicon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png' ];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL.map(path => new Request(new URL(path,self.registration.scope), {cache:'reload'})))).then(async()=>{if((await caches.keys()).includes(`${PREFIX}1.2.0`))await self.skipWaiting();}));
});
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')event.waitUntil(self.skipWaiting());});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {if(new URL(event.request.url).pathname===new URL("pwa-release.json",self.registration.scope).pathname)return;
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(event.request);
    if (cached) return cached;
    try { return await fetch(event.request); }
    catch (error) {
      if (event.request.mode === 'navigate') return (await cache.match(new URL('./index.html',self.registration.scope))) || Response.error();
      throw error;
    }
  })());
});

// Actualizar estos datos en cada publicación.
self.addEventListener('message',event=>{if(event.data?.type==='PWA_GET_RELEASE_NOTES'&&event.ports[0])event.ports[0].postMessage({"type":"PWA_RELEASE_NOTES","version":"1.2.16","notes":"Corrige el icono de 192 píxeles conservando el diseño completo del icono oficial.","history":[["1.2.12","Agregamos Contacto y sugerencias para enviar ideas, consultas o informes de errores con el nombre y la versión de la aplicación."],["1.2.13","La búsqueda comprueba la última publicación, permite saltar versiones intermedias y muestra las novedades acumuladas disponibles antes de instalar. Se conservan los datos."],["1.2.14","Aviso comprobable de preparación sin conexión, recursos faltantes y funciones que requieren internet."],["1.2.16","Pie fijo compacto con versión, compartir y actualización; preferencias, instalación, contacto y diagnóstico offline en un menú aparte. Se conservan los datos y las funciones."],["1.2.16","Corrige el icono de 192 píxeles conservando el diseño completo del icono oficial."]]});});

// Protocolo de comprobación de la caché de esta versión.
self.addEventListener('message',event=>{if(event.data?.type!=='PWA_OFFLINE_CHECK'||!event.ports[0])return;
event.waitUntil((async()=>{const port=event.ports[0];try{const missing=[];const cache=await caches.open(CACHE_NAME);for(const path of APP_SHELL){const u=new URL(path,self.registration.scope);const response=await cache.match(u.href);if(!response||!response.ok)missing.push(u.origin===self.location.origin?decodeURIComponent(u.pathname.slice(new URL(self.registration.scope).pathname.length))+u.search:u.href);}port.postMessage({version:"1.2.16",missing});}catch{port.postMessage({version:"1.2.16",error:true});}})());});
