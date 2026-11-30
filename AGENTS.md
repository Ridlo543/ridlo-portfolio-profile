# Deploy (Vercel)

- Project `ridlo-portfolio-profile`, production https://ridlo-portfolio-profile.vercel.app. Pushing `main` deploys production.
- API routes live in `src/pages/api/` with `export const prerender = false`. Do not add a root `api/` folder.
- Env changes only apply to new deployments. Redeploy after changing any env var.
- Redis comes from the Upstash integration (`KV_REST_API_URL`, `KV_REST_API_TOKEN`). If `/api/visitor` returns `fallback: true`, check `vercel integration list` for the resource status before touching code. On 2026-12-01 the resource was `Uninstalled` while its env names still existed; the fix was disconnect, connect a new resource, redeploy.
- Right after a deploy, a route can return 404 for a short while. Retry before diagnosing.
- Secret env values cannot be pulled with `vercel env pull` or `vercel env run`; empty output there does not mean the variable is missing.

## Check after every deploy

- `GET /api/visitor` returns `"ok":true,"fallback":false` (adds one visitor to the count).
- `GET /api/chat` returns `"modelConfigured":true,"redisConfigured":true`.
