# Inspirational Search

A landscape-survey tool for designers. Describe what you're looking for, pick the websites to search, and the tool returns articles, product releases, CMF (colour, material, finish), innovations and visual inspiration as a Kanban board. Select the items you want and it builds a visual dashboard you can print or export.

**App:** https://blastpheem.github.io/inspirational-search/ (once GitHub Pages is switched on — see setup)
**Try it without setup:** open the app and click the sample board, or add `#demo` to the URL.

## How it works

```
 ┌──────────────────────────┐      1. "Search" button       ┌─────────────────────────────────────┐
 │  Web app (this repo)     │ ───── starts a GitHub ──────▶ │  inspirational-search-data (private)│
 │  GitHub Pages, public    │       Action via the API      │                                     │
 │  – search box + sites    │                               │  .github/workflows/search.yml       │
 │  – Kanban board          │ ◀──── 3. app polls for ────── │  scripts/search.mjs                 │
 │  – dashboard             │       results/<id>.json       │    • Claude web search (if API key) │
 │  (no secrets in code)    │                               │    • or RSS feeds (no key)          │
 └──────────────────────────┘ ───── 4. saves board ──────▶ │    • grabs each page's preview image│
                                    boards/<id>.json        │  2. commits results/<id>.json       │
                                                            └─────────────────────────────────────┘
```

- **This repo** holds only the web page. It is public so GitHub Pages can host it for free, and it contains no data or keys.
- **`inspirational-search-data`** is private. It holds the search engine (a GitHub Action) and everything you produce: search results, board layouts, notes and dashboard selections.
- The browser talks to GitHub directly using a personal access token that you paste into **Settings**. It is stored only in your browser.

## Setup (about 10 minutes)

1. **Turn on GitHub Pages** for this repo: *Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / `(root)` → Save*. The app appears at the URL above within a minute or two.
2. **Create a token** at https://github.com/settings/personal-access-tokens/new
   - Repository access: *Only select repositories* → `inspirational-search-data`
   - Permissions: **Actions: Read and write**, **Contents: Read and write**
3. **(Recommended) Add a Claude API key** so searches use AI web search instead of RSS feeds:
   `inspirational-search-data` → *Settings → Secrets and variables → Actions → New repository secret* → name `ANTHROPIC_API_KEY`. Create the key in the Claude Console (https://console.anthropic.com).
4. Open the app → **Settings** → paste the token → **Save & test**.

## Search modes

| | With `ANTHROPIC_API_KEY` | Without a key |
|---|---|---|
| How | Claude searches only the selected domains (web search tool), then reads and classifies what it finds | Reads each site's RSS feed and keeps posts that match your words |
| Reach | The sites' whole archives, as indexed by search | Only each site's latest ~10–50 posts |
| Categorising | Classified by Claude, with a summary and a "why it matters" line | Keyword rules |
| Cost | Web search is $10 per 1,000 searches plus token usage, so a typical run costs cents. Each run uses up to 2 searches per site (max 20). | Free |

Both modes run on GitHub Actions. A private repo gets 2,000 free Actions minutes a month, and a search takes 1–3 minutes.

## Files

- `index.html` is the whole app (HTML, CSS and JS in one file, no build step).
- To change the default list of websites, edit `DEFAULT_SITES` near the top of the script. Sites you add in the app are saved to `config/settings.json` in the data repo.
