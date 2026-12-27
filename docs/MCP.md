# Letting AI assistants manage bynh.sa's SEO and blog

This guide explains how to connect an AI assistant such as Claude to the website, so it can work on our SEO and blog the way a
consultant and a writer would: analyse, write new articles, improve existing ones, and propose every change for approval. It is written for the people who run the site, not for developers. The
developer notes are at the end.

## The short version

- The dashboard can now give an AI assistant a **key**. With it, the assistant can read everything about our SEO: articles,
  pages, redirects, broken links and traffic.
- If the key allows it, the assistant can also **suggest** changes, for anything about SEO and the blog:
  - SEO of articles and pages (title, description, social title/description, noindex, canonical, focus keyword);
  - **new articles**, with images and a cover;
  - **edits to existing articles**: text, title, address, excerpt, tags, categories, cover, SEO, publish or unpublish;
  - **removing an article** (to the trash, with a redirect to the closest live page);
  - **tags and categories** (new ones, better names and descriptions);
  - **redirects**: add, change or remove.
- **Nothing changes on the website until a person approves it.** Every suggestion waits in the dashboard under
  **اقتراحات الذكاء الاصطناعي**, with the current and proposed versions side by side (a full preview for new articles,
  the changed paragraphs for edits) and the assistant's reason. Approving applies it in your name, exactly like your own edit.
- The assistant can never act on its own, and never sees users, passwords, leads, form submissions or the audit log.

The technology behind this is called **MCP** (Model Context Protocol). It is the standard way AI assistants connect to
other systems. You don't need to know anything about it to use it.

## What an assistant can do with a key

| It can… | What that means in practice |
|---|---|
| Get an overview | How many articles, open suggestions, redirects, visitors in the last 30 days, top pages. |
| List and filter articles | For example, "articles with no meta description, most-read first" or "articles whose titles are too long". |
| List drafts too | Published articles by default; drafts and scheduled ones on request. |
| Read one article in depth | The title and description exactly as Google sees them, the headings, links, images, tags, categories, cover, traffic, a list of problems with fixes, and the full article HTML. |
| Audit the whole blog | Counts every problem type, finds duplicate titles and descriptions, and ranks which articles to fix first. |
| Read the fixed pages | Home, about, services, consultations, FAQ, contact, lawyer registration and the legal pages. |
| Search inside articles | Finds articles that mention a topic, to suggest internal links. |
| Check any address | Tells whether an address is a live article, a page, a redirect (and where to), or a 404. |
| See redirects and broken links | Every redirect with how often it is used, and the 404s visitors hit with where they came from. |
| See traffic | Visitors and page views for the site or for one page, day by day, compared with the period before. |
| See tags, categories and images | Every tag and category with how many articles use it; search the media library. |
| **Upload images** (suggest key) | Images for the articles it proposes (sent as a file or a public https link). They stay private until you approve. |
| **Suggest SEO** (suggest key) | Title, description, social title/description, noindex, canonical, focus keyword, for an article or page. |
| **Suggest a new article** (suggest key) | Title, address, full text with headings, links and images, excerpt, tags, categories, cover, SEO. You publish it or save it as a draft. |
| **Suggest article changes** (suggest key) | Any of: text, title, address (a 301 from the old one is added automatically), excerpt, tags, categories, cover, SEO, publish/unpublish. |
| **Suggest removing an article** (suggest key) | Moves it to the trash (you can restore it) and redirects its address to the closest live article. |
| **Suggest tags/categories** (suggest key) | New ones, or a better name/description for an existing one. |
| **Suggest redirects** (suggest key) | Add or change a 301 for a broken address, or remove a wrong redirect. |

The assistant also gets our **guidelines**: title and description lengths, the " | بينه" ending, writing for Saudi
searchers, how to structure an article (no h1 in the body, h2/h3 sections, a FAQ, 2-5 internal links, alt text on every
image, a soft call to consult a lawyer through the app), never inventing numbers, laws or legal outcomes, never copying
other websites, changing a live address only for a real reason, and never redirecting a live page. It is told to read them
before suggesting anything.

