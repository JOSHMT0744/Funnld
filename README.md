# Funnld

A private sales funnel for one person, with an MCP server so Claude can do
the legwork: research companies that fit your ideal customer profile, add
the people to talk to, log what happened and move leads along.

- **A funnel you can see.** Nine stages drawn as a pyramid. Companies sit
  at the top as suspected targets; the people you reach at them move down
  through each stage, filed by company.
- **A chute at every level.** Disqualify any company or person where it
  stands, with a reason. Each stage shows how many dropped out, and Bring
  back undoes it.
- **Targeting.** Fill in your ideal customer profile, and Funnld turns it
  into a research prompt for Claude. What research finds waits for Keep or
  Reject, with a fit score and the reason. Duplicates are refused.
- **Daily outreach target.** A strip of the last 30 days, bluer the closer
  each day came to your target.
- **Claude, over MCP.** Claude chat connects with OAuth; Claude Code
  connects with a token. It can list, add, update, move, disqualify and
  log notes, and check and bulk-add companies for research. It can't
  delete anything.
- **Share links.** Read-only links without a login, for a cofounder or
  adviser, that expire when you choose.
- **Plain CSV.** Your data is two CSV files you can export, import and back
  up. There's no database.

Built with Next.js 16, React 19 and Tailwind CSS 4.

## Quick start

```bash
git clone https://github.com/kemma011-209/Funnld.git
cd Funnld
npm install
npm run secrets              # asks for a passphrase, prints two settings
```

Put the two printed lines in `.env.local`, then:

```bash
npm run dev
```

Open http://localhost:3000, sign in with your passphrase, and add a company.

## Running it on a server

```bash
cp .env.example .env          # and fill it in (npm run secrets)
docker compose up -d --build
```

This serves on `127.0.0.1:3000`. Put HTTPS in front of it with Caddy, nginx
or a tunnel: sign-in cookies and Claude's OAuth both need it. Your data is
kept in the `funnld-data` volume. `deploy/pipeline-backup.sh` copies it out,
and its header shows how to run it nightly.

## Connecting Claude

- **Claude chat** (web, desktop, mobile): open Settings → Connectors → Add
  custom connector, and enter `https://<your-site>/pipeline/mcp`. Claude
  sends you to an approval page; sign in and click Allow.
- **Claude Code**: make a token with `npm run secrets -- --mcp-token` and
  put it in your environment as `PIPELINE_MCP_TOKEN`. Then:

  ```bash
  claude mcp add --transport http funnld https://<your-site>/pipeline/mcp \
    --header "Authorization: Bearer <PIPELINE_MCP_TOKEN>"
  ```

The **Claude** page in the app shows the address to use and lists
connected apps, each with Disconnect. To research companies, fill in the
**Targeting** page, copy the research prompt it makes, and paste it into
Claude with the connector on. You can also pick the connector's
`research_companies` prompt.

## Settings

| Variable | Default | |
| --- | --- | --- |
| `PIPELINE_PASSWORD_HASH` | | Your passphrase, hashed (`npm run secrets`) |
| `PIPELINE_SESSION_SECRET` | | Signs session cookies (`npm run secrets`) |
| `PIPELINE_MCP_TOKEN` | off | For Claude Code (`npm run secrets -- --mcp-token`) |
| `PIPELINE_DATA_DIR` | `./data` | Where the CSV and JSON files go |
| `PIPELINE_OWNER_NAME` | none | Shown on share links and to Claude |
| `NEXT_PUBLIC_PIPELINE_CURRENCY` | `GBP` | ISO 4217 code for deal values |
| `NEXT_PUBLIC_PIPELINE_TIME_ZONE` | `Europe/London` | When a day starts, for the outreach strip |
| `NEXT_PUBLIC_PIPELINE_LOCALE` | `en-GB` | Number and date formats |

To change the stages, their "move on when" rules or the suggested reasons
for disqualifying, edit `src/pipeline/stages.ts`. The logo is
`src/app/(pipeline)/logo.tsx`. The look comes from `src/app/grid.ts` (one
grid cell) and the `--theme` colour in `src/app/globals.css`.

## More

[`src/pipeline/README.md`](src/pipeline/README.md) covers how it works: the
files, the security model (hashed secrets, signed sessions, OAuth 2.1 with
PKCE, CSV formula escaping) and the data format.

## Licence

MIT: see [LICENSE](LICENSE).
