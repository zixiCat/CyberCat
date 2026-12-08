# CyberCat

<p align="center">
	<img src="./brand/CyberCatDetailed.png" width="220" alt="CyberCat, a green-haired cat-eared scientist with goggles and a detailed ivory coat" />
</p>

CyberCat uses a neutral gray interface and a [detailed scientist mascot](./brand/README.md) inspired by Detailed Clover, keeping CyberCat's cat ears and technology details.

CyberCat is a small Nx workspace with:

- a Fastify service that discovers runnable script commands and streams output over Server-Sent Events
- a React web app that lets you filter, run, and watch those commands in a terminal-style UI
- a global shortcut selection speaker that captures selected text and asks an OpenAI-compatible qwen-omni model to speak it
- a global shortcut selection assistant that can capture selected text, call an OpenAI-compatible chat endpoint, stream the result into the web UI, and append an output-only Markdown log
- colocated command entrypoints under [commands](./commands) and a local `.env` file in the `CyberCat` root

## Structure

- [apps/service](./apps/service) contains the Fastify API and command execution backend
- [apps/web](./apps/web) contains the React UI and web assets
- [commands/xgd](./commands/xgd) contains the xgd test scripts
- [commands/zixiCat](./commands/zixiCat) contains the zixiCat helper scripts

## Development

Create a local environment file from [`.env.example`](./.env.example) and add your credentials before running the xgd commands.

Start the web app and service together:

```sh
npm start
```

Start the service:

```sh
npx nx serve @cyber-cat/service
```

Start the web app:

```sh
npx nx serve @cyber-cat/web
```

The web watcher refreshes TypeScript's source-file list when files are added or
removed, avoiding the checker's stale-root TS6307 error while keeping type
checking enabled. Run its regression checks with `npm run test:web-typecheck`.

Build both apps:

```sh
npx nx build @cyber-cat/service
npx nx build @cyber-cat/web
```

## Windows desktop app

Run the Electron app against locally built service and web assets:

```sh
npm run desktop:start
```

Create a portable Windows app folder or an installer:

```sh
npm run desktop:pack
npm run desktop:dist
```

Each build is written to a timestamped folder under `desktop-release/`. On first
launch, the packaged app copies the
`commands/` and `prompts/` folders and an editable `.env` file to
`%APPDATA%\CyberCat\workspace`. Edit those files there, then restart CyberCat to
reload environment settings. Existing files in that workspace are kept when the app
is updated. The Bash commands require `bash` on your Windows `PATH` (for example,
Git Bash). Set `CYBERCAT_BASH_PATH` in the workspace `.env` if Git Bash is
installed in a custom location. The selection features use Windows PowerShell
and run on the local desktop.

## Quick access

Click **Quick search** in the navigation bar or press **Ctrl+K** (**Command+K** on macOS)
to open CyberCat's command palette. Search tool names, saved script names, folders,
or command text. Use **Up/Down** and **Enter**, or click a result. **Escape** closes
the palette and returns focus to where you were.

Type or paste any text to use **Ask assistant** or **Look up or translate** directly.
The selected action submits that text and takes you to its result, keeping the
text available in the destination input for editing or retrying. Saved commands
run through the existing command service without opening logs or moving the page.
Hover or focus **View output** in Command Library to preview the latest output;
move away or press **Escape** to dismiss it. Searching for logs in the palette
also opens this temporary preview.

While the desktop app is running, **Ctrl+Shift+Space** brings CyberCat forward and
opens the palette from another app. Configure `CYBERCAT_PALETTE_SHORTCUT` in the
workspace `.env` and restart CyberCat to change it. The desktop shortcut uses
Electron accelerator names, with `CommandOrControl+Shift+Space` as the default.
If another app owns the shortcut, **Ctrl+K** and the Search button still work;
the Search tooltip reports that the desktop shortcut is unavailable.

Run palette search and desktop shortcut regression checks with `npm run test:quick-access`.

## Keyboard shortcuts

Press **F2** to show a numbered shortcut on every visible, enabled button, tab,
and theme option. Type its number to activate it; **Escape** closes the hints.
This includes copy/audio controls, recent lookups, spelling suggestions, and
command-palette results. Hints stay inside the active dialog when one is open.

| Shortcut | Action |
| --- | --- |
| Alt+1 / Alt+2 / Alt+3 | Commands / Selection Assistant / Translation |
| Ctrl+Tab / Ctrl+Shift+Tab | Next / previous app tab |
| Ctrl+K or Command+K | Quick search |
| Alt+Enter | Run or submit in the current tool |
| Alt+I | Focus the current tool's input |
| Alt+Backspace | Clear the current filter or text when its clear button is available |
| Alt+O | Show command output; Escape dismisses it |
| Alt+T | Focus the theme selector; use Left/Right to choose |

