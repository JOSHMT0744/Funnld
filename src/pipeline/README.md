# Pipeline

A private sales pipeline for one person, built into a Next.js app. The
board is drawn as a funnel. Companies sit at the top as suspected targets,
and the people you reach at them move down through each stage. Every lead
can be disqualified at any stage, with a reason. Claude can work with it
over MCP: researching companies, adding people, logging notes and moving
leads along. The data is plain CSV.

## What it does

- **Companies and people.** A company is a *suspected target*, the first
  stage, and stays there. Adding the person to talk to at a company
  qualifies it: people start at *Qualified lead* and move on from there,
  filed under their company. Each person has contact details (email, phone,
  LinkedIn, postal address), a next step, standing notes and dated notes,
  and a last action worked out from their history.
- **Best way to reach them.** Each person's next step can say how: email,
  LinkedIn, phone or letter (`channels.ts`). While that way's contact
  detail is missing, the next step reads "Find their email address first",
  and Claude can list who needs one (`list_leads` with `find_first`).
- **Stages.** There are nine, each with a "move on when" rule
  (`stages.ts`). The board shows them as a centred pyramid of bars;
  clicking a bar opens that stage's folder in place.
- **Chutes.** Every company and person has ✕ to disqualify it where it
  stands, with a reason. Each stage suggests its own reasons, and you can
  type any other. For a person, it can drop their company too. Each bar
  shows how many dropped out at it, each folder ends with "Disqualified
  here", and **Bring back** undoes it. Parked is a status too: a lead keeps
  the stage it reached.
- **Outreach strip.** The last 30 days as squares, each bluer the closer
  that day came to the daily outreach target.
- **Targeting.** An ideal customer profile (ICP), a daily outreach target
  and a weekly research target. The page turns the profile into a research
  prompt you can paste into Claude. Companies that research adds wait in
  Suspected target marked *to review*, with a fit score (1–5) and a
  reason, for **Keep** or **Reject**.
- **No duplicates.** Companies are matched by name, ignoring "Ltd", "Inc"
  and the like, or by website domain, whatever their status.
- **Share links.** Read-only links with no login, to the whole funnel or
  one lead. Each lasts a day, a week, a month or until revoked. Notes,
  values and profile links show only if the link allows them; email,
  phone and address never do.
- **Import and export** of both CSV files. A backup is taken before any
  import or delete.
- **MCP server** at `/pipeline/mcp`, for Claude Code (fixed token) and
  Claude's chat apps (OAuth). It has these tools:
  - `funnel_summary`, `list_leads`, `get_lead`
  - `add_company`, `add_person`, `update_lead`, `move_stage`
  - `disqualify`, `set_status`, `log_note`, `export_csv`
  - for research: `get_target_profile`, `check_companies`, `add_companies`

  There's also a `research_companies` prompt. Nothing can be deleted over
  MCP, and it can't make share links.

## Where it lives

