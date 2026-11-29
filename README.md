# Favorite Order App

Save your favorite restaurant orders and share them with friends and family. Orders are private until you share them, and shared orders show up in a separate Shared tab.

## Project structure

- `client/` - Vue 3 + Ionic front end (Vite, TypeScript, Vitest, ESLint).
- `server/` - NestJS + TypeORM + PostgreSQL REST API (TypeScript).
- `docs/` - Specs and feature documents (see `docs/spec.md` and `docs/features.md`).

## Prerequisites

- Node.js 22.13 or newer
- npm
- PostgreSQL (the server's user needs `CREATE` on the database so it can create its schema and the test schemas)

## Install

```bash
cd client && npm install
cd ../server && npm install
```

## Start the servers

Run each in its own terminal.

API server (default http://localhost:3000):

```bash
cd server
npm run db:check # verify the PostgreSQL settings in server/.env
npm start        # builds, runs migrations, then starts the API
```

On start the server creates the `PG_SCHEMA` schema if needed and applies the TypeORM migrations (tables plus the administrator restaurants and toppings seed data). `npm run dev` recompiles on file changes; restart `npm run start:prod` to pick them up.

#### Migrating data from the old SQLite database

```bash
cd server
npm run migrate:sqlite -- --dry-run   # show row counts only
npm run migrate:sqlite                # copy data/app.db into PostgreSQL
```

The copy runs in one transaction and checks row counts per table; on any error nothing is written. It refuses to run if PostgreSQL already has users unless `--force` is given (which replaces the PostgreSQL data). Use `--sqlite <path>` for another file.

Client dev server (Vite, default http://localhost:5173):

```bash
cd client
npm run dev
```

### Configuration

Server environment variables (read from `server/.env` if present):

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | API port |
| `PG_HOST` | `localhost` | PostgreSQL host |
| `PG_PORT` | `5432` | PostgreSQL port |
| `PG_USER` | `postgres` | PostgreSQL user |
| `PG_PASS` | empty | PostgreSQL password |
| `PG_DATABASE` | `postgres` | PostgreSQL database |
| `PG_SCHEMA` | `public` | Schema holding the app tables (created if missing) |
| `PG_TEST_SCHEMA` | `<PG_SCHEMA>_test` | Throwaway schema used by `npm test` (dropped and recreated) |
| `APP_URL` | `http://localhost:5173` | Client URL used in reset and share links |
| `DATABASE_PATH` | `data/app.db` | Old SQLite file, used only by `migrate:sqlite` |
| `ADMIN_RESTAURANTS` | none | Comma-separated admin-owned restaurants, e.g. `Taco Bell,Subway` |

Client environment configuration:

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_URL` | `http://localhost:3000` in development; `https://api.example.com` in production | Base URL of the API |

Vite loads `client/.env.development` when running `npm run dev` and `client/.env.production` for production builds (including `npm run cap:sync`). Update the production value to the deployed API URL. To override either file locally without committing a change, use `.env.development.local` or `.env.production.local`; these local files take precedence and are ignored by Git. Client environment values are embedded into the build, so set the right value before building for deployment.

## Build

```bash
cd client
npm run build    # type-checks with vue-tsc, then builds to client/dist
npm run preview  # serve the production build locally
```

```bash
cd server
npm run build    # compiles TypeScript to server/dist
npm run start:prod
```

## Native builds (Capacitor)

The client is wrapped with CapacitorJS (`client/capacitor.config.ts`, app id `com.favoriteorders.app`). The native projects are in `client/android` and `client/ios`.

App icons and splash screens are built from `client/src/assets/logo.svg` (the sign) and `client/src/assets/checkerboard.svg` (the background). Run `npm run assets` in `client` to rebuild `client/assets/*.png` and every Android and iOS size. Dark mode gets a darker checkerboard splash screen.

```bash
cd client
npm run cap:sync     # build the web app and copy it into the native projects
npm run cap:android  # sync, then open Android Studio
npm run cap:ios      # sync, then open Xcode (macOS only)
```

Android builds need Android Studio and a JDK. iOS builds need macOS and Xcode. On a device or emulator, set `VITE_API_URL` to an address the device can reach before you build (for example `http://10.0.2.2:3000` on the Android emulator), using the relevant `.env.*.local` override if needed.

## Test, lint and type-check

```bash
# Client
cd client
npm test              # run unit tests once
npm run test:watch    # watch mode
npm run lint          # ESLint (npm run lint:fix to auto-fix)
npm run typecheck

# Server
cd server
npm test              # builds, then runs node --test against PostgreSQL (uses PG_TEST_SCHEMA)
```