## Step 1: connect your assistant

The server address is the dashboard's address followed by `/api/mcp/`:
- live site: `https://admin.bynh.sa/api/mcp/`
- pre-live: `https://admin.bynh-stg.baeynh.net/api/mcp/`

There are two ways to give an assistant access. **Signing in** is the easiest and is how claude.ai expects it to work.
A **key** is for programs that can't sign in (the Claude API, scripts).

### Claude (claude.ai and the Claude desktop app): sign in

1. Go to **Settings → Connectors → Add custom connector**. On a Team or Enterprise plan, an owner may have to add it for
   the organisation.
2. Name: `bynh SEO`. URL: the plain address above, **without any key**, e.g. `https://admin.bynh.sa/api/mcp/`.
   Leave the OAuth client ID and secret empty.
3. Press **Connect**. The dashboard opens: sign in as usual (password and authenticator code). Only **admins** can
   approve.
4. The page **ربط تطبيق ذكاء اصطناعي** shows which app is asking. Choose what it may do:
   - **قراءة فقط** (read only): to analyse and report. Start with this.
   - **قراءة + اقتراح** (read + suggest): it can also send suggestions for approval.
5. Press **السماح** (allow). You're sent back to Claude, connected. In a new chat, turn the connector on from the tools
   menu and ask away.

The connection appears in **وكلاء الذكاء الاصطناعي** as "<app name> (تسجيل دخول)". Press **إلغاء** to cut it off at any
time. It renews itself while it's used and ends after 90 days without use; then just press Connect again.

### Claude Code (terminal): sign in

```bash
claude mcp add --transport http bynh-seo https://admin.bynh.sa/api/mcp/
```

Then run `claude`, type `/mcp`, choose `bynh-seo` and **Authenticate**. Your browser opens the dashboard: sign in and
allow, as above.

### With a key (Claude API, scripts, other assistants)

Only admins can create keys.

1. In the dashboard, open **وكلاء الذكاء الاصطناعي** (in the الإدارة section), under **أو: مفتاح يدوي**.
2. Give the key a name that says who uses it and why, e.g. "Weekly SEO script (Amr)".
3. Choose what it may do (read only, or read + suggest) and when it expires (90 days is a good default).
4. Press **إنشاء مفتاح**. The key appears **once**, together with ready-to-copy connection settings. Copy what you need,
   then press **تم، حفظت المفتاح**.

Treat the key like a password: don't paste it into chats, emails or documents. If it leaks or you stop using it, press
**إلغاء** (revoke) next to it in the list; it stops working at once. You can see when each key was last used.

On a server without dashboard access you can also create one in the terminal:
`npm run mcp:key -- "Claude weekly review" suggest 90` (Docker: `docker compose exec app npm run mcp:key -- …`).

**Claude API:** use the API's MCP connector (beta `mcp-client-2025-11-20`), with the key as `authorization_token`:

```json
{
  "model": "claude-opus-5-5",
  "max_tokens": 16000,
  "mcp_servers": [{ "type": "url", "url": "https://admin.bynh.sa/api/mcp/", "name": "bynh-seo", "authorization_token": "bynh_mcp_…" }],
  "tools": [{ "type": "mcp_toolset", "mcp_server_name": "bynh-seo" }],
  "messages": [{ "role": "user", "content": "Run the weekly SEO review of bynh.sa." }]
}
```

**Other assistants:** any MCP client that supports **Streamable HTTP** works: give it the server address and the header
`Authorization: Bearer <key>`, or let it sign in if it supports OAuth. If it only accepts a URL and can't sign in, use
the address with the key in it (`https://admin.bynh.sa/api/mcp/bynh_mcp_…/`, shown when the key is created).

