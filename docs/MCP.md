# Letting AI assistants work on bynh.sa's SEO

This guide explains how to connect an AI assistant such as Claude to the website, so it can look at our SEO the way a
consultant would and suggest improvements. It is written for the people who run the site, not for developers. The
developer notes are at the end.

## The short version

- The dashboard can now give an AI assistant a **key**. With it, the assistant can read everything about our SEO: articles,
  pages, redirects, broken links and traffic.
- If the key allows it, the assistant can also **suggest** changes: a better title or description for an article, or a
  redirect for a broken link.
- **Nothing changes on the website until a person approves it.** Every suggestion waits in the dashboard under
  **اقتراحات الذكاء الاصطناعي**, with the current text, the proposed text and the reason side by side.
- The assistant can never publish, delete, edit an article's text, change an address, or see users, leads or the audit log.

The technology behind this is called **MCP** (Model Context Protocol). It is the standard way AI assistants connect to
other systems. You don't need to know anything about it to use it.

## What an assistant can do with a key

| It can… | What that means in practice |
|---|---|
| Get an overview | How many articles, open suggestions, redirects, visitors in the last 30 days, top pages. |
| List and filter articles | For example, "articles with no meta description, most-read first" or "articles whose titles are too long". |
| Read one article in depth | The title and description exactly as Google sees them, the headings, links, images, traffic, and a list of problems with fixes. |
| Audit the whole blog | Counts every problem type, finds duplicate titles and descriptions, and ranks which articles to fix first. |
| Read the fixed pages | Home, about, services, consultations, FAQ, contact, lawyer registration and the legal pages. |
| Search inside articles | Finds articles that mention a topic, to suggest internal links. |
| Check any address | Tells whether an address is a live article, a page, a redirect (and where to), or a 404. |
| See redirects and broken links | Every redirect with how often it is used, and the 404s visitors hit with where they came from. |
| See traffic | Visitors and page views for the site or for one page, day by day, compared with the period before. |
| **Suggest** (only with a "suggest" key) | A new SEO title and/or meta description for an article or page, or a 301 redirect for a broken address. |

The assistant also gets our **SEO guidelines**: title and description lengths, the " | بينه" ending, writing for Saudi
searchers, never inventing numbers or promising legal outcomes, and never redirecting a live page. It is told to read them
before suggesting anything.

## Step 1: create a key

Only admins can do this.

1. In the dashboard, open **وكلاء الذكاء الاصطناعي** (in the الإدارة section).
2. Give the key a name that says who uses it and why, e.g. "Claude — weekly SEO review (Amr)".
3. Choose what it may do:
   - **قراءة فقط** (read only): to analyse and report. Start with this.
   - **قراءة + اقتراح** (read + suggest): it can also send suggestions for approval.
4. Choose when it expires (90 days is a good default).
5. Press **إنشاء مفتاح**. The key appears **once**, together with ready-to-copy connection settings. Copy what you need,
   then press **تم، حفظت المفتاح**.

Treat the key like a password: don't paste it into chats, emails or documents. If it leaks or you stop using it, press
**إلغاء** (revoke) next to it in the list; it stops working at once. You can see when each key was last used.

On a server without dashboard access you can also create one in the terminal:
`npm run mcp:key -- "Claude weekly review" suggest 90` (Docker: `docker compose exec app npm run mcp:key -- …`).

## Step 2: connect your assistant

The server address is the dashboard's address followed by `/api/mcp/`:
- live site: `https://admin.bynh.sa/api/mcp/`
- pre-live: `https://admin.bynh-stg.baeynh.net/api/mcp/`

### Claude (claude.ai and the Claude desktop app)

1. Go to **Settings → Connectors → Add custom connector**. On a Team or Enterprise plan, an owner may have to add it for
   the organisation.
2. Name: `bynh SEO`. URL: the **"claude.ai" link** shown when you created the key. It looks like
   `https://admin.bynh.sa/api/mcp/bynh_mcp_…/`. This link contains the key, so keep it private.
3. Save. In a new chat, turn the connector on from the tools menu and ask away.

### Claude Code (terminal)

Paste the command shown when you created the key. It looks like this:

```bash
claude mcp add --transport http bynh-seo https://admin.bynh.sa/api/mcp/ --header "Authorization: Bearer bynh_mcp_…"
```

Then run `claude` and ask in plain words. `/mcp` shows whether it connected.

### Your own programs (Claude API)

Use the API's MCP connector (beta `mcp-client-2025-11-20`), with the key as `authorization_token`:

```json
{
  "model": "claude-opus-5-5",
  "max_tokens": 16000,
  "mcp_servers": [{ "type": "url", "url": "https://admin.bynh.sa/api/mcp/", "name": "bynh-seo", "authorization_token": "bynh_mcp_…" }],
  "tools": [{ "type": "mcp_toolset", "mcp_server_name": "bynh-seo" }],
  "messages": [{ "role": "user", "content": "Run the weekly SEO review of bynh.sa." }]
}
```

### Other assistants

Any MCP client that supports **Streamable HTTP** works. Give it the server address and the header
`Authorization: Bearer <key>`. If it only accepts a URL, use the address with the key in it.

## Step 3: ask for things

Talk to it as you would to an SEO consultant. Arabic or English both work. Some examples:

- "Give me an overview of bynh.sa's SEO this month."
- "Which 10 most-read articles have no meta description? Suggest one for each."
- "Audit the article «استشارة-قانونية-مجانية-في-السعودية» and tell me what to improve."
- "Are there duplicate titles on the blog? Propose distinct titles."
- "What broken links did visitors hit in the last 30 days? Suggest redirects for the ones with real traffic."
- "Which of our articles could link to the article about inheritance (الميراث)?"
- "How did traffic to the contact page change compared with last month?"

