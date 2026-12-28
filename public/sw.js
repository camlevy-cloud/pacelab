// No caching of API data, credentials, or user records. Sprint 1 is online-only.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
