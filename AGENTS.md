# Repository guidance

## Project shape
- This repository is a small, dependency-free browser app built from `index.html`, `style.css`, and `app.js`.
- Keep changes focused and preserve the existing Korean-language interface.
- Avoid adding a framework, package manager, build pipeline, or paid service for a small feature.

## Working safely
- Read the relevant HTML, CSS, and JavaScript before changing behavior; keep existing browser storage data compatible.
- Treat reminder titles and notes as user input. Escape text inserted into HTML, or prefer DOM text APIs.
- Request browser notification permission only in a user-initiated flow where practical, and handle browsers without the Notification API.
- Preserve keyboard access, semantic controls, and visible focus states.
- Do not add dependencies unless the feature cannot reasonably be done with the platform APIs.

## Lightweight checks
- Run `node --check app.js` after JavaScript edits.
- For UI changes, open `index.html` in a browser and check adding, completing, deleting, sorting, and reloading reminders.
- There is no configured automated test suite or build command at present. Do not claim checks that were not run.

## Tool routing (installed plugins and skills)
The user will not remember tool names. Map plain requests to the tool below. When a request matches a row, say in one line which tool you will use (e.g. "impeccable로 점검할게요") and proceed; if the match is only likely, offer it in one line instead. Prefer these over other installed skills with similar descriptions.

| Situation (typical Korean phrasing) | Use | Do not use instead |
|---|---|---|
| Choosing a look before building UI: style, palette, fonts ("디자인 방향", "색/폰트 정해줘") | `ui-ux-pro-max:ui-ux-pro-max` | design-taste-frontend, codesign, figma skills |
| UI looks generic or AI-made; polish, critique or redesign existing UI ("촌스러워", "AI 티 나", "다듬어줘") | `impeccable:impeccable` (`/impeccable polish`, `critique`, `audit`) | design-taste-frontend, unslop |
| Rule check of UI code: accessibility, focus, forms, motion, copy ("접근성 봐줘", "규칙대로 점검") | `web-design-guidelines` | |
| Diagram from a description or code: architecture, flow, ER, timeline ("구조도", "흐름도", "그려줘") | `diagram-design:diagram-design` (about $1 per diagram; say so for large ones) | figma generate_diagram, mermaid by hand |
| Korean text reads machine-written; same meaning, human tone ("자연스럽게", "사람이 쓴 것처럼", "번역투") | `humanize-korean:humanize-korean` (worth it for longer text; skip for one or two sentences) | humanizer |
| Same, for English text | `humanizer:humanizer` | |
| What people said recently about a topic ("요즘 반응", "여론", "최근 이슈") | `last30days:last30days` | plain web search |
| Read, crawl or extract from web pages ("긁어와", "크롤링", "이 사이트 정리") | Firecrawl or Scrapling MCP: pick by the crawling rules below | |
| Turn a book or document folder into reusable knowledge ("이 책 학습", "문서를 스킬로") | `book-to-skill` | |
| Too much code, review for bloat ("코드 줄여", "과한지 봐줘") | `ponytail:ponytail-review` / `ponytail:ponytail-audit` | |

### Crawling: Firecrawl vs Scrapling
Both are MCP servers: Firecrawl is the claude.ai connector (`mcp__Firecrawl__*`, uses credits); Scrapling is `ScraplingServer` in `.mcp.json` (free, runs where Claude runs; needs `pip install "scrapling[ai]"` and, for browser tools, `scrapling install`).
- Use Firecrawl for: reading a few pages as markdown, crawling or mapping a whole site, schema-based field extraction, search plus scrape in one step, PDFs and office files.
- Use Scrapling for: sites that block Firecrawl or sit behind Cloudflare (stealth browser), many repeated requests to the same site (no credit cost), multi-step sessions that keep cookies or a login, screenshots of the live page.
- Fallback: if one returns a block, captcha or empty page, try the other once, then report. In cloud sessions Scrapling reaches only hosts the network allows; on a block, say so and suggest running it on the user's machine.
- Before a Firecrawl job likely to cost many credits (a whole-site crawl, more than about 20 pages), say so in one line; prefer Scrapling when the same result is reachable.
- Without the Scrapling MCP loaded, use the `scrapling-official` skill (Python library) instead.

Common chains: new UI → ui-ux-pro-max, build, impeccable, then web-design-guidelines; new feature → superpowers brainstorming/plan, build, ponytail-review.

Environment limits: in cloud sessions, `last30days` needs first-run setup and outbound access to Reddit/X/YouTube, and Scrapling reaches only hosts the network allows. If blocked, say so and suggest running it on the user's own machine; do not substitute made-up results.

Always-on plugins (no need to invoke): superpowers (ask and plan before building, verify before done), ponytail (smallest working code), caveman (terse wording). Caveman must not drop the conclusion, evidence, or verification status from a reply.

## Working as an agent
- Act on clear requests end to end: edit, run the checks above, commit, and report the result. Ask one question only when the answer would change the outcome.
- Before multi-file or behavior-changing work, show a short plan; for a one-line fix, just do it.
- Use subagents in parallel for independent research or searches across many files; keep edits in the main session.
- Suggest the next useful step in one line at the end (e.g. a tool from the table above), but do not start it unasked.