Buttons and tab titles show relevant shortcut hints on hover. **Tab** and
**Shift+Tab**, followed by **Enter** or **Space**, also activate buttons normally.
IME composition and held keys cannot repeatedly submit commands or text.

Run keyboard regression checks with `npm run test:shortcuts`.

## Shared animations

The palette, command selection, theme selector, lookup history,
suggestions, and content tables share the same gliding highlight. Reusable Antd
select, segmented, modal, and table adapters live in
[components/animation](./apps/web/src/app/components/animation/README.md).
Markers and arrows travel inside the highlight so their motion stays synchronized.
Reduced-motion preferences remove scaling and make selection changes immediate.
Run geometry regression checks with `npm run test:animation`.

## Selection Speaker

The selection speaker listens for a global shortcut, reads the current Windows selection, requests audio from an OpenAI-compatible chat completions endpoint, writes a temporary WAV file, and plays it locally.

Configure it in [`.env.example`](./.env.example) through these variables:

- `SELECTION_SPEAKER_SHORTCUT` to change the global shortcut
- `SELECTION_SPEAKER_API_KEY`, `SELECTION_SPEAKER_BASE_URL`, and `SELECTION_SPEAKER_MODEL` for the audio-capable LLM endpoint
- `SELECTION_SPEAKER_VOICE` to choose among the currently supported qwen-omni voices: `Ethan`, `Chelsie`, or `Aiden`
- `SELECTION_SPEAKER_MAX_INPUT_LENGTH` to cap the captured selection before sending it upstream

## Selection Assistant

The selection assistant starts with the service on Windows, listens for a global shortcut, reads the current selection, sends it through the OpenAI JavaScript SDK to an OpenAI-compatible `/chat/completions` endpoint, shows the latest result in the web UI, and appends each output to a local Markdown log.

You can also type or paste text into **Ask about text** in the Selection Assistant
panel. Click **Ask assistant** or press **Enter** to submit. **Ctrl+Enter** (or
**Command+Enter** on macOS) adds a new line. Translation uses the same keyboard
behavior. Manual input uses the same configured model,
prompt, streamed results, copy controls, and output log as the global shortcut.
Empty input is ignored, overlapping requests are blocked, and failed submissions
keep the text available for retry. The Windows selection shortcut still works.

Run the Selection Assistant regression checks with `npm run test:selection-assistant`.

Configure it in [`.env.example`](./.env.example) through these variables:

- `SELECTION_ASSISTANT_SHORTCUT` to change the global shortcut
- `SELECTION_ASSISTANT_API_KEY`, `SELECTION_ASSISTANT_BASE_URL`, and `SELECTION_ASSISTANT_MODEL` for the LLM endpoint
- `SELECTION_ASSISTANT_PROMPT_PATH` to override the default prompt file at [apps/service/src/assets/selection-assistant.prompt.md](./apps/service/src/assets/selection-assistant.prompt.md)
- `SELECTION_ASSISTANT_LOG_PATH` to choose the output-only Markdown log destination

## Translation

Translation reuses the Selection Assistant API key, base URL, and model for
English–Chinese translations. Meanings, pronunciation text, and translations are
AI-generated and labeled as such; they are not verified dictionary definitions.

After submitting a single English word, a local spelling check uses US and UK
English dictionaries through `nspell`. An unrecognized spelling such as
`estmimate` offers selectable corrections such as `estimate`, without generating
a definition or pronunciation for the typo. Selecting a correction keeps the
original query in the input. Corrections work with the keyboard and without an
API key. Technical identifiers such as `ConsecutiveDetailsGroup` are interpreted
as separate words and translated directly on Search, with a possible meaning
and a clear AI label. Names and terms with no spelling alternatives also get an
AI interpretation attempt immediately. When a spelling suggestion is offered,
**Translate as written with AI** can still interpret the original text instead.
If the provider cannot infer a reliable meaning, add a sentence or surrounding
code for context; the UI does not offer the same unsuccessful fallback again.
Suggestions appear after submitting, rather than while typing.

Run the translation regression checks with `npm run test:translation`.

## Commands

CyberCat discovers shell scripts directly from [commands/xgd](./commands/xgd) and [commands/zixiCat](./commands/zixiCat). They run from the repository root:

```sh
bash ./commands/xgd/qwen-chat-llm-test.bash
bash ./commands/xgd/qwen-embed-test.bash
bash ./commands/xgd/qwen-rerank-test.bash
bash ./commands/zixiCat/copy-command2run-remote-bashrc.bash
```