## Step 2: ask for things

Talk to it as you would to an SEO consultant. Arabic or English both work. Some examples:

- "Give me an overview of bynh.sa's SEO this month."
- "Which 10 most-read articles have no meta description? Suggest one for each."
- "Audit the article «استشارة-قانونية-مجانية-في-السعودية» and tell me what to improve."
- "Are there duplicate titles on the blog? Propose distinct titles."
- "What broken links did visitors hit in the last 30 days? Suggest redirects for the ones with real traffic."
- "Which of our articles could link to the article about inheritance (الميراث)?"
- "How did traffic to the contact page change compared with last month?"
- "Write a new article about «إجراءات الطلاق في السعودية» for the blog, with an FAQ and links to our related articles."
- "Rewrite the introduction of «…» and add a section answering the questions people search for."
- "Find articles that cover the same topic twice; suggest merging them (update one, trash the other with a redirect)."
- "Tag the 20 newest articles properly using our existing tags."
- "Publish the draft «…» after fixing its SEO title."

There are also three ready-made tasks. In Claude Code they are the commands `/mcp__bynh-seo__weekly_seo_review`,
`/mcp__bynh-seo__improve_article` and `/mcp__bynh-seo__write_article`. Other assistants that support MCP prompts list them in their own menu; in any
assistant you can also just ask for them in words:
- **Weekly SEO review**: audit, fix the most important problems, check broken links, then a short report in Arabic.
- **Improve one article**: a full check of one article with concrete suggestions.
- **Write a new article**: checks the topic isn't already covered, then proposes a complete article on it.

## Step 3: review the suggestions

1. Open **اقتراحات الذكاء الاصطناعي** in the dashboard (editors and admins).
2. Each card shows:
   - what it is (article SEO, page SEO, new article, article edit, article removal, tag/category, redirect), with a link;
   - for SEO and simple fields: the value now and the value proposed, with character counts;
   - for a **new article**: every field, the cover image, and **معاينة المقال كاملاً** (the full article as it will look,
     images included);
   - for an **article edit**: each changed field (now → proposed), and for the text, the changed paragraphs (added in green,
     removed in red; unchanged ones folded) plus the full preview;
   - the assistant's reason, and which key sent it.
3. **موافقة وتطبيق** (approve) puts it live at once, in your name, exactly like your own edit in the article editor: the
   text is cleaned of anything unsafe, the article's revision history and the audit log get an entry, a 301 is added if a
   published article's address changes, and the pages are refreshed for visitors. A new SEO title/description also updates
   the Open Graph, Twitter and structured-data copies that repeated the old one. Images are added to the media library
   (resized and converted to WebP like any upload).
   For a **new article** you choose **موافقة ونشر** (publish now) or **موافقة كمسودة** (save as a draft to finish in the
   editor). After approving, a link opens the article in the editor.
4. **رفض** (reject) discards it. Nothing changes.

The **السجل** (history) button shows everything decided before. Assistants can also see what happened to their own
suggestions, so they learn what you accept.

Rules that keep this safe:
- If someone changed the same thing (a title, the text, tags, a redirect…) after the suggestion was made, approving is
  refused and the suggestion is marked **قديم** (outdated). The assistant never overwrites a person's newer work.
- A newer suggestion of the same kind for the same article replaces the older pending one, so the list doesn't fill with
  duplicates. The assistant is told to put every change for one article in one suggestion.
- A new article can't take an address that's already used or that redirects elsewhere. Removing an article needs a live
  page to redirect to. Article text is limited to safe HTML (no scripts, forms or embedded code).
- Images: JPG, PNG, WebP or GIF up to 8 MB, 60 a day per key. Links to images are downloaded only from public internet
  addresses. Images not used by an approved suggestion are deleted after 7 days.
- Redirects are refused if the old address is still a live page (that would hide it), if the target doesn't exist, or if
  the target itself redirects (no chains).

