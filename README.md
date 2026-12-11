# AI Patterns: an interactive field guide

A static website that demonstrates modern LLM / agent design patterns with animated diagrams and step-through simulated runs.

**Patterns (13)**

| Workflows | Agents | Context & Knowledge | Safety & Control |
|---|---|---|---|
| Prompt Chaining | Autonomous Agent (Tool Loop) | RAG | Guardrails |
| Routing | Plan-and-Execute | Memory & Context Management | Human-in-the-Loop |
| Parallelization | Multi-Agent (Supervisor) | Model Context Protocol (MCP) | |
| Orchestrator–Workers | | | |
| Evaluator–Optimizer | | | |

Each pattern page has a scenario, an animated diagram, a run trace (Run / Step / Reset, speed control), when to use it, trade-offs, pseudocode and real-world examples.

## Run it

No build step and no dependencies. Either open `index.html` directly, or serve the folder:

```sh
python3 -m http.server 8000
# → http://localhost:8000
```

**Keyboard:** `Space` run/pause · `→` step · `R` reset · `[` / `]` previous/next pattern
**Deep links:** `index.html?step=4#/routing` opens a pattern already advanced to step 4 (useful for slides).

## Test the setup

Zero-dependency sanity tests (Node 18+) check the files, pattern data integrity, `index.html` wiring and an `app.js` boot smoke test:

```sh
npm test    # or: node --test tests/*.test.js
```

## Structure

```
index.html        page shell + sidebar
css/styles.css    all styling (dark theme, diagram animation)
js/patterns.js    pattern catalogue: pure data (nodes, edges, steps, copy)
js/app.js         renderer: SVG diagrams, simulation engine, routing
```

## Adding a pattern

Append an object to `PATTERNS` in `js/patterns.js`:

- `nodes`: `{ id, x, y, type, label, sub? }` on an 880×360 canvas (rows usually at y = 60 / 180 / 300). Types: `input | llm | tool | data | gate | human | output`.
- `edges`: `{ from, to, label?, bend?, dashed? }`. `bend` curves the edge; opposite-direction edges with the same `bend` curve to opposite sides.
- `steps`: `{ nodes: [...], edges: ["from>to"], log: [{ who, text, out? }] }`. `text` may contain inline HTML; `out` is shown as a code block.

The runs are scripted simulations; nothing calls a real model.

## Sources

Pattern definitions and claims were checked against primary sources on 5 Dec 2026. Each pattern page lists its sources, and the home page has the full reference list (defined in `SRC` in `js/patterns.js`). The main ones:

- Anthropic, [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) (Dec 2024): the workflow/agent taxonomy
- Anthropic, [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) (Jun 2025)
- Anthropic, [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) (Sep 2025)
- [Model Context Protocol specification](https://modelcontextprotocol.io/specification/latest) (version 2026-07-28) and the [Python SDK](https://github.com/modelcontextprotocol/python-sdk)
- [OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- Papers: ReAct, Plan-and-Solve, RAG (Lewis et al.), MemGPT, Self-Refine, Self-Consistency

Scenarios, numbers and traces are illustrative and were written for this site. They are not taken from the sources. When adding a pattern, include a `sources` array.
