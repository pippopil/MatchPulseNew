import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

import { parseLiveAndUpcomingFootballMatches } from './src/server/realFootballParser';
import { enrichSingleMatch } from './src/server/realMatchEnricher';
import { matchDetailsRequestSchema, telegramSendRequestSchema } from './src/server/fetchResilience';

export default defineConfig(() => {
  const appVersion = (process.env.VITE_APP_VERSION || '1.0.0').replace(/^v/, '');
  const appBuild = Number.parseInt(process.env.VITE_APP_BUILD || '0', 10) || 0;
  const githubRepo = process.env.VITE_GITHUB_REPO || 'pippopil/MatchPulseNew';

  return {
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_BUILD__: JSON.stringify(appBuild),
      __GITHUB_REPO__: JSON.stringify(githubRepo),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeAssets: ['icon.svg', 'favicon-32x32.png', 'apple-touch-icon.png'],
        manifest: {
          id: '/',
          name: 'MatchPulse: Live Футбол Аналитика',
          short_name: 'MatchPulse',
          description: 'Аналитический парсер футбольных матчей в реальном времени с H2H, xG, 15-минутными интервалами голов и Live-радаром.',
          theme_color: '#0B0F17',
          background_color: '#0B0F17',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          lang: 'ru',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      {
        name: 'football-api-middleware',
        configureServer(server) {
          server.middlewares.use('/api/matches', async (req, res) => {
            try {
              const reqUrl = new URL(req.url || '/', 'http://localhost');
              const source = (reqUrl.searchParams.get('source') || 'flashscore') as any;
              const matches = await parseLiveAndUpcomingFootballMatches(source);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(matches));
            } catch (err: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err?.message || 'Parser error' }));
            }
          });

          server.middlewares.use('/api/match-details', async (req, res) => {
            if (req.method !== 'POST') {
              res.statusCode = 405;
              res.end('Method Not Allowed');
              return;
            }
            let body = '';
            req.on('data', (chunk) => {
              if (body.length < 512 * 1024) body += chunk;
            });
            req.on('end', async () => {
              try {
                const parsed = matchDetailsRequestSchema.safeParse(JSON.parse(body || '{}'));
                if (!parsed.success) {
                  res.statusCode = 400;
                  res.setHeader('Content-Type', 'application/json; charset=utf-8');
                  res.end(JSON.stringify({ error: 'Invalid match payload', issues: parsed.error.issues.slice(0, 5) }));
                  return;
                }
                const enriched = await enrichSingleMatch(parsed.data as any);
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
                res.end(JSON.stringify(enriched));
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify({ error: err?.message || 'Enricher error' }));
              }
            });
          });

          server.middlewares.use('/api/telegram/send', async (req, res) => {
            if (req.method !== 'POST') {
              res.statusCode = 405;
              res.end('Method Not Allowed');
              return;
            }
            let body = '';
            req.on('data', chunk => {
              if (body.length < 64 * 1024) body += chunk;
            });
            req.on('end', async () => {
              try {
                const parsed = telegramSendRequestSchema.safeParse(JSON.parse(body || '{}'));
                if (!parsed.success) {
                  res.statusCode = 400;
                  res.setHeader('Content-Type', 'application/json');
                  res.end(JSON.stringify({ ok: false, description: 'Invalid token, chatId, or text' }));
                  return;
                }
                const { token, chatId, text } = parsed.data;
                const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    chat_id: chatId,
                    text,
                    parse_mode: 'HTML',
                    disable_web_page_preview: true
                  }),
                  signal: AbortSignal.timeout(8000)
                });
                const data = await tgRes.json();
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(data));
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: false, description: err?.message || 'Telegram proxy error' }));
              }
            });
          });

          server.middlewares.use('/api/app-info', (_req, res) => {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({
              version: appVersion,
              build: appBuild,
              platform: 'web',
              repo: githubRepo,
              canSelfUpdate: false,
            }));
          });

          server.middlewares.use('/api/download-launcher', (_req, res) => {
            const launcherPath = path.resolve(__dirname, 'MatchPulse.bat');
            if (!fs.existsSync(launcherPath)) {
              res.statusCode = 404;
              res.setHeader('Content-Type', 'text/plain; charset=utf-8');
              res.end('MatchPulse.bat не найден. Выполните npm run build.');
              return;
            }
            const fileBuf = fs.readFileSync(launcherPath);
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Content-Disposition', 'attachment; filename="MatchPulse.bat"');
            res.setHeader('Content-Length', String(fileBuf.length));
            res.end(fileBuf);
          });
        }
      },
      {
        name: 'exclude-aistudio-assets',
        closeBundle() {
          const outAiDir = path.resolve(__dirname, 'dist', 'assets', 'aistudio');
          if (fs.existsSync(outAiDir)) {
            fs.rmSync(outAiDir, { recursive: true, force: true });
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/node_modules/d3') || id.includes('\\node_modules\\d3')) return 'vendor-d3';
            if (id.includes('/node_modules/recharts') || id.includes('\\node_modules\\recharts')) return 'vendor-recharts';
            if (id.includes('/node_modules/motion') || id.includes('/node_modules/framer-motion')) return 'vendor-motion';
            if (id.includes('/node_modules/lucide-react')) return 'vendor-icons';
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
