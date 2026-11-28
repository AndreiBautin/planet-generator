import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'

import { defineConfig, type Connect, type Plugin } from 'vite'
import { MAX_REQUEST_BYTES } from './src/shared/transport-limits.ts'

/**
 * Port 5185, pinned and strict. LiftOS takes 5184; a framework default
 * would collide with whatever else is running, and a silent fall-through
 * to 5186 would leave the start script opening the wrong page. The same
 * number is written in `start-app.bat` and the README.
 */
export const PORT = 5185

/** Files in public/ the app needs offline; they are not in the bundle. */
const PUBLIC_FILES = [
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  // The ground's photographs (CC0, ambientCG), colour and normal per kind.
  ...['grass', 'litter', 'sand', 'stone', 'snow', 'basalt', 'ash'].flatMap((kind) => [
    `textures/${kind}-color.jpg`,
    `textures/${kind}-normal.jpg`,
  ]),
  // The biome grounds on land carry colour only (see detail.ts).
  ...['needles', 'savanna', 'tundra', 'salt'].map((kind) => `textures/${kind}-color.jpg`),
]

/**
 * Emits `sw.js` with the exact list of files this build produced. Written
 * here rather than taken from a PWA plugin: it is forty lines, and those
 * plugins trail new Vite majors by months.
 *
 * The version is a hash of the file list and the worker's own source, so any
 * change to any asset — and every asset name carries its content hash —
 * makes a new worker, and an unchanged build leaves the installed one alone.
 */
function serviceWorker(): Plugin {
  return {
    name: 'planet-service-worker',
    apply: (_config, env) => env.command === 'build' && env.isSsrBuild !== true,
    generateBundle(_options, bundle) {
      const files = ['./', 'index.html', ...PUBLIC_FILES, ...Object.keys(bundle)]
        .filter((file) => !file.endsWith('.map'))
        .sort()
      const template = readFileSync(new URL('./scripts/sw.js', import.meta.url), 'utf8')
      // The worker's own code is in the hash too: a fix to how it serves
      // must reach installs whose assets did not change.
      const version = createHash('sha256')
        .update(files.join('\n'))
        .update(template)
        .digest('hex')
        .slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', version)
          .replace('__PRECACHE__', JSON.stringify(files)),
      })
    },
  }
}

/**
 * The page's Content-Security-Policy allows `ws:` and `blob:` workers so the
 * dev server's hot reload can connect and reconnect; a built page needs
 * neither, so the build takes them out. A policy that let any socket host through is an exfiltration path.
 */
function strictPolicy(): Plugin {
  return {
    name: 'planet-strict-csp',
    apply: 'build',
    transformIndexHtml(html) {
      // The dev server's hot reload: its socket, and the blob worker its
      // client reconnects through after a restart.
      const loosened: readonly (readonly [string, string])[] = [
        ["connect-src 'self' ws: wss:", "connect-src 'self'"],
        ["worker-src 'self' blob:", "worker-src 'self'"],
      ]
      return loosened.reduce((page, [dev, built]) => {
        if (!page.includes(dev)) throw new Error(`index.html CSP: dev "${dev}" not found`)
        return page.replace(dev, built)
      }, html)
    },
  }
}

/** What a fetch-style Worker module exports: `src/server/worker.ts`. */
interface FetchWorker {
  readonly fetch: (request: Request) => Promise<Response>
}

/** The largest request body passed on; the worker refuses past its own, smaller cap. */
const API_BODY_LIMIT = MAX_REQUEST_BYTES

/**
 * Terra's API on the app's own port: `/api/*` handed to the same Worker
 * module the deploy runs, so the page always talks to its own origin. The
 * dev server loads the source through Vite (`ssrLoadModule`); preview loads
 * the built bundle from `dist-server/`.
 */
function api(load: () => Promise<FetchWorker>): Connect.NextHandleFunction {
  return (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
    if (req.url === undefined || !req.url.startsWith('/api/')) {
      next()
      return
    }
    const chunks: Buffer[] = []
    let size = 0
    let refused = false
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > API_BODY_LIMIT) {
        refused = true
        res.statusCode = 413
        res.end()
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (refused) return
      const headers = new Headers()
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === 'string') headers.set(name, value)
      }
      const method = req.method ?? 'GET'
      const request = new Request(
        new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`).href,
        {
          method,
          headers,
          ...(method === 'GET' || method === 'HEAD' ? {} : { body: Buffer.concat(chunks) }),
        },
      )
      load()
        .then((worker) => worker.fetch(request))
        .then(async (response) => {
          res.statusCode = response.status
          response.headers.forEach((value, name) => {
            res.setHeader(name, value)
          })
          res.end(Buffer.from(await response.arrayBuffer()))
        })
        .catch(() => {
          res.statusCode = 502
          res.end()
        })
    })
  }
}

function terraApi(): Plugin {
  return {
    name: 'terra-api',
    configureServer(server) {
      server.middlewares.use(
        api(async () => {
          const module = await server.ssrLoadModule('/src/server/worker.ts')
          return module.default as FetchWorker
        }),
      )
    },
    configurePreviewServer(server) {
      const built = fileURLToPath(new URL('./dist-server/worker.js', import.meta.url))
      server.middlewares.use(
        api(async () => {
          if (!existsSync(built)) throw new Error('dist-server/worker.js not built')
          const module = (await import(/* @vite-ignore */ pathToFileURL(built).href)) as {
            default: FetchWorker
          }
          return module.default
        }),
      )
    },
  }
}

export default defineConfig({
  // GitHub Pages serves the app from /planet-generator/; the deploy sets
  // BASE_PATH, and everywhere else it is served from the root.
  base: process.env.BASE_PATH ?? '/',
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Loopback only, said rather than inherited: the dev server serves the
  // source tree, and nothing on the network has any business reading it.
  // Vite's own allowedHosts check refuses a rebinding Host header on top.
  // Match the portfolio's local links; localhost may bind only IPv6 on Windows.
  server: { host: '127.0.0.1', port: PORT, strictPort: true },
  preview: { host: '127.0.0.1', port: PORT, strictPort: true },
  // Three.js alone is about 575 kB minified, in a chunk of its own below;
  // the default 500 kB warning would fire on it every build and be learned
  // as noise. Raised to just above it, so a real jump in size still warns —
  // the app's own chunk is about 245 kB.
  build: {
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Three.js in a chunk of its own: it changes only when the library
        // is upgraded, so a deploy of the app leaves it cached on every
        // device that has opened the app before.
        codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] },
      },
    },
  },
  worker: { format: 'es' },
  plugins: [serviceWorker(), strictPolicy(), terraApi()],
})
