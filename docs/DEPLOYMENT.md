# Deployment

Expected public URL: https://terra.andreibautin94.chatgpt.site

The existing Site keeps project id `appgprj_6b0b0775e1cc81919a6e1b13b20e2a5f`. Source `.openai/hosting.json` names that id and does not declare a static directory. This repository does not create a Site, publish, or call a paid API. The parent release owns the actual deploy.

`pnpm build` still typechecks, writes the Vite client to `dist/`, and writes the API-only bundle to `dist-server/worker.js`. `scripts/package-worker.mjs` then copies that bundle to `dist/server/api.js` and embeds every other client file, including `sw.js` and the ground photographs, in `dist/server/assets.js`. `dist/server` and `dist/.openai` are skipped while collecting. The raw embed stops at 8MB and the base64 module at 12MB. The client is about 3.2MB uncompressed, so the photographs stay inside that budget.

`dist/server/index.js` is the same-origin fetch handler. `/api/` goes to the copied worker. Missing files are 404. A method other than GET or HEAD on a file is 405. HEAD responses have no body. HTML is `no-cache`. Files under `/assets/` are immutable. Other public files, including textures, are `no-cache` and carry an etag. API responses stay `no-store`.

`/verification.json` reads `dist/server/provenance.js`. Each ordinary build writes `export default null`, so the route answers 503 with `{ "passed": false }` and `no-store`. That is not a claim that the build was verified. The parent release gate replaces the provenance module with the checked commit and hashes before a release.

`scripts/check-worker-artifact.mjs` calls the packaged handler and the standalone `dist-server/worker.js` with `Request` and `Response` only. Dev and preview still serve the page and `/api` together on port 5185. `BASE_PATH` stays `/` unless a deploy sets it; GitHub Pages is a separate path and is not this Site package.