There are also two ready-made tasks. In Claude Code they are the commands `/mcp__bynh-seo__weekly_seo_review` and
`/mcp__bynh-seo__improve_article`. Other assistants that support MCP prompts list them in their own menu; in any
assistant you can also just ask for them in words:
- **Weekly SEO review**: audit, fix the most important problems, check broken links, then a short report in Arabic.
- **Improve one article**: a full check of one article with concrete suggestions.

## Step 4: review the suggestions

1. Open **اقتراحات الذكاء الاصطناعي** in the dashboard (editors and admins).
2. Each card shows:
   - what it is (article SEO, page SEO or redirect), with a link to the page;
   - the text now and the text proposed, with character counts;
   - the assistant's reason, and which key sent it.
3. **موافقة وتطبيق** (approve) puts it live at once, exactly like a manual edit: an entry in the article's revision
   history, the audit log, and the page refreshed for visitors. The Open Graph, Twitter and structured-data copies of the
   title and description are updated with it.
4. **رفض** (reject) discards it. Nothing changes.

The **السجل** (history) button shows everything decided before. Assistants can also see what happened to their own
suggestions, so they learn what you accept.

Rules that keep this safe:
- If someone edited the same title, description or redirect after the suggestion was made, approving is refused and the
  suggestion is marked **قديم** (outdated). The assistant never overwrites a person's newer work.
- A newer suggestion for the same article replaces the older pending one, so the list doesn't fill with duplicates.
- Redirects are refused if the old address is still a live page (that would hide it), if the target doesn't exist, or if
  the target itself redirects (no chains).

Read each suggestion before approving it. The assistant follows our guidelines, but you know the business: lawyer
numbers, prices, what the app really offers.

## Security, in plain words

- **Keys:** a key is a random 256-bit code. We store only a fingerprint of it, so even someone who copied the database
  can't use the keys. Keys expire and can be revoked at any moment.
- **Reachable only on the dashboard address,** never on the public site. Search engines are told not to index it.
- **Limits:** 120 requests a minute per key. Repeated wrong keys from the same network are blocked for 10 minutes.
- **Reads only SEO data:** articles, pages, redirects, 404s and traffic totals. No users, passwords, leads, form
  submissions or audit log.
- **Every approval is logged** with who approved it. Every key creation and revocation is logged too.
- **Optional network lock:** set `MCP_ALLOWED_IPS=1.2.3.4,5.6.7.8` in the server's environment to accept keys only from
  those addresses. Don't set it if you use claude.ai or the Claude API: their requests come from Anthropic's servers.
  (This is separate from `ADMIN_ALLOWED_IPS`, which locks the dashboard itself.)

## When something doesn't work

| What you see | What to do |
|---|---|
| "Missing, wrong, expired or revoked key" (401) | Check the key was copied whole, including `bynh_mcp_`, and that it isn't expired or revoked in the dashboard. Create a new one if needed. |
| "This key is read-only" | The assistant tried to suggest with a read-only key. Create a "read + suggest" key. |
| "Too many failed attempts" (429) | Wrong keys were tried too often from your network. Wait 10 minutes. |
| "Slow down" (429) | More than 120 calls in a minute. Ask the assistant to work in smaller batches. |
| "Not allowed from this network" (403) | `MCP_ALLOWED_IPS` is set and doesn't include this machine. |
| Approving says the suggestion is outdated | Someone changed that text after the suggestion. Ask the assistant for a fresh suggestion. |
| The connector shows no tools in Claude | Check the URL ends with `/api/mcp/<key>/` (with the slash). Remove the connector and add it again. |

---

## Developer notes

- **Endpoint:** `app/api/mcp/route.ts` (key in `Authorization: Bearer`) and `app/api/mcp/[key]/route.ts` (key in the
  address). Both call `lib/mcp/handler.ts`. It uses Streamable HTTP in stateless mode with JSON responses: POST only, one
  short-lived server per request, so it works the same on the Node server, Docker and Vercel. The middleware lets
  `/api/mcp/` through only on the admin host, outside the dashboard IP allow-list.
- **Tools, guidelines and prompts:** `lib/mcp/server.ts`. The SEO checks are in `lib/mcp/seo-check.ts`: pure functions
  that use the same title/description fallbacks as the public pages (`lib/post-meta.ts`, `lib/seo.ts`).
- **Suggestions:** created and approved in `lib/mcp/suggestions.ts`. Approval re-checks the snapshot, updates the
  related Open Graph, Twitter and JSON-LD fields, writes a post revision and an audit entry, and refreshes the caches.
- **Keys:** `lib/mcp/tokens.ts`, stored SHA-256 only. Dashboard pages: `app/admin/(panel)/ai/` (admins) and
  `app/admin/(panel)/suggestions/` (editors). CLI: `scripts/mcp-key.ts`.
- **Database:** tables `mcp_tokens` and `seo_suggestions` (migration `drizzle/0003_mcp.sql`). `db:migrate` applies the
  usual lock-down to them.
- **Test:** `tests/mcp.e2e.mjs` covers access control, every tool through the official MCP client, the suggest rules,
  and approval and rejection in the dashboard with the result on the public page. Run it against a running server
  (instructions at the top of the file). It needs `admin.localhost` to resolve to 127.0.0.1.
- **To add a tool:** register it in `lib/mcp/server.ts` with a clear description (the assistant reads it to decide when
  to call it). Mark read tools `readOnlyHint`, and route anything that changes the site through a suggestion.
