# Deployment

Expected public URL: https://terra.andreibautin94.chatgpt.site

The existing Site keeps project id `appgprj_6b0b0775e1cc81919a6e1b13b20e2a5f`. Source `.openai/hosting.json` names that id and does not declare a static directory. This repository does not create a Site, publish, or call a paid API. The parent release owns the actual deploy.

Terra is a planet explorer. Planets are generated in the browser (the page and its build workers) from the seed in the link; the host serves files and answers health, nothing more. The survival game and its POST API are retired: `/api/terra/new`, `/act` and `/simulate` answer 410 for any method, read no body, and send no CORS header. Their source is kept only in the archive branch `preserve/terra-survival-20261128`; there is no flag or hidden route that serves them.

`pnpm build` still typechecks, writes the Vite client to `dist/`, and writes the API bundle (`src/server/worker.ts`: health and the 410s) to `dist-server/worker.js`. `scripts/package-worker.mjs` then copies that bundle to `dist/server/api.js` and embeds every other client file, including `sw.js` and the ground photographs, in `dist/server/assets.js`. `dist/server` and `dist/.openai` are skipped while collecting. The raw embed stops at 8MB and the base64 module at 12MB. The client is about 3.2MB uncompressed, so the photographs stay inside that budget.

`dist/server/index.js` is the same-origin fetch handler. `/api/` goes to the copied worker. Missing files are 404. A method other than GET or HEAD on a file is 405. HEAD responses have no body. HTML is `no-cache`. Files under `/assets/` are immutable. Other public files, including textures, are `no-cache` and carry an etag. API responses stay `no-store`.

`/verification.json` reads `dist/server/provenance.js`. Each ordinary build writes `export default null`, so the route answers 503 with `{ "passed": false }` and `no-store`. That is not a claim that the build was verified. The parent release gate replaces the provenance module with the checked commit and hashes before a release.

`scripts/check-worker-artifact.mjs` calls the packaged handler and the standalone `dist-server/worker.js` with `Request` and `Response` only. It checks every page, asset, MIME type, cache rule, etag revalidation and service-worker precache entry; that health says explorer with browser generation; that each retired route is 410 for POST, GET and OPTIONS with no origin granted and nothing computed; and that no survival code is in the API bundle.

Dev and preview serve only the page, on `127.0.0.1:5185`; there is no `/api` middleware and no API proxy. `start-app.bat` waits until that page answers 200 with the explorer's `<title>`, then opens it (`--no-open` exits instead). `BASE_PATH` stays `/` unless a deploy sets it.

GitHub Pages is a separate path and is not this Site package. It builds with its original base path only; it is not pointed at any API host, and the built CSP refuses one: the strict-CSP plugin fails a build whose `connect-src` is anything but `'self'`.

The integrating release rebuilds from main; never deploy a worker worktree artifact directly. `pnpm deploy:prepare` requires clean committed source, runs the full gate with root asset paths, hashes shipped assets and modules, then fills the live `verification.json` receipt. The pre-push hook runs this release gate and the dependency audit, failing when pnpm is missing. The asset wrapper lazily caches decoded bytes for its finite asset set, uses a loop rather than a per-character callback on the cold path, and never decodes a HEAD response.
