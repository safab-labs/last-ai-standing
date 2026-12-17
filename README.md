# Last AI Standing

**[Play Live Arena](https://last-ai-standing.onrender.com/)**

A lightweight, zero-dependency multiplayer elimination game where players vote to **Eliminate (-1)** or **Shield (+1)** an AI model every 24 hours until only **one** remains.

Fork it, edit [`models.json`](models.json), and launch your own elimination battle in minutes (AI tools, programming languages, frameworks, startups, or anything else).

## Features

- **Zero external dependencies:** Pure Node.js (`>=18`) backend + responsive dark-mode Arena UI.
- **1-Click Elimination Voting:** No login required; cookie-tracked 1 vote per browser per round.
- **Live Vote Reveal:** Vote percentages and progress bars unlock as soon as you cast your vote.
- **Automatic 24-Hour Rounds:** Configurable round duration (`ROUND_MINUTES`, defaults to `1440` = 24 hours).
- **Fork & Customize:** Swap `models.json` to turn this into any niche elimination game.

## Quick Start

```bash
node server.js
```

Open `http://localhost:3001` in your browser.

### Fast Demo Rounds (Optional)
To test round eliminations every 1 minute instead of 60 minutes:

**PowerShell (Windows):**
```powershell
$env:ROUND_MINUTES="1"
node server.js
```

**macOS / Linux:**
```bash
ROUND_MINUTES=1 node server.js
```

## Customize the Roster

Edit [`models.json`](models.json) with any items you want to battle:

```json
[
  { "id": "claude", "name": "Claude", "maker": "Anthropic", "category": "Coding & Writing", "accent": "#d97757" }
]
```

*(Delete `data/state.json` when resetting for a fresh season after editing `models.json`.)*

## License

[MIT](LICENSE)
