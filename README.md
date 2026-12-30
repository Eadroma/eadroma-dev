# eadroma.dev

[![CI](https://github.com/Eadroma/eadroma-dev/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Eadroma/eadroma-dev/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

The home page of [eadroma.dev](https://eadroma.dev): a launcher for every `x.eadroma.dev` site (and the few external hosts
listed in `EXTERNAL_HOSTS`). One card
per site tells whether it answers, then a table gives the state of the public repositories behind
them (CI on `main`, open pull requests, last commit). Once the owner signs in with Discord, a private
view adds Dependabot alerts and private repositories.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png" />
  <img src="docs/images/home-light.png" alt="The eadroma.dev home page: a summary of the sites that answer, one card per site, and a table of public repositories with their CI state, open pull requests and last commit." width="1280" />
</picture>

<sub>Screenshot of a local build with the example data in `src/fixtures/status.json`, not live
data. It follows your GitHub theme (light or dark).</sub>

## How it works

```mermaid
flowchart LR
  browser([Browser])
  cdn["Vercel CDN<br/>cache 5 min, stale-while-revalidate"]
  status["api/status.ts"]
  owner["api/owner.ts"]
  auth["api/auth/*"]
  sites[("Configured sites<br/>HEAD/GET, 5 s max, in parallel")]
  github[("GitHub GraphQL<br/>one query for all public repos")]
  private[("GitHub<br/>Dependabot alerts, private repos")]
  discord[("Discord OAuth")]

  browser -- "GET /api/status" --> cdn
  cdn -- "expired" --> status
  status --> sites
  status --> github
  browser -- "GET /api/owner (session cookie)" --> owner
  owner -- "never publicly cached" --> private
  browser -- "/api/auth/login" --> auth
  auth --> discord
  discord -- "/api/auth/callback: signed HttpOnly session cookie" --> browser
```

1. `src/config/sites.ts` and `src/config/repos.ts` list the sites and the public repositories to
   show. They are public, versioned, and checked by a test.
2. `api/status.ts` reads that config, checks each site, asks GitHub for the repositories in a single
   GraphQL query, and returns JSON shaped by the contract in `src/types/status.ts`.
3. The front end (`src/pages/Home.tsx`) renders the summary, the cards and the table from that JSON.
   It never talks to GitHub itself.
4. Discord sign-in only gives a session to the account in `OWNER_DISCORD_ID`.
5. `api/owner.ts` checks that session first, then returns the private data.

There is no database: every request reads the live state, and the CDN cache keeps that cheap.

## Public and private data

| Endpoint      | Who            | Cache                                              | Contents                                                |
| ------------- | -------------- | -------------------------------------------------- | ------------------------------------------------------- |
| `/api/status` | anyone         | `public, s-maxage=300, stale-while-revalidate=600` | site checks and the public repositories from the config |
| `/api/owner`  | the owner only | `private, no-store`                                | Dependabot alerts and the repositories in `OWNER_REPOS` |
| `/api/me`     | the owner only | `private, no-store`                                | who is signed in, for the header (401 for anyone else)  |

Why the split:

- The CDN serves the same `/api/status` answer to every visitor for 5 minutes. That keeps GitHub's
  rate limit and the function's run time low, but it also means that response must never contain
  anything private. It only carries what the public config already shows.
- `/api/owner` answers 401 before calling GitHub when there is no valid session, and is never
  cached, so no shared cache can hand it to someone else.
- The private repository names never go in `src/`: everything there ends up in the browser bundle.
  They live in the server-side `OWNER_REPOS` variable, and the server logs skipped entries by
  position, never by name.
- The GitHub token and the Discord secrets stay inside the serverless functions. No secret uses a
  `VITE_` prefix, so none reaches the bundle.

## Stack

- TypeScript (strict), React 19, Vite 6
- Tailwind CSS 4 with design tokens, Figtree and JetBrains Mono, light and dark themes
- i18next, English and French
- Vercel serverless functions (`api/`) on Node 22
- GitHub GraphQL and REST through `fetch`, no SDK
- Vitest with happy-dom, ESLint, Prettier
- GitHub Actions CI with a read-only token and no secret

`vercel.json` sets a strict Content Security Policy and security headers; `vercel.test.ts` checks them.

## Configuration

### Sites and repositories

| File                  | What it holds                                                                                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/config/sites.ts` | the sites, in display order: `id`, `name`, `host` (under eadroma.dev, or listed in `EXTERNAL_HOSTS` in `src/config/validate.ts`), `description` in English and French, `color`, `state` (`live` is checked, `soon` is only announced) |
| `src/config/repos.ts` | the public repositories, in display order: `owner`, `name`, and the `siteId` they deploy, if any                                                                                                                                      |
| `src/config/links.ts` | the portfolio and source code links in the header and footer                                                                                                                                                                          |

`src/config/validate.ts` checks both lists (`npm test`). `api/status` only requests hosts listed in
`sites.ts`, so it cannot be pointed at an arbitrary URL. Private repositories never go in these files.

### Environment variables

All of them are server-only. Set them in the Vercel project settings; for local work, copy
`.env.example` to `.env` (git-ignored). Never prefix them with `VITE_`. The values below are roles,
not examples.

| Variable                | Used by                             | Role                                                                              |
| ----------------------- | ----------------------------------- | --------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`          | `api/status`                        | a **fine-grained, read-only** token, limited to the public repositories shown     |
| `OWNER_GITHUB_TOKEN`    | `api/owner`                         | a second read-only token for the owner view; never replaced by `GITHUB_TOKEN`     |
| `DISCORD_CLIENT_ID`     | `api/auth/*`                        | the Discord application used for owner sign-in                                    |
| `DISCORD_CLIENT_SECRET` | `api/auth/*`                        | that application's secret                                                         |
| `OWNER_DISCORD_ID`      | `api/auth/*`, `api/me`, `api/owner` | the only Discord user ID that gets a session                                      |
| `SESSION_SECRET`        | session cookie                      | signs the session cookie (HMAC); at least 32 characters, or sign-in stays off     |
| `OWNER_REPOS`           | `api/owner`                         | private repositories for the owner view: comma-separated `owner/name`, at most 20 |

Both are fine-grained personal access tokens with **read-only** repository permissions.
`GITHUB_TOKEN` is scoped to the public repositories in `src/config/repos.ts`, with no private
permission. `OWNER_GITHUB_TOKEN` is scoped to every public repository in `src/config/repos.ts` and every
`OWNER_REPOS` repository, since alerts are read on all of them (Metadata, Dependabot alerts, Pull requests, Commit statuses); without
it, the owner view reports GitHub as unavailable. See `docs/DEPLOY.md`, step 2. The app never
writes to GitHub.

If any Discord or session variable is missing, sign-in is simply turned off; the public page keeps
working. Register `https://<your domain>/api/auth/callback` (and your local or preview origin) as a
redirect in the Discord application's OAuth2 settings.

## Run it locally

Requires Node 22 (see `.nvmrc`).

```sh
npm ci
npm run dev        # front end only, with the example data from src/fixtures/status.json
```

To run the API too, use the [Vercel CLI](https://vercel.com/docs/cli) with a filled-in `.env`:

```sh
vercel dev         # front end and api/
```

Checks (the same ones CI runs on every push and pull request):

```sh
npm run format:check
npm run lint
npm test
npm run build
npm run preview    # serves the build with the production headers from vercel.json
```

Every pull request needs a `## Changelog` section in its description: one or two sentences in French
(300 characters at most) on what changes for the owner, or « Aucun changement visible ». The CI fails without it.
Pull requests opened by Dependabot are exempt.
After the merge, `changelog-update.yml` adds that text to [CHANGELOG.md](CHANGELOG.md) (in French): never edit
this file in a pull request.

## Deployment

See [docs/DEPLOY.md](docs/DEPLOY.md).

## License

[MIT](LICENSE) © 2026 Eadroma
