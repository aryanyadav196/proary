
// Bump this whenever bundled application JavaScript changes. Static assets are
// cache-first, so leaving the version unchanged can execute an old app bundle.
const CACHE_NAME = "proary-cache-v11";

const APP_FILES = [
    "./",
    "./index.html",
    "./style.css",
    "./script.js",
    "./platform.bundle.js",
    "./android-back.js",
    "./manifest.json",
    "./assets/proary-logo.png",
    "./assets/icon-192.png",
    "./assets/icon-512.png"
];

// ==========================================
// INSTALL SERVICE WORKER
// ==========================================

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                return cache.addAll(APP_FILES);
            })
            .then(() => {
                console.log("Proary files cached successfully.");
                return self.skipWaiting();
            })
            .catch(error => {
                console.error("Proary cache installation failed:", error);
                throw error;
            })
    );
});

// ==========================================
// ACTIVATE SERVICE WORKER
// ==========================================

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(cacheNames => {
                return Promise.all(
                    cacheNames
                        .filter(cacheName => {
                            return (
                                cacheName.startsWith("proary-cache-") &&
                                cacheName !== CACHE_NAME
                            );
                        })
                        .map(cacheName => caches.delete(cacheName))
                );
            })
            .then(() => self.clients.claim())
    );
});

// ==========================================
// FETCH - OFFLINE SUPPORT
// ==========================================

self.addEventListener("fetch", event => {
    const request = event.request;

    // Only handle GET requests.
    if (request.method !== "GET") {
        return;
    }

    const url = new URL(request.url);

    // Do not intercept requests from other websites.
    if (url.origin !== self.location.origin) {
        return;
    }

    // HTML navigation: prefer fresh online page,
    // fall back to cached page when offline.
    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request)
                .then(response => {
                    if (response && response.ok) {
                        const responseCopy = response.clone();

                        caches.open(CACHE_NAME).then(cache => {
                            cache.put("./index.html", responseCopy);
                        });
                    }

                    return response;
                })
                .catch(async () => {
                    return (
                        await caches.match("./index.html")
                    ) || Response.error();
                })
        );

        return;
    }

    // Static app files: use cache first.
    event.respondWith(
        caches.match(request)
            .then(cachedResponse => {
                if (cachedResponse) {
                    return cachedResponse;
                }

                return fetch(request).then(response => {
                    if (
                        response &&
                        response.ok &&
                        response.type === "basic"
                    ) {
                        const responseCopy = response.clone();

                        caches.open(CACHE_NAME).then(cache => {
                            cache.put(request, responseCopy);
                        });
                    }

                    return response;
                });
            })
    );
});