| Path | What |
| --- | --- |
| `src/pipeline/` | Everything that isn't a page: the store, auth, sessions, shares, OAuth, the MCP server, stats, settings |
| `src/app/(pipeline)/` | The pages, server actions and API routes under `/pipeline` (a route group, so the folder name isn't in URLs) |
| `src/app/.well-known/oauth-*` | OAuth discovery metadata, which has to sit at the site root |
| `src/proxy.ts` | Calls `pipelineGate` (`gate.ts`) first, to send signed-out visitors to the sign-in page |
| `deploy/pipeline-secrets.mjs` | Makes the passphrase hash, the session secret and the MCP token |
| `deploy/pipeline-backup.sh` | Copies the data out of its Docker volume, for a nightly timer |

Key files in `src/pipeline/`:

- `store.ts`: the CSV store. All writes go through one queue (`serially`)
  and are atomic: each file is written to a temporary file, then renamed.
- `csv.ts`: CSV reading and writing, with spreadsheet formula injection
  guarded against.
- `stages.ts`: the stages, statuses and suggested chute reasons. Edit this
  to change your funnel.
- `channels.ts`: the ways to reach a person, and the contact detail each
  needs.
- `stats.ts`: stage figures, last actions, outreach counts.
- `auth.ts`, `session.ts`, `gate.ts`: sign-in, signed session cookies and
  the proxy check.
- `shares.ts`: share links, stored as hashes only.
- `oauth.ts`, `oauth-http.ts`: the OAuth 2.1 authorization server for MCP
  clients.
- `mcp.ts`: the MCP tools and prompt.
- `targeting.ts`, `settings.ts`: the ICP, the targets and the research
  prompt.
- `config.ts`: owner name, currency, time zone and locale.

## Setting it up

1. Make the secrets, and put them in `.env.local` (or wherever your host
   keeps its environment):

   ```bash
   node deploy/pipeline-secrets.mjs              # PIPELINE_PASSWORD_HASH, PIPELINE_SESSION_SECRET
   node deploy/pipeline-secrets.mjs --mcp-token  # PIPELINE_MCP_TOKEN (optional, for Claude Code)
   ```

   Without the first two, `/pipeline` stays locked.
2. Optionally, set:

   | Variable | Default | |
   | --- | --- | --- |
   | `PIPELINE_DATA_DIR` | `./data` | Where the CSV and JSON files go |
   | `PIPELINE_OWNER_NAME` | none | Shown on share links ("Shared by Sam") and to Claude |
   | `NEXT_PUBLIC_PIPELINE_CURRENCY` | `GBP` | ISO 4217 code for deal values |
   | `NEXT_PUBLIC_PIPELINE_TIME_ZONE` | `Europe/London` | When a day starts, for the outreach strip |
   | `NEXT_PUBLIC_PIPELINE_LOCALE` | `en-GB` | Number and date formats |

   The `NEXT_PUBLIC_` ones are fixed when the app is built.
3. Visit `/pipeline` and sign in with the passphrase.

### What it expects from the host app

The pages use Tailwind CSS 4 and a few CSS variables, which the host app
sets on a parent element:

- `--grid`: the layout unit (one grid cell, e.g. `24px`). All sizes are
  multiples of it.
- `--cap`: the font's cap height as a share of its size (e.g. `0.7`), so
  text sizes are given in cap heights.
- `--theme`: the accent colour (e.g. `#19539a`).
- `--safe-x`, `--safe-top`: the safe-area insets, rounded to the grid.

It also expects `--font-sans` and `--font-mono` in the Tailwind theme,
and a rule that makes the page white while the pipeline is shown:

```css
html:has([data-pipeline]),
html:has([data-pipeline]) body {
  background: #fff;
}
```

The logo is in `src/app/(pipeline)/logo.tsx`: replace it with yours. Pages are rendered per request, so the app
runs with `cacheComponents` (Next.js 16), and `/pipeline` must not be
cached.

## Connecting Claude

The **Claude** page on the board shows the address to use, and lists the
apps you've connected, each with Disconnect.

- **Claude chat** (web, desktop, mobile): Settings → Connectors → Add
  custom connector, with the address `https://<your-site>/pipeline/mcp`.
  Claude registers itself and sends you to an approval page, which you
  only see when signed in.
- **Claude Code**:

  ```bash
  claude mcp add --transport http pipeline https://<your-site>/pipeline/mcp \
    --header "Authorization: Bearer <PIPELINE_MCP_TOKEN>"
  ```

## Security

- There is one account: the passphrase is stored only as a scrypt hash.
  Sessions are HMAC-signed cookies that last 30 days; a new session secret
  signs everyone out.
- Every page and server action checks the session itself; the proxy only
  saves rendering them first. Pages are `noindex`.
- Share-link tokens, OAuth codes and OAuth tokens are random. They're
  stored only as SHA-256 hashes, so a link or token is shown once, when it
  is made.
- OAuth:
  - PKCE S256 only, with single-use codes that last 5 minutes.
  - Access tokens last 1 hour. Refresh tokens last 60 days and rotate;
    reusing an old one is refused.
  - Redirects must be https, or http to localhost.
  - Registering grants nothing until the owner approves the client. At
    most 50 clients can wait unapproved; the oldest goes first.
- The fixed MCP token is compared as a hash, in constant time.
- CSV cells that start with `=`, `+`, `-` or `@` are escaped on export, so
  spreadsheets don't run them as formulas.

## Data

All files are in `PIPELINE_DATA_DIR`:

- `deals.csv`: every company and person as it is now. Columns are listed
  in `DEAL_COLUMNS` in `store.ts`.
- `events.csv`: every add, move, status change, edit and note. Rows are
  only ever added; each lead's history and last action come from it.
- `settings.json`: the ICP and the targets.
- `shares.json`, `oauth.json`: share links, and OAuth clients and tokens,
  all as hashes.
- `backups/`: copies taken before each import or delete.

Back up the folder; `deploy/pipeline-backup.sh` does it for a Docker
volume.
