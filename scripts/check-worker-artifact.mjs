import { readFile } from 'node:fs/promises'

const site = await import('../dist/server/index.js')
const api = await import('../dist-server/worker.js')
const fetchSite = site.default.fetch
const fetchApi = api.default.fetch
const failures = []
const expect = (ok, message) => {
  if (!ok) failures.push(message)
}
const origin = 'https://terra.local'

const page = await fetchSite(new Request(`${origin}/`))
expect(page.status === 200, `GET / status ${page.status}`)
expect(page.headers.get('content-type') === 'text/html; charset=utf-8', 'index mime')
expect(page.headers.get('cache-control') === 'no-cache', 'index cache')
const html = await page.text()
expect(html.includes('planet'), 'index is the planet page')
const script = html.match(/\/assets\/[^"]+\.js/)?.[0]
expect(Boolean(script), 'hashed script referenced')
const style = html.match(/\/assets\/[^"]+\.css/)?.[0]

const asset = await fetchSite(new Request(`${origin}${script}`))
expect(asset.status === 200, 'hashed script status')
expect(asset.headers.get('content-type') === 'text/javascript; charset=utf-8', 'script mime')
expect(asset.headers.get('cache-control') === 'public, max-age=31536000, immutable', 'script cache')
const etag = asset.headers.get('etag')
const cached = await fetchSite(
  new Request(`${origin}${script}`, { headers: { 'if-none-match': etag ?? '' } }),
)
expect(cached.status === 304, `asset revalidation ${cached.status}`)
expect((await cached.text()) === '', '304 has no body')

if (style) {
  const css = await fetchSite(new Request(`${origin}${style}`))
  expect(css.status === 200, 'hashed css status')
  expect(css.headers.get('content-type') === 'text/css; charset=utf-8', 'css mime')
  expect(css.headers.get('cache-control') === 'public, max-age=31536000, immutable', 'css cache')
}

const photo = await fetchSite(new Request(`${origin}/textures/grass-color.jpg`))
expect(photo.status === 200, 'texture status')
expect(photo.headers.get('content-type') === 'image/jpeg', 'jpeg mime')
expect(photo.headers.get('cache-control') === 'no-cache', 'texture cache')
expect(Boolean(photo.headers.get('etag')), 'texture etag')
expect((await photo.arrayBuffer()).byteLength > 1000, 'texture bytes kept')

const icon = await fetchSite(new Request(`${origin}/icons/icon-192.png`))
expect(icon.status === 200, 'png status')
expect(icon.headers.get('content-type') === 'image/png', 'png mime')
expect(icon.headers.get('cache-control') === 'no-cache', 'png cache')

const manifest = await fetchSite(new Request(`${origin}/manifest.webmanifest`))
expect(manifest.status === 200, 'manifest status')
expect(manifest.headers.get('content-type') === 'application/manifest+json', 'manifest mime')

const worker = await fetchSite(new Request(`${origin}/sw.js`))
expect(worker.status === 200, 'service worker status')
const workerSource = await worker.text()
expect(workerSource.includes('planet-generator'), 'service worker kept')
const precache = JSON.parse(workerSource.match(/const PRECACHE = (\[[^\n]*\])/)?.[1] ?? '[]')
expect(precache.length >= 30, 'complete service worker precache declared')
for (const entry of precache) {
  const response = await fetchSite(new Request(new URL(entry, origin + '/')))
  expect(response.status === 200, `precache file ${entry}: ${response.status}`)
  expect((await response.arrayBuffer()).byteLength > 0, `precache bytes ${entry}`)
}

const head = await fetchSite(new Request(`${origin}/`, { method: 'HEAD' }))
expect(head.status === 200, `HEAD / ${head.status}`)
expect((await head.text()) === '', 'HEAD / has no body')
const headPhoto = await fetchSite(
  new Request(`${origin}/textures/grass-color.jpg`, { method: 'HEAD' }),
)
expect(headPhoto.status === 200, 'HEAD texture')
expect((await headPhoto.text()) === '', 'HEAD texture has no body')
expect(headPhoto.headers.get('content-type') === 'image/jpeg', 'HEAD texture mime')

const missing = await fetchSite(new Request(`${origin}/textures/missing.jpg`))
expect(missing.status === 404, `missing asset ${missing.status}`)
const missingHead = await fetchSite(
  new Request(`${origin}/textures/missing.jpg`, { method: 'HEAD' }),
)
expect(missingHead.status === 404 && (await missingHead.text()) === '', 'missing HEAD has no body')
const posted = await fetchSite(new Request(`${origin}/`, { method: 'POST' }))
expect(posted.status === 405, `POST page ${posted.status}`)
const putPhoto = await fetchSite(
  new Request(`${origin}/textures/grass-color.jpg`, { method: 'PUT' }),
)
expect(putPhoto.status === 405, `PUT texture ${putPhoto.status}`)

const health = await fetchSite(new Request(`${origin}/api/health`))
expect(health.status === 200, `health ${health.status}`)
expect(health.headers.get('cache-control') === 'no-store', 'api no-store')
const healthBody = await health.json()
expect(
  healthBody.ok === true &&
    healthBody.app === 'terra' &&
    healthBody.mode === 'explorer' &&
    healthBody.generation === 'browser' &&
    healthBody.writes === 0,
  'health says explorer, generated in the browser',
)
const headApi = await fetchSite(new Request(`${origin}/api/health`, { method: 'HEAD' }))
expect(headApi.status === 200, `HEAD health ${headApi.status}`)
expect((await headApi.text()) === '', 'HEAD API has no body')

// The survival game is retired from this host: its routes are gone (410)
// for any method, nothing is computed, and no origin is granted access.
for (const route of ['/api/terra/new', '/api/terra/act', '/api/terra/simulate']) {
  for (const method of ['POST', 'GET', 'OPTIONS']) {
    const retired = await fetchSite(
      new Request(`${origin}${route}`, {
        method,
        headers: {
          origin: 'https://andreibautin.github.io',
          'content-type': 'application/json',
          'access-control-request-method': 'POST',
        },
        ...(method === 'POST' ? { body: JSON.stringify({ seed: '83tzj46' }) } : {}),
      }),
    )
    expect(retired.status === 410, `${method} ${route} ${retired.status}`)
    expect(retired.headers.get('access-control-allow-origin') === null, `${route} grants no origin`)
    const gone = await retired.json()
    expect(
      gone.ok === false && gone.error === 'retired' && !('world' in gone),
      `${route} computes nothing`,
    )
  }
}
const unknown = await fetchSite(new Request(`${origin}/api/anything`))
expect(unknown.status === 404, `unknown api ${unknown.status}`)
const bundled = await readFile('dist-server/worker.js', 'utf8')
for (const marker of ['harvest-tree', 'sharp-axe', 'Not in a camp', 'campfire'])
  expect(!bundled.includes(marker), `no survival code in the API bundle (${marker})`)

const pure = await fetchApi(new Request(`${origin}/api/health`))
expect(pure.status === 200, 'standalone api health')
expect((await pure.json()).mode === 'explorer', 'standalone explorer')

const receipt = await fetchSite(new Request(`${origin}/verification.json`))
expect(receipt.status === 503, `verification ${receipt.status}`)
expect(receipt.headers.get('cache-control') === 'no-store', 'verification no-store')
const receiptBody = await receipt.json()
expect(receiptBody.passed === false, 'ordinary build is not verified')
const headReceipt = await fetchSite(new Request(`${origin}/verification.json`, { method: 'HEAD' }))
expect(headReceipt.status === 503, `HEAD verification ${headReceipt.status}`)
expect((await headReceipt.text()) === '', 'HEAD verification has no body')

const hosting = JSON.parse(await readFile('dist/.openai/hosting.json', 'utf8'))
const source = JSON.parse(await readFile('.openai/hosting.json', 'utf8'))
expect(hosting.project_id === 'appgprj_6b0b0775e1cc81919a6e1b13b20e2a5f', 'site id')
expect(!('static' in hosting) && !('static' in source), 'static omitted')
expect(JSON.stringify(hosting) === JSON.stringify(source), 'manifest copy')

if (failures.length > 0) {
  console.error(failures.join('\n'))
  process.exit(1)
}
console.info('Worker artifact routes, MIME, and explorer API passed. Verification stays unpassed.')
