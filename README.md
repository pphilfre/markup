# Markup

**A Markdown workspace for notes, projects, and visual thinking.**

Write a first draft, connect your research, and turn ideas into tasks without leaving your notebook. Markup runs in the browser and as a Tauri desktop app, with local device storage and optional account sync.

[Open Markup](https://markup.freddiephilpot.dev) · [Desktop downloads](https://github.com/pphilfre/markup/releases) · [Changelog](CHANGELOG.md)

![Markup workspace with a rendered Markdown note, folders, tabs, outline, and linked documents](docs/images/workspace.png)

## Make room for your work

- **Write your way.** Switch between Live, Source, Split, and Preview. Use Markdown formatting, task checkboxes, tables, syntax-highlighted code, Mermaid diagrams, and math.
- **Keep ideas connected.** Link notes, follow backlinks, browse the knowledge graph, and use the inspector for outlines, properties, related documents, and device history.
- **Organise by workspace and project.** Group documents into folders, pin favourites, add tags, reopen recent files, and move between workspaces without losing your open tabs.
- **Plan alongside your notes.** Turn selected text into a linked task. Work in task lists or boards with priorities, dates, custom columns, filters, and drag-and-drop.
- **Think visually.** Sketch on whiteboards, build mind maps, select and move groups of objects, and annotate PDFs.
- **Find your place quickly.** Search notes, text, folders, projects, tasks, and commands with Ctrl/Cmd+K. Use the breadcrumb arrows to retrace your navigation.
- **Bring work in and take it out.** Import Markdown, text, boards, mind maps, canvases, and PDFs. Export notes as Markdown, JSON, HTML, or through the PDF print flow; keep visual documents in their editable formats.
- **Use AI when you need it.** Attach notes for context, choose an OpenRouter model, or request precise note edits that you can review, apply, and undo. AI requires sign-in and a server-side API key.

![Markup task board showing To do, In progress, and Done columns, task priorities, search, and filters](docs/images/task-board.png)

Screenshots show the current interface with sample documents. Themes, typography, navigation, and panel layouts are configurable.

## What's new in v2.0.0

A more flexible workspace, clearer setup flows, back/forward navigation, consistent menus and dialogs, better task workflows, and improved behaviour in narrow windows. This release also strengthens account and private-share access checks, protects board and canvas data during sync, and improves PDF recovery and export handling.

See [CHANGELOG.md](CHANGELOG.md) for release history.

## Storage, sync, and privacy

Your workspace is saved on the current device in IndexedDB. Closing a tab keeps its document; deleting a document sends it to Trash. Device history retains up to ten recoverable snapshots per document where supported. Browser storage is not a substitute for backups: export important work before clearing site data or changing devices.

Account sync supports **Convex** (the default backend) or **PostgreSQL with Prisma**. Sign-in uses **WorkOS AuthKit**. Cloud sync, sharing, and online PDFs need their configured backend and account; the core local workflow can be used without signing in.

The desktop app can mirror text-based documents to a local folder using `.md`, `.canvas`, `.mindmap`, and `.kanban` files. Local-only files, their board cards, linked tasks, and local trash contents are excluded from cloud transport. Check the save indicators to distinguish device storage, account sync, and folder mirroring.

Private shares require the owner or a verified invited email. Public shares can be opened through their link. AI context is sent to the configured OpenRouter service when you submit a request.

**Self-hosted Convex selection is currently unavailable** because custom deployment authentication is not implemented. An old custom URL will not silently select hosted sync. For a self-hosted installation, use the PostgreSQL deployment path below.

## Run locally

### Requirements

- Node.js **22.13 or newer within the Node 22 line**, or Node **24+**, and npm.
- Convex **or** PostgreSQL for account-backed features.
- WorkOS application credentials for sign-in and sharing.
- Optional: an OpenRouter API key for AI.
- Desktop only: Rust **1.90+** and the [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system.

### Install

```bash
git clone https://github.com/pphilfre/markup.git
cd markup
npm ci
npx prisma generate
```

Create `.env.local` using the values for your chosen backend. Keep credentials out of source control.

### Option A: Convex

```dotenv
NEXT_PUBLIC_DB_PROVIDER=convex
NEXT_PUBLIC_CONVEX_URL=https://your-deployment.convex.cloud

WORKOS_CLIENT_ID=client_...
WORKOS_API_KEY=sk_...
WORKOS_COOKIE_PASSWORD=your-random-secret-at-least-32-characters
NEXT_PUBLIC_WORKOS_REDIRECT_URI=http://localhost:3000/callback

# Optional
OPENROUTER_API_KEY=sk-or-...
```

Run `npx convex dev` to configure a development deployment if you do not already have one. Set `WORKOS_CLIENT_ID` in that Convex deployment to the same client ID used by the web app, then run:

```bash
npm run dev
```

This starts the Convex development process and the Next.js development server together. Open [localhost:3000](http://localhost:3000).

### Option B: PostgreSQL

```dotenv
NEXT_PUBLIC_DB_PROVIDER=postgres
DATABASE_URL=postgresql://user:password@localhost:5432/markup

WORKOS_CLIENT_ID=client_...
WORKOS_API_KEY=sk_...
WORKOS_COOKIE_PASSWORD=your-random-secret-at-least-32-characters
NEXT_PUBLIC_WORKOS_REDIRECT_URI=http://localhost:3000/callback

# Optional
OPENROUTER_API_KEY=sk-or-...
```

Apply the checked-in database migrations, then start Next.js without the Convex development process:

```bash
npx prisma migrate deploy
npm run dev:next
```

Open [localhost:3000](http://localhost:3000). Use `npx prisma migrate dev` only when developing a new database migration.

### Configure WorkOS

Register the callback URL in your WorkOS environment and use matching credentials across the frontend, API, and Convex deployment. New Convex deployments use the issuer `https://api.workos.com/user_management/<client-id>`. Environments using the legacy issuer `https://api.workos.com/` must include an `aud` claim matching `WORKOS_CLIENT_ID`.

For private note invitations, preserve existing JWT template claims and add:

```jsonc
{
  "markup_email": {{ user.email }},
  "markup_email_verified": {{ user.email_verified }}
}
```

Invitees need a verified email address and a refreshed session. See the [WorkOS JWT template documentation](https://workos.com/docs/authkit/jwt-templates).

## Develop and validate

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run Next.js and Convex development processes together. |
| `npm run dev:next` | Run only Next.js; use this for PostgreSQL. |
| `npm test` | Run the local regression suite. |
| `npm run typecheck` | Check TypeScript without emitting files. |
| `npm run lint` | Run ESLint. |
| `npm run build` | Generate Prisma and create the production frontend build. |
| `npm run start` | Serve the production web build. |
| `npm run build:convex` | Deploy Convex and build the frontend. |
| `npm run tauri:dev` | Start Convex development and Tauri together. |
| `npm run tauri:dev:only` | Start Tauri using the configured backend. |
| `npm run build:tauri` | Prepare the static desktop frontend. |
| `npm run tauri:build -- --no-bundle` | Compile the desktop executable without installers. |

Tests, type checking, linting, and frontend builds do not deploy a database. `build:convex` explicitly deploys a backend. Native installers and updater signing require the release toolchain and signing secrets.

The PDF worker is generated automatically by the Next.js configuration from the annotator's matching PDF.js dependency. Do not edit or commit `public/pdf.worker.min.mjs`.

### Repository map

```text
convex/                    Convex schema, authentication, and backend functions
prisma/                    PostgreSQL schema and migrations
src/app/                   Next.js routes, API handlers, and application styles
src/components/editor/     Markdown source, live editing, and rendering
src/components/workspace/  Navigation, projects, tasks, and document controls
src/components/shell/      Dialogs, search, canvases, PDFs, and sharing
src/lib/                   State, persistence, sync, and domain logic
src-tauri/                 Desktop application and capabilities
scripts/                   Development, build, and release helpers
tests/                     Regression tests
docs/images/               README screenshots
```

## Deploy

### Web and Vercel

Choose the backend through `NEXT_PUBLIC_DB_PROVIDER` at build time. Configure account credentials and the matching callback URL for each environment.

The repository's Vercel entry point is `npm run build:vercel`:

| Deployment | Behaviour |
| --- | --- |
| Production with a production `CONVEX_DEPLOY_KEY` | Deploy Convex and build the frontend once. |
| Preview with a preview `CONVEX_DEPLOY_KEY` | Create an isolated preview backend and build once. |
| Preview with an existing Convex URL or production key | Build against the existing backend without deploying backend changes. An explicit URL takes precedence. |
| PostgreSQL | Build the frontend without running Convex. Configure the database and migrations separately. |

Keep production keys scoped to Production. A frontend-only preview uses the existing backend's functions and data. See [Convex preview deployment setup](https://docs.convex.dev/production/hosting/vercel#preview-deployments) for isolated backends.

For PostgreSQL upgrades, run `npx prisma migrate deploy`, generate the Prisma client, and deploy the web build. For Convex upgrades, deploy the updated schema and functions with the matching WorkOS environment before distributing the new frontend.

### Docker

The included Compose setup runs PostgreSQL and the web app. Put your WorkOS values in `.env`, use a callback URL reachable at the exposed application address, and start it with:

```bash
docker compose up -d --build
```

The default Compose port is **3001**: open [localhost:3001](http://localhost:3001) and configure `NEXT_PUBLIC_WORKOS_REDIRECT_URI=http://localhost:3001/callback` and `NEXT_PUBLIC_SITE_URL=http://localhost:3001` for local use. Change the example database password before deploying beyond your own machine. The entrypoint applies database migrations at startup.

To build an image directly:

```bash
docker build -t markup:local .
```

Published images are available in [GitHub Container Registry](https://github.com/pphilfre/markup/pkgs/container/markup); use an existing published tag. In-app update notices do not update a running container: pull or rebuild the image and recreate the container.

### Desktop

Download a published installer from [GitHub Releases](https://github.com/pphilfre/markup/releases), or use the desktop commands above after installing the native toolchain. Set `NEXT_PUBLIC_API_URL` when a desktop build should use a backend other than the default hosted API. Public configuration is embedded at build time.

Pushing a version tag starts the desktop installer and Docker release workflows. To prepare a version change, edit `version.json` and run `npm run sync-version`.

## Upgrading existing workspaces

The first project migration saves an untouched IndexedDB backup under `markup-backup-before-projects-v1`. Existing document IDs are retained; legacy board content is migrated into shared task records. Unreadable board content is preserved for recovery instead of being replaced with an empty board.

Export important work before upgrading, and deploy the matching backend changes before distributing the frontend. Device history and browser backups stay on that device.

## License and credits

[Apache License 2.0](LICENSE). Built by [Freddie Philpot](https://freddiephilpot.dev) · [GitHub](https://github.com/pphilfre).