Read each suggestion before approving it. The assistant follows our guidelines, but you know the business: lawyer
numbers, prices, what the app really offers.

## Security, in plain words

- **Keys:** a key is a random 256-bit code. We store only a fingerprint of it, so even someone who copied the database
  can't use the keys. Keys expire and can be revoked at any moment.
- **Signing in (OAuth):** only an admin who is signed in to the dashboard (password + authenticator) can approve an app.
  The app never sees the admin's password or session: it gets a key that lives one hour and is renewed with a one-time
  refresh code (replaced on every use, revoked with the connection). Apps may only send the browser back to claude.ai,
  claude.com or this computer (Claude Code), so a look-alike site can't collect a code. PKCE is required.
- **Reachable only on the dashboard address,** never on the public site. Search engines are told not to index it.
- **Limits:** 120 requests a minute per key. Repeated wrong keys from the same network are blocked for 10 minutes.
- **Reads only site content and SEO data:** articles (including drafts), pages, tags, categories, the media library,
  redirects, 404s and traffic totals. No users, passwords, leads, form submissions or audit log.
- **Changes nothing by itself:** every change is a suggestion an editor approves. Uploaded images stay private (only
  signed-in editors can see them) until then.
- **Every approval is logged** with who approved it. Every key creation and revocation is logged too.
- **Optional network lock:** set `MCP_ALLOWED_IPS=1.2.3.4,5.6.7.8` in the server's environment to accept keys only from
  those addresses. Don't set it if you use claude.ai or the Claude API: their requests come from Anthropic's servers.
  (This is separate from `ADMIN_ALLOWED_IPS`, which locks the dashboard itself.)

## When something doesn't work

| What you see | What to do |
|---|---|
| "Couldn't register with … sign-in service" in Claude | The server doesn't have sign-in yet (update it), or the connector was added before the update: remove it and add it again with the plain address. |
| The approval page says no request is waiting | More than 15 minutes passed, or it was already answered. Press Connect in the app again. |
| Signing in goes to the dashboard home instead of the approval page | Your account isn't an admin. Ask an admin to connect. |
| "Missing, wrong, expired or revoked key" (401) | Check the key was copied whole, including `bynh_mcp_`, and that it isn't expired or revoked in the dashboard. Create a new one if needed. |
| "This key is read-only" | The assistant tried to suggest with a read-only key. Create a "read + suggest" key. |
| "Too many failed attempts" (429) | Wrong keys were tried too often from your network. Wait 10 minutes. |
| "Slow down" (429) | More than 120 calls in a minute. Ask the assistant to work in smaller batches. |
| "Not allowed from this network" (403) | `MCP_ALLOWED_IPS` is set and doesn't include this machine. |
| Approving says the suggestion is outdated | Someone changed that article, page or redirect after the suggestion. Ask the assistant for a fresh suggestion. |
| An image upload is refused | Only JPG, PNG, WebP or GIF up to 8 MB. On Vercel a request can't exceed about 4 MB: send larger images as a public https link instead. |
| The connector shows no tools in Claude | Remove the connector and add it again with the plain address (`…/api/mcp/`), then Connect and allow. |

---

## Developer notes

- **Endpoint:** `app/api/mcp/route.ts` (key in `Authorization: Bearer`) and `app/api/mcp/[key]/route.ts` (key in the
  address). Both call `lib/mcp/handler.ts`. It uses Streamable HTTP in stateless mode with JSON responses: POST only, one
  short-lived server per request, so it works the same on the Node server, Docker and Vercel. The middleware lets
  `/api/mcp/` through only on the admin host, outside the dashboard IP allow-list.
- **Tools, guidelines and prompts:** `lib/mcp/server.ts`. The SEO checks are in `lib/mcp/seo-check.ts`: pure functions
  that use the same title/description fallbacks as the public pages (`lib/post-meta.ts`, `lib/seo.ts`).
