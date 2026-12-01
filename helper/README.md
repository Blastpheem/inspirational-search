# Inspirational Search helper (Cloudflare Worker)

A small, free service the app uses to:

- **find a photo for every card** (`/meta`): reads the article page and returns its main image
- **run Standard (RSS) search for everyone** (`/feed`): returns each site's RSS/Atom feed. The app does the matching in the browser.
- **show photos from sites that block hotlinking** (`/img`): passes images through, images only

It stores nothing, runs no page scripts, and returns only page metadata, feeds and images. Responses are cached at Cloudflare, which keeps usage low.

## Cost and limits

- Cloudflare's **Workers Free plan**: 100,000 requests a day, resetting at midnight UTC.
- A typical search uses about 20–40 requests (one per photo and one per site in a Standard search), so the free plan covers thousands of searches a day.
- If the daily limit is ever reached, Cloudflare returns an error until midnight UTC. There's **no charge**: cards fall back to emblems and Standard search pauses. Charges only start if you choose to upgrade to the paid plan.

## One-time setup (about 10 minutes)

1. Go to **https://dash.cloudflare.com** and sign up for a free account (or log in).
2. In the left menu open **Workers & Pages**, then select **Create application**.
3. Choose **GitHub** (sign in to GitHub and allow access when asked), then pick the repository **Blastpheem/inspirational-search**.
4. Configure the project:
   - **Project / Worker name:** `inspirational-search-helper` (it must match `name` in `helper/wrangler.toml`)
   - **Root directory** (under build settings): `helper`
   - Leave the deploy command as `npx wrangler deploy`.
5. Select **Save and Deploy**. When it finishes, Cloudflare shows the Worker's address, something like
   `https://inspirational-search-helper.<your-subdomain>.workers.dev`
6. Check it works: open that address with `/health` on the end. You should see `{"ok":true,...}`.
7. Send the address to whoever maintains the app, who sets `DEFAULT_HELPER` in `index.html` so everyone gets photos and Standard search. Or paste it into the app under **Settings → Helper address → Check** to try it straight away in your own browser.

Once connected to GitHub, Cloudflare redeploys the helper automatically whenever `helper/` changes.

**If the GitHub option gives you trouble:** create a Worker named `inspirational-search-helper` from the **Hello World** template, select **Edit code**, replace everything with the contents of `helper/worker.js`, and **Deploy**. Then, under the Worker's **Settings → Variables**, add `ALLOWED_ORIGINS` = `https://blastpheem.github.io`.

## Which websites may use it

`ALLOWED_ORIGINS` in `wrangler.toml` lists the web addresses allowed to call the helper (currently the app's GitHub Pages address). Add others separated by commas, or use `*` for any.
