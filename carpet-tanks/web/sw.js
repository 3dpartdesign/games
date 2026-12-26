// Versions before 2.6 lived in this folder. This file removes their offline copy, the game is now in play/.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('carpet-tanks-v') && !/^carpet-tanks-v(2\.[6-9]|[3-9])/.test(n)).map(n => caches.delete(n)))).then(() => self.registration.unregister())));
