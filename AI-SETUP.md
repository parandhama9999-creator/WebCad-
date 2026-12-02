# Connecting the AI features

WebCAD's AI Assistant (`AI`), Text to Drawing (`TEXT2DWG`) and Markup Assist
(`MARKUPIMPORT`) talk to an external model. They do **not** ship with a model or a key,
so out of the box the panel answers *"AI is not connected"*. Pick one of the routes
below.

## 1. Free and offline — a local model

1. Install [Ollama](https://ollama.com/download) and pull a model that is good at
   following instructions, e.g.

   ```
   ollama pull qwen2.5-coder:7b
   ```

   Smaller models work but produce worse command plans. Vision models (for Markup
   Assist) are separate, e.g. `ollama pull llama3.2-vision`.
2. In WebCAD run `AISETUP` (or open `AI` and press ⚙).
3. Provider: **Ollama (local, free)**. Model: the name you pulled
   (`qwen2.5-coder:7b`). Server address: `http://localhost:11434/v1/chat/completions`.
4. Press **Test connection**, then **Save**.

LM Studio works the same way with its local server on `http://localhost:1234/v1/chat/completions`.

> Browser versus desktop: a page served over http:// or file:// counts as another
> origin to Ollama, which rejects it unless it is listed in `OLLAMA_ORIGINS`. The
> desktop app calls Ollama from Rust and has no such limit, so prefer it for local models.
> To use the browser build, start Ollama with `OLLAMA_ORIGINS=*` (or the exact origin).

## 2. A hosted provider — best quality

Create a key, then paste it into `AI` → ⚙.

| Provider | Where to get a key | Notes |
|---|---|---|
| Anthropic Claude | console.anthropic.com | Default. Native tool calls; best at the drawing commands. |
| OpenAI | platform.openai.com | Billing must be enabled. |
| Google Gemini | aistudio.google.com | Free tier available. |
| OpenRouter | openrouter.ai | One key for many vendors' models. |
| Mistral / Groq / DeepSeek / xAI | their consoles | All OpenAI-compatible. |
| Custom | your own server | Any OpenAI-style `/chat/completions`; the address is remembered in AI settings. |

Keys are stored per provider. In the **desktop app** they live in WebCAD's settings
file (`%APPDATA%\com.webcad.desktop\settings.json` on Windows) and never reach the
page; the environment variables `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `MISTRAL_API_KEY`, `GROQ_API_KEY`,
`DEEPSEEK_API_KEY` and `XAI_API_KEY` are used when no key is saved. In a **browser**
the key is kept in that browser's localStorage in plain text — fine for a personal
machine, not for a shared one.

## 3. Why the browser build often cannot connect

Anthropic, OpenAI, Gemini and most vendors refuse `fetch` from a web page (CORS) so a
key cannot be used from an arbitrary site. WebCAD sends the headers those APIs need
when the request is allowed, but expect `Failed to fetch` in a browser. Use the
desktop build (`npm run dev` / `npm run build` in `webcad-desktop`) for hosted
providers.

## What the error messages mean

| Message | Fix |
|---|---|
| `AI is not connected — no API key is saved…` | Paste a key in AI settings (⚙) and press Save. |
| `No API key saved for …` | Same; the desktop app also checks the environment variables above. |
| `The API key was rejected (401)` | Key is wrong, expired or revoked. |
| `Billing problem (402)` / `Access denied (403)` | Add credit, or the account may not use that model/region. |
| `Not found (404)` | The model name is wrong or has been retired by the provider (they do this regularly). Pick a suggested model in AI settings and press Save. |
| `The provider rejected the request (400)` | Typed the display name instead of the API id (e.g. `Gemini 3.5 Flash Lite` instead of `gemini-3.5-flash-lite`). WebCAD now corrects this automatically; if it still fails, pick a suggested model. |
| `Rate limited or out of credit (429)` | Wait, or check the provider's quota. |
| `Could not reach the local AI server…` | Ollama / LM Studio is not running, or its CORS setting blocks the page. |
| `The AI service did not answer within 120 s` | Network problem, or the model is too slow; try again. |

Drawing changes are always shown as a proposal card with **Run** / **Skip**; nothing
is applied without approval. Closing the AI panel while a proposal is waiting skips it.
