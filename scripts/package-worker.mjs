import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * Same-origin Worker package. `pnpm build` has already written the Vite
 * client to `dist/` and the API bundle to `dist-server/worker.js` (health,
 * and 410 for the retired survival routes; planets are generated in the
 * browser). This copies that bundle and embeds every static client file.
 * It does not publish, and it does not mark the build verified.
 *
 * The photographs and the rest of the client are about 3.2MB uncompressed.
 * 8MB raw and 12MB for the base64 module leave that set intact and refuse
 * a runaway embed. No package beyond Node is used.
 */
const RAW_BUDGET = 8 * 1024 * 1024
const MODULE_BUDGET = 12 * 1024 * 1024

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
}

await mkdir('dist/server', { recursive: true })
await copyFile('dist-server/worker.js', 'dist/server/api.js')

const assets = {}
let rawBytes = 0

async function collect(directory, prefix = '') {
  for (const file of await readdir(directory, { withFileTypes: true })) {
    if (file.name === 'server' || file.name === '.openai') continue
    const relative = `${prefix}/${file.name}`
    if (file.isDirectory()) {
      await collect(path.join(directory, file.name), relative)
      continue
    }
    const bytes = await readFile(path.join(directory, file.name))
    rawBytes += bytes.byteLength
    if (rawBytes > RAW_BUDGET) {
      throw new Error(`Embedded client exceeds ${RAW_BUDGET} bytes at ${relative}`)
    }
    assets[relative] = [
      bytes.toString('base64'),
      types[path.extname(file.name)] ?? 'application/octet-stream',
      createHash('sha256').update(bytes).digest('hex').slice(0, 20),
    ]
  }
}

await collect('dist')

if (!assets['/sw.js']) throw new Error('Service worker was not embedded')
const textures = Object.keys(assets).filter(
  (name) => name.startsWith('/textures/') && name.endsWith('.jpg'),
)
if (textures.length !== 18)
  throw new Error(`Expected the ground photographs, found ${textures.length}`)

const encoded = `export default ${JSON.stringify(assets)};\n`
if (Buffer.byteLength(encoded) > MODULE_BUDGET) {
  throw new Error(`Asset module exceeds ${MODULE_BUDGET} bytes`)
}

await writeFile('dist/server/assets.js', encoded)
await writeFile('dist/server/provenance.js', 'export default null;\n')
await writeFile(
  'dist/server/index.js',
  `import api from './api.js'
import assets from './assets.js'
import provenance from './provenance.js'
const decoded = new Map()
function bytesOf(key, file) {
  let bytes = decoded.get(key)
  if (bytes) return bytes
  const binary = atob(file[0])
  bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  decoded.set(key, bytes)
  return bytes
}

const cacheOf = (pathname) =>
  pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'

export default {
  async fetch(request) {
    const url = new URL(request.url)
    if (url.pathname === '/verification.json' || url.pathname === '/verification.json/') {
      const verified = provenance != null
      const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' }
      const status = verified ? 200 : 503
      if (request.method === 'HEAD') return new Response(null, { status, headers })
      if (request.method !== 'GET')
        return new Response('Method not allowed', { status: 405, headers })
      return Response.json(verified ? provenance : { passed: false }, { status, headers })
    }
    if (url.pathname.startsWith('/api/')) {
      const response = await api.fetch(request)
      if (request.method !== 'HEAD') return response
      return new Response(null, { status: response.status, headers: response.headers })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', {
        status: 405,
        headers: { 'cache-control': 'no-store' },
      })
    }
    const file = assets[url.pathname === '/' ? '/index.html' : url.pathname]
    if (!file) return new Response(request.method === 'HEAD' ? null : 'Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
    const headers = {
      'content-type': file[1],
      etag: '"' + file[2] + '"',
      'x-content-type-options': 'nosniff',
      'cache-control': cacheOf(url.pathname),
    }
    if (request.headers.get('if-none-match') === headers.etag) {
      return new Response(null, { status: 304, headers })
    }
    if (request.method === 'HEAD') return new Response(null, { headers })
    return new Response(bytesOf(url.pathname, file), { headers })
  },
}
`,
)

await mkdir('dist/.openai', { recursive: true })
await writeFile('dist/.openai/hosting.json', await readFile('.openai/hosting.json'))

console.info(
  `Packaged ${Object.keys(assets).length} assets (${rawBytes} bytes raw, ${textures.length} textures) into dist/server/index.js`,
)