- **Suggestions:** created and approved in `lib/mcp/suggestions.ts` (kinds `post_seo`, `page_seo`, `redirect`,
  `redirect_remove`, `post_create`, `post_update`, `post_trash`, `term`). Each stores a snapshot of what it changes;
  approval re-checks it (outdated otherwise), then writes through `lib/post-write.ts` (the same code as the dashboard's
  article editor: sanitizing, revision, automatic 301 on an address change, audit log, cache refresh), in the approving
  editor's name. SEO title/description changes also update the Open Graph, Twitter and JSON-LD copies.
- **Images:** `lib/mcp/uploads.ts`. Kept in the media bucket under `mcp-staging/` (listed in `mcp_uploads`, never public) until
  approval, then stored with `storeUpload` (lib/media.ts). In suggestions they are `mcp-image:<id>` (agent side) and
  `/admin/ai-image/<id>/` (review side, editors only: `app/admin/ai-image/[id]/route.ts`). URL downloads refuse private
  addresses (checked on the connected address). Unused uploads are deleted after 7 days.
- **Review page:** `app/admin/(panel)/suggestions/` with a paragraph-level diff (`lib/mcp/diff.ts`).
- **Sign-in (OAuth 2.1):** `lib/mcp/oauth.ts` (+ `lib/mcp/metadata.ts`). Discovery documents
  (`/.well-known/oauth-protected-resource[/api/mcp]`, `/.well-known/oauth-authorization-server`) are answered by
  `middleware.ts` on the admin host; endpoints `app/oauth/register/` (dynamic registration, redirect addresses limited to
  claude.ai / claude.com / `MCP_OAUTH_REDIRECT_HOSTS` / loopback), `app/oauth/authorize/` (checks the request, keeps it in a
  signed 15-minute cookie, then a same-site page hop so the SameSite=Strict session cookie is sent), the approval page
  `app/admin/connect/` (admins), `app/oauth/finish/` (drops the cookie, signed redirect back) and `app/oauth/token/`
  (code + PKCE S256 → key; rotating refresh). Issued keys are ordinary `mcp_tokens` rows (`client_id`, `refresh_hash`,
  `refresh_expires_at`; one row per connection, refreshed in place), so the handler, limits and revoke button are shared.
  A 401 from `/api/mcp/` carries `resource_metadata`, and calls without any key don't count towards the wrong-key
  lock-out. Tables `oauth_clients`, `oauth_codes` (`drizzle/0005_mcp_oauth.sql`). Test: `tests/mcp-oauth.e2e.mjs`
  (31 checks, through the official MCP client's OAuth code and a real browser).
- **Keys:** `lib/mcp/tokens.ts`, stored SHA-256 only. Dashboard pages: `app/admin/(panel)/ai/` (admins) and
  `app/admin/(panel)/suggestions/` (editors). CLI: `scripts/mcp-key.ts`.
- **Database:** tables `mcp_tokens`, `seo_suggestions` (migration `drizzle/0003_mcp.sql`) and `mcp_uploads`
  (`drizzle/0004_mcp_content.sql`, which also starts new ids at 1,000,000 so rows made here never collide with ids the
  WordPress sync brings in). `db:migrate` applies the usual lock-down to them.
- **Test:** `tests/mcp.e2e.mjs` (80 checks) covers access control, every tool through the official MCP client, the
  suggest rules, image uploads (private before approval, in the library after), creating, editing (diff, slug change with
  301), outdated detection, tags, trashing with a redirect, removing a redirect, approve-as-draft, and approval and
  rejection in the dashboard with the result on the public page. Run it against a running server
  (instructions at the top of the file). It needs `admin.localhost` to resolve to 127.0.0.1.
- **To add a tool:** register it in `lib/mcp/server.ts` with a clear description (the assistant reads it to decide when
  to call it). Mark read tools `readOnlyHint`, and route anything that changes the site through a suggestion.
