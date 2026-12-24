const CACHE_NAME='comrade-mkt-shell-v1';
const APP_SHELL=['./','./index.html','./styles.css','./script.js','./manifest.json','./icons/app-icon.svg'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;
 event.respondWith(fetch(request).then(response=>{
  if(response.ok){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy));}
  return response;
 }).catch(()=>caches.match(request).then(cached=>cached||caches.match('./index.html'))));
});
self.addEventListener('push',event=>{
 let data={title:'COMRADE MKT',body:'You have a new marketplace update.',url:'./'};
 try{if(event.data)data={...data,...event.data.json()};}catch(_){if(event.data)data.body=event.data.text();}
 event.waitUntil(self.registration.showNotification(data.title,{
  body:data.body,icon:'./icons/app-icon.svg',badge:'./icons/app-icon.svg',
  tag:data.tag||'comrade-mkt-update',renotify:true,data:{url:data.url||'./'}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL(event.notification.data?.url||'./',self.registration.scope).href;
 event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(windowClients=>{
  for(const client of windowClients){if(client.url.startsWith(self.registration.scope)&&'focus'in client)return client.navigate(target).then(c=>c?.focus());}
  return clients.openWindow(target);
 }));
});
