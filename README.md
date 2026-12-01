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
 │  – dashboard             │       results/<id>.json       │    • RSS search                     │
 │  (no secrets in code)    │                               │    • preview images for AI results  │
 └──────────────────────────┘ ───── 4. saves board ──────▶ │    • grabs each page's preview image│
                                    boards/<id>.json        │  2. commits results/<id>.json       │
                                                            └─────────────────────────────────────┘
```

- **AI searches** (Claude or ChatGPT) run in your browser with your own key, held in memory only.
- **This repo** holds only the web page. It is public so GitHub Pages can host it for free, and it contains no data or keys.
- **`inspirational-search-data`** is private. It holds the search engine (a GitHub Action) and everything you produce: search results, board layouts, notes and dashboard selections.
- The browser talks to GitHub directly using a personal access token that you paste into **Settings**. It is stored only in your browser.

## Setup (about 5 minutes)

1. **Turn on GitHub Pages** for this repo: *Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / `(root)` → Save*. The app appears at the URL above within a minute or two.
2. **Create a token** at https://github.com/settings/personal-access-tokens/new
   - Repository access: *Only select repositories* → `inspirational-search-data`
   - Permissions: **Actions: Read and write**, **Contents: Read and write**
3. Open the app → **Settings** → paste the token → **Save & test**.

## Choosing how to search

Every time the app opens it asks how this session should search:

| | Standard (RSS) | AI-driven: Claude | AI-driven: ChatGPT |
|---|---|---|---|
| Needs | GitHub connected | Your Anthropic API key | Your OpenAI API key |
| How | GitHub Action reads each site's RSS feed and keeps posts matching your words | Claude web search, limited to the selected sites | OpenAI web search, limited to the selected sites |
| Reach | Latest ~10–50 posts per site; English sites work best | Whole archives; translates non-English sources | Whole archives; translates non-English sources |
| Cost | Free | $10 per 1,000 web searches + tokens (~$0.02 per site) | $10 per 1,000 web searches + tokens |

Picking Claude or ChatGPT opens a popup with step-by-step instructions for getting a key and a field to paste it.

**API keys are never stored.** The key lives only in the open tab's memory and is sent only to Anthropic or OpenAI. AI searches run in the browser, so the key never reaches GitHub, localStorage, cookies or the URL. Closing or reloading the app clears it, and you paste it again next time.

After an AI search, the results (not the key) are saved to the data repo, and a GitHub Action adds preview images from each page. Without GitHub connected, AI results are kept in this browser only and have no preview images.

## Files

- `index.html` is the whole app (HTML, CSS and JS in one file, no build step).
- The site library (60 sources in 5 groups: industrial & product design, CMF, automotive, interior/architecture/lifestyle, nature-inspired/biomimicry/computational design) is `SITE_GROUPS` near the top of the script. Starred sites (`s: 1`) are selected by default; `p: 1` marks sites that are partly subscription-only.
- Non-English sources (Chinese, Japanese, Korean, Portuguese) are translated to English in the AI modes. RSS mode can't translate, so it works best on English sites.
- Models: `AI_MODEL` (Claude, default `claude-sonnet-5-5`) and `OPENAI_MODEL` (default `gpt-6.2-astra`) near the top of the script. Sites you add in the app are saved to `config/settings.json` in the data repo.
