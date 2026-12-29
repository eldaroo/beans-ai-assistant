# Beans assistant

A small-business back office with a chat assistant that can read the books and prepare changes, but can't write anything by itself.

It was built for Beans&Co, a business that makes bracelets from coffee beans. The owner sees sales, stock, expenses and landed cost per country in a web app, and can ask the assistant "how much stock do I have?" or tell it "I sold 3 classic bracelets for 30". The UI and the prompts are in Spanish.

FastAPI, Postgres or SQLite, and a Node gateway that runs the Claude Code CLI headless with custom MCP tools.

## How a chat turn works

```
browser -> FastAPI -> gateway -> claude CLI -> MCP tools
              ^                                   |
              +------- /internal/ops/* <----------+
```

The tools have no database access. They call an internal API in the FastAPI app, which does the work.

**The model never picks the tenant.** No tool has a tenant argument. The gateway process reads the tenant from its environment, the tools send it as a header, and the internal API checks it along with a service token.

**Writes take two steps.** A write tool only stores a proposal in `pending_ops`. The write itself happens in `POST /api/tenants/{phone}/chat/confirm`, which needs the owner's session cookie and refuses the service token. The confirm token is removed from the tool result, so the model never sees it. An atomic claim means two confirms of the same proposal write once.

**Simple writes can confirm themselves.** For a sale, an expense or added stock, the app checks the proposal against what the owner typed: every number has to be there, the product has to match exactly one item, and the call has to be within the caps. If so, the browser confirms it and shows an Undo button. Everything else, such as price changes, new products and cancellations, waits for a click. The check is plain code in `backend/services/write_verdict.py`, with no model involved.

**Write activity is logged.** Previews, confirms and undos go to a `tool_audit` table per tenant. The same table drives the rate caps: 60 calls a minute, 8 for destructive ones.

**The gateway checks itself on boot.** It asks the CLI which tools it can call and won't start if there is anything beyond the Beans ones.

## Where things are

| Path | What is there |
| --- | --- |
| `backend/` | FastAPI app, pages, internal API, chat confirm and undo |
| `backend/modules/` | The eight home tiles: sales, stock, cash, costs, production and so on |
| `gateway/` | CLI gateway, MCP server, boot checks |
| `database.py`, `database_pg.py` | The same functions for SQLite and Postgres |
| `schema/`, `postgres/` | SQLite schema, Postgres schema and migrations |
| `whatsapp_baileys/` | Older WhatsApp connector, see limits |

## Run it

You need Docker, a Google OAuth client for sign-in, and Node 20+ with a logged-in Claude Code CLI for the chat.

```bash
cp .env.example .env     # fill in the blank values
docker compose up --build
```

Then create a tenant and give your Google account access to it:

```bash
curl -X POST localhost:8000/api/tenants \
  -H "x-internal-token: $INTERNAL_SERVICE_TOKEN" -H "content-type: application/json" \
  -d '{"phone_number": "+5491100001234", "business_name": "Demo"}'
docker compose exec backend python -m backend.cli grant_access \
  --email you@example.com --phone +5491100001234
```

For the chat, start the gateway with the same values from `.env`:

```bash
cd gateway
cp mcp-beans.example.json mcp-beans.json
set -a; . ../.env; set +a
node gateway.mjs
```

## Tests

```bash
pip install -r requirements.txt -r backend/requirements.txt
python -m pytest
(cd gateway && npm test)
(cd whatsapp_baileys && node --test)
```

None of these need the network or a model. The Python tests use SQLite and fakes, and 19 of them are skipped unless a Postgres built from `postgres/init` is reachable on port 5433. The gateway tests use a fake CLI. A live Claude turn, WhatsApp and most Postgres-only code paths are not covered.

## Trade-offs and known limits

- **One gateway serves one tenant.** The tenant comes from the process environment, so a second business needs a second gateway. That is simple and hard to get wrong, but it doesn't scale to many tenants.
- **Reads are not audited.** If writing an audit row fails, the app logs the error and carries on.
- If the app dies between a write and marking it as done, the proposal stays in `COMMITTING`. It won't run twice, but someone has to look at it.
- The egress allowlist is a check in the MCP server's code. A real deployment also needs a network firewall.
- Chat history lives in memory, so a restart clears it and it doesn't work across several app instances.
- The WhatsApp connector predates the current auth. It doesn't send the service token, so the API answers 401 until that is added.
- Self-service onboarding and the Gemini model path are still in the code but nothing mounts or uses them in the main flow. `/health` still reports unhealthy without `GOOGLE_API_KEY`.

## Credits

Built by Dario Egea with Matias Egea. This is a clean snapshot of a private repo, so the commit history is not here.
