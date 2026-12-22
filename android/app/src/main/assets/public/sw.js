/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-43e44e5a'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "5e97a0e14ce4588e182fd6ec3ec1f631"
  }, {
    "url": "pwa-512x512.png",
    "revision": "141c165dacf6bff6a77dc20c455cbab3"
  }, {
    "url": "pwa-192x192.png",
    "revision": "4f220335a142daab247ef0f966afd908"
  }, {
    "url": "index.html",
    "revision": "f29ef99f66899d5376ddfad9754b0aae"
  }, {
    "url": "icon.svg",
    "revision": "9d933b560f6c6e285272ce8fdfc070ee"
  }, {
    "url": "favicon-32x32.png",
    "revision": "c1258e494ffc3446d927e94e64b64d91"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "d64b9de9d5c67b507878ed042078cd28"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-rMcV5EDX.js",
    "revision": null
  }, {
    "url": "assets/web-DV2FRbLQ.js",
    "revision": null
  }, {
    "url": "assets/web-BPGl1o8R.js",
    "revision": null
  }, {
    "url": "assets/index-L1yktNQX.css",
    "revision": null
  }, {
    "url": "assets/index-BwS_SJEc.js",
    "revision": null
  }, {
    "url": "assets/esm-NLN78D7f.js",
    "revision": null
  }, {
    "url": "assets/esm-DhINwhj9.js",
    "revision": null
  }, {
    "url": "assets/esm-D7HVks6Y.js",
    "revision": null
  }, {
    "url": "assets/esm-CF0-8tVN.js",
    "revision": null
  }, {
    "url": "assets/dist-CkZPNkHb.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "d64b9de9d5c67b507878ed042078cd28"
  }, {
    "url": "favicon-32x32.png",
    "revision": "c1258e494ffc3446d927e94e64b64d91"
  }, {
    "url": "icon.svg",
    "revision": "9d933b560f6c6e285272ce8fdfc070ee"
  }, {
    "url": "pwa-192x192.png",
    "revision": "4f220335a142daab247ef0f966afd908"
  }, {
    "url": "pwa-512x512.png",
    "revision": "141c165dacf6bff6a77dc20c455cbab3"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "5e97a0e14ce4588e182fd6ec3ec1f631"
  }, {
    "url": "manifest.webmanifest",
    "revision": "c9a85c85d2d087531a2eff5355290c69"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/\/api\/.*/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
