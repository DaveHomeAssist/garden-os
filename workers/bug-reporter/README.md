# Garden OS Bug Reporter Worker

Cloudflare Worker (free tier) that receives in-game bug reports from Garden OS Story Mode and creates labeled GitHub Issues on `DaveHomeAssist/garden-os`.

## Endpoints

- `GET /health` — returns `{ ok: true, service: "garden-os-bug-reporter", configured: boolean }`
- `OPTIONS /report` — CORS preflight for allowed origins
- `POST /report` — validates payload (<= 16 KB, non-empty `text`, honeypot `website`), applies IP rate limit (5 per 10 minutes), and opens a GitHub Issue labeled `player-bug`

## Allowed Origins

- `https://davehomeassist.github.io`
- `https://garden.mixmash.games`
- `https://mixmash.games`
- `https://www.mixmash.games`
- `http://localhost:*` and `http://127.0.0.1:*`

## Deploy Steps

1. Create a **fine-grained GitHub Personal Access Token** scoped **only** to `DaveHomeAssist/garden-os` with repository permission **Issues: Read and write** (no other repos or scopes).
2. Authenticate Wrangler with Cloudflare:
   ```bash
   npx wrangler login
   ```
3. Store the GitHub token as a Worker secret:
   ```bash
   cd workers/bug-reporter
   npx wrangler secret put GITHUB_TOKEN
   ```
4. Deploy the Worker:
   ```bash
   npx wrangler deploy
   ```
5. Set `DEFAULT_BUG_REPORT_ENDPOINT` in `story-mode/src/ui/bug-reporter.js` to your deployed `https://garden-os-bug-reporter.<subdomain>.workers.dev` URL.

## Local Unit Tests

```bash
node --test workers/bug-reporter/src/index.test.js
```
