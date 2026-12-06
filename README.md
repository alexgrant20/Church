# GRII Church Management

A Bun workspace for the staff API in `apps/api`, the SvelteKit web app in `apps/web`, and the shared schemas in `packages/shared`. Run the following commands from the repository root with Bun 1.3 or later.

| Command               | Purpose                                                   |
| --------------------- | --------------------------------------------------------- |
| `bun install`         | Install workspace dependencies.                           |
| `bun run dev`         | Start the API and web dev servers together.               |
| `bun run dev:api`     | Start the API in watch mode on `API_PORT` (default 3000). |
| `bun run dev:web`     | Start Vite with `/api` proxied to port 3000.              |
| `bun run build`       | Build the static SPA into `apps/web/build`.               |
| `bun run check`       | Type-check the API, shared package, and web app.          |
| `bun run lint`        | Check formatting and run ESLint.                          |
| `bun run test`        | Run the API and shared Bun tests.                         |
| `bun run test:e2e`    | Run the web Playwright suite.                             |
| `bun run db:generate` | Generate migrations once the API schema exists.           |
| `bun run db:migrate`  | Apply migrations once the migration runner exists.        |
| `bun run db:seed`     | Load development data once the seed script exists.        |

With both dev servers running, `GET /api/health` on the Vite origin returns `{"ok":true}`.
