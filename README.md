# Inspirational Search

A landscape-survey tool for designers. Describe what you're looking for, pick the websites to search, and the tool returns articles, product releases, CMF (colour, material, finish), innovations and visual inspiration as a Kanban board. Select the items you want and it builds a visual dashboard you can print or export.

**App:** https://blastpheem.github.io/inspirational-search/ (once GitHub Pages is switched on — see setup)
**Try it without setup:** open the app and click the sample board, or add `#demo` to the URL.

## How it works

Open the link and use it. There's no account, sign-up or token, just like [Ghant](https://blastpheem.github.io/ghant/).

- **Searching:** pick **Claude** or **ChatGPT** on the start screen and paste your own API key. The key stays in that tab's memory only and is never saved.
- **Saving:** every search and board (card moves, lens tags, selections, notes, dashboard) is saved automatically **in your browser** and listed under **Your boards**.
- **Files:** **Save to file…** writes the board to a `.isearch.json` file you choose. In Chrome and Edge, later changes save to that file automatically (Ctrl/Cmd+S also saves). In other browsers it downloads the file. **Open a board file…** brings a saved board back, on any computer.
- **Hosting:** GitHub Pages hosts only the app code. Nobody's boards or keys are stored there.

### The helper (free Cloudflare Worker)
`helper/` holds a small free service that finds a **photo for every card** and runs **Standard (RSS) search** for everyone, with no account needed for users. Set it up once: see [helper/README.md](helper/README.md). Without it, the app still works with Claude or ChatGPT, but cards show emblems instead of photos.

### Optional: GitHub sync (advanced)
**Settings → GitHub sync** connects your own private data repo (`inspirational-search-data`) with a fine-grained token (Contents and Actions: read and write). It adds:
- **Standard (RSS)** searches, run as a GitHub Action
- **card photos**, downloaded and saved as small WebP files in the repo
- boards synced across your devices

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
