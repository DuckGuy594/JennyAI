# Changelog

## Orbe Studio 1.0.2 — 2026-12-05

- Fixed the 12 build-time `npm audit` alerts (11 moderate, 1 high) with npm `overrides`: `tar` 8.1.3, `@electron/asar` 4.3.4, `@electron/universal` 3.0.6, `glob` 14.0.7, `minimatch` 11.0.10 and `rimraf` 6.1.4. `npm audit` and `npm audit --omit=dev` now report **0 vulnerabilities**. The packaged app was never affected because these are build tools, but the source tree is now clean.
- Published the sanitized desktop app source in the public repository under `orbe-studio/`. Local-only files (`config.json`, `data/`, `node_modules/`, `dist/`, logs, backups, `secrets.json`, `.env`, `.pfx`) are excluded, the sample player name was replaced and machine-specific benchmark notes were generalized. The app keeps its MIT license and third-party notices.
- Added `.github/workflows/orbe-studio-sign.yml` and `.signpath/artifact-configuration.xml` for the SignPath Foundation. The workflow installs, audits, tests, builds the portable ZIP and the NSIS installer, submits the unsigned installer to SignPath, waits for manual approval, verifies the Authenticode signature and regenerates `latest.yml` and the `.blockmap` from the signed bytes with `scripts/finalize-signed-release.mjs`. The 1.0.2 installer itself remains **unsigned** until the SignPath account and organization are approved.
- Bumped the app to 1.0.2 in `package.json`, `package-lock.json`, `GATEWAY_VERSION` and the UI footer; updated the app README, ROADMAP, SECURITY and SIGNING documents.
- Validation: 206/206 automated tests, `npm audit` and `npm audit --omit=dev` both 0. The portable build answered `/health` with version 1.0.2 on an isolated data folder and released the test port on exit.
- Release assets: `Orbe-Studio-1.0.2-win-x64.zip` (161,458,282 bytes, SHA-256 `92B6A5EF6D95616E05687E6EC7BA3876A7E3464780E31DFA2A6712F34D03FF5C`), `Orbe-Studio-Setup-1.0.2-win-x64.exe` (122,855,920 bytes, SHA-256 `1402184A2E755A2ED550F2CF9FB27198952CEFD01F4FD4D50511CF809AAFCD3E`), `latest.yml` (367 bytes, SHA-256 `F8831B4BC179A3061DC8CBD3A640BA7C609D47383BE2EF8C48C4818ECB78DC35`), `Orbe-Studio-Setup-1.0.2-win-x64.exe.blockmap` (129,971 bytes, SHA-256 `8F243BC9095A914F5AFB9750808B4A6BD23B5317BD8B759AB9EBCF2C45BD9B4F`) and `jennyai-2.2.3.jar` (447,962 bytes, SHA-256 `D8CC8DAE9EE80CF0005C3EB91D4EC20FA6E5826A7437072B190ED3B3262A5F93`).
- The addon remains **2.2.3**; the JAR is unchanged and not reuploaded. No gameplay, relationship, consent, scene, animation or backend-contract changes. The 1.0.1 release and its assets are preserved.

## Orbe Studio 1.0.1 — 2026-12-05

- Added **free-model presets** to the OpenAI-compatible card: OpenRouter (`openrouter/free`), Groq (`openai/gpt-oss-120b`) and the Gemini free models. The preset selector now marks free providers, a **Free model** selector fills the model field with current IDs, and the API-key link opens the correct dashboard (`openrouter.ai/keys`, `console.groq.com/keys`, `aistudio.google.com/app/apikey`). Keys remain user-supplied and are stored only on the user's machine.
- Added free-model lists: OpenRouter `openrouter/free`, `google/gemma-4-31b-it:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`, `recursive/flint-v1.1:free` and `baidu/ernie-5.5-flash-preview:free`; Groq `openai/gpt-oss-120b`, `openai/gpt-oss-20b` and `qwen/qwen3.8-27b`; Gemini `gemini-flash-latest`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite`.
- Fixed the retired **Gemini 2.0** default. New installations and empty settings now use `gemini-flash-latest`, an alias that follows the current Flash model; the Gemini 2.0 API no longer works in new projects.
- The provider model list now marks models whose OpenRouter prompt and completion prices are both zero as **free**, and the UI shows a free badge on the model rows.
- Fixed switching OpenAI → OpenRouter leaving the free-model field hidden and the key link pointing to the old provider.
- **Addon 2.2.3:** an empty `voiceId` now means `orbe`, so the local PT-BR voice works out of the box; `voiceId` defaults to `orbe`, and both spawn and `speak` use the effective ID. The Windows SAPI path was verified with **Microsoft Maria Desktop** (pt-BR, female): 6,065 ms of MP3 audio, 49,110 bytes. `enableVoice: false` remains the way to disable speech.
- Updated English, Spanish and Russian texts for the free-model selector, free badge, key links and the `voiceId` behavior; the i18n audit covers the new strings.
- Code signing: added `SIGNING.md` with the **SignPath Foundation** (free OV for open source) workflow and the current blocker (the desktop app source is not in the public repository), plus `SECURITY.md` documenting API-key handling and the build-time `npm audit` risk. `npm run signing:check` now points to SignPath. The 1.0.1 installer remains **unsigned**.
- Updated Electron to 45.6.1 and electron-builder to 26.18.1. `npm audit` still reports 12 build-tool alerts (11 moderate, 1 high, via `electron-builder`/`tar`); the packaged app is not affected and `npm audit fix --force` would downgrade electron-builder.
- Validation: 206/206 automated app tests, including free presets, free-pricing detection and the voice path. The packaged UI was checked with a clean console: OpenRouter, Groq and Gemini presets, free-model lists, key links and the TTS test (`/api/tts/test` returned 200). The 1.0.1 installer updated the existing per-user 1.0.0 install in place, preserved `%APPDATA%\Orbe Studio` byte for byte (including all six profiles, `pt_br` and the four backups) and recreated the Desktop and Start Menu shortcuts. The installed app answered `/health` 1.0.1. The real GitHub update path was also tested from the installed 1.0.0: the updater found 1.0.1, downloaded the exact 122,855,734-byte installer, installed it on quit and the launched app answered `/health` 1.0.1. The portable ZIP smoke test on an isolated data folder reported `supported: false, reason: portable` and version 1.0.1.
- Release assets: `Orbe-Studio-1.0.1-win-x64.zip` (161,461,349 bytes, SHA-256 `0EA78B3D7DD57290A88523FD57760A618647A2EFB69D6DE730011FD665631CB5`), `Orbe-Studio-Setup-1.0.1-win-x64.exe` (122,855,734 bytes, SHA-256 `32530682E251DB75127BDBEA355C9A50D8D138BE4BBE7571EEFB2CC4B4C8E1E9`), `latest.yml` (367 bytes, SHA-256 `11434F5347F9BC48E7AC847793DC2F0FA64D6E9354146105EB60768E5D239D4A`), `Orbe-Studio-Setup-1.0.1-win-x64.exe.blockmap` (129,889 bytes, SHA-256 `A1D4C1DCE1B7DA9762534278E23CE064253123F93F0307201DF19AD567C1FFDF`) and `jennyai-2.2.3.jar` (447,962 bytes, SHA-256 `D8CC8DAE9EE80CF0005C3EB91D4EC20FA6E5826A7437072B190ED3B3262A5F93`). `SHA256SUMS.txt` lists the app assets.
- The 1.0.0 release and its assets are preserved. No gameplay, relationship, consent, scene or animation changes beyond the addon voice request.

## Orbe Studio 1.0.0 — 2026-12-05

- Added **automatic updates** to the Windows installer through `electron-updater` 6.8.11 and the GitHub provider: check 15 seconds after launch and every 4 hours, download in the background with percentage and speed, and install only after the user confirms **Restart and install**. `autoInstallOnAppQuit` applies a downloaded update when the app is closed normally.
- Added an IPC/preload bridge (`orbe:updater-status`, `check`, `download`, `install`, `setEnabled`) and a serializable updater state persisted to `updater-state.json` for diagnostics.
- Added updater UI: a download/install banner on the dashboard, a status card with progress and actions in Settings, and an **Automatic updates** preference saved in `profiles.json`. The portable ZIP and standalone gateway report that automatic updates are unavailable and keep the GitHub link.
- Frozen the local formats for the 1.x line: `profiles.json` version 1, `orbe-backup` schema 1 and `.orbe` pack schemas 1/2. Files from a newer version are refused with a clear message instead of being downgraded or rewritten. Profile writes remain atomic. The full contract is in `FORMATS.md`.
- Added explicit format-version errors for profile state, backups and `.orbe` packs, plus tests that verify a newer `profiles.json` is neither renamed nor overwritten.
- Prepared **code signing**: documented `CSC_LINK` and `CSC_KEY_PASSWORD`, added `npm run signing:check`, and made `forceCodeSigning: false` explicit. Without a certificate the installer is still unsigned and SmartScreen may warn.
- The installer build now emits `latest.yml`, `app-update.yml` and the installer `.blockmap`, which must be published with the release for automatic updates.
- Added `electron-updater` (MIT) and its transitive dependencies to the packaged app; the third-party notices were updated.
- Validation: 205/205 automated app tests, including the new format guards, the automatic-update preference and the updater availability/notes/error helpers.
- Release assets: `Orbe-Studio-1.0.0-win-x64.zip` (161,331,463 bytes, SHA-256 `151DC64ABF2B17DB4EEB97D3BF9B5F200CE93D468CC2D42A1AB4B8C57F596716`), `Orbe-Studio-Setup-1.0.0-win-x64.exe` (122,740,947 bytes, SHA-256 `1E38A2927B711C40E1D71EA39E988605DA057A7BD85558EEBCAD4D8D79D006FB`), `latest.yml` (367 bytes, SHA-256 `9FB52A76A9C389CE6721C59AE69A7EC69B70882FFE719F4F64CF80A9E817D541`) and `Orbe-Studio-Setup-1.0.0-win-x64.exe.blockmap` (129,961 bytes, SHA-256 `117F42475C614351DBF2B7EE4C04D00F1985334910EA18F0C8261AEA7BF23FEA`). `SHA256SUMS.txt` lists all four.
- The addon remains **2.2.2**; the JAR is unchanged and not reuploaded. No gameplay, relationship, consent, scene, animation or backend-contract changes. The 2.2.2 release and its assets are preserved.

## Orbe Studio 0.19.0 — 2026-12-05

- Added **Viewer 2.0** on the 3D Models page: a **keyframe timeline** with a draggable playhead, current time and duration, replacing the old standalone scrub bar.
- Added a **bone hierarchy** tree. Roots, children and orphan bones are listed; clicking a bone centers the camera on it, including bones without geometry (world position fallback).
- Added a **Minecraft ruler**: ground lines, adaptive ticks and labels in model units. In `.bbmodel`, 1 unit = 1 block; the ruler follows the model size and can be toggled.
- Added **transparent PNG** capture: the toolbar toggle hides the grid and ruler, clears the background to alpha 0 and saves `*-transparente.png`.
- Added **turntable export** in WebM (MediaRecorder, VP9/VP8 when available) or GIF (`gifenc` 1.0.3, 10 fps, per-frame palette), with 3/5/8 s duration and 360/540/720 px size (GIF capped at 540 px). The current animation is recorded and the camera is restored afterwards.
- Added **side-by-side comparison**: open a second `.bbmodel`/`.glb/.gltf` next to the first, align both on the ground, synchronize the selected animation and compare format, dimensions, triangles, bones and meshes. Removing the comparison restores the scene and framing.
- Fixed `collectKeyframes` for typed arrays: GLTFLoader supplies `Float32Array` times, so the timeline previously showed no markers for `.glb/.gltf` animations.
- Added `gifenc` 1.0.3 (MIT) to the viewer bundle and `THIRD-PARTY-NOTICES.txt`.
- Allowed `blob:` in `media-src` so locally generated videos can be previewed without loosening script or connection rules.
- Added the new viewer strings to English, Spanish and Russian; the i18n checker now scans `app.js` and `viewer.js`.
- Validation: 197/197 app tests, including 5 new pure-helper tests and i18n coverage. Real UI on an isolated gateway: a skinned GLB with two bones and an animation showed the timeline at 0/50/100%, the `Root → Arm` tree, bone camera focus and a transparent PNG with alpha 0 at the corner and an opaque center; turntable produced a 562,792-byte WebM and a valid 360×360 `GIF89a` of 129,032 bytes; comparison with a second GLB aligned both models, synchronized the animation and listed both stats, and removal restored the scene; a `.bbmodel` with groups and animation showed `Root → Arm`, 49 keyframes, 12 triangles and the block ruler. Console clean.
- `Orbe-Studio-0.19.0-win-x64.zip`: 160,574,276 bytes, SHA-256 `37DCC564CE4FEAE06E70BD796674ADF287E0FFE51435793707C4FCDDA40F0B21`. `Orbe-Studio-Setup-0.19.0-win-x64.exe`: 122,542,954 bytes, SHA-256 `A94C6178FC3FB64CCDDB9CC5910685B489632D4FEE5BF467BC114B3123A76546`.
- The addon remains **2.2.2**; the JAR is unchanged and not reuploaded. No gameplay, relationship, consent, scene, animation or backend-contract changes. The 2.2.2 release and its assets are preserved.

## Orbe Studio 0.18.0 — 2026-12-05

- Added the **Ollama manager** on the Models page: status, version, ownership, disk usage and free space, with **Start Ollama** / **Stop Ollama** for the process the app itself launched. An externally started Ollama is explained instead of being killed.
- Added model **download with live progress** through local Ollama (`POST /api/ollama/pull`, NDJSON): percentage, bytes, status and **Cancel**. Re-running a cancelled pull resumes missing layers; concurrent pulls return HTTP 409.
- Added model **removal** with confirmation and a usage warning, **Unload** for models currently in memory (`/api/ps`), and **Benchmark** with 1–3 runs reporting load, prompt, generation, total time and tokens/s.
- Added a global **`keep_alive`** setting (preset, unload when done, 5/10/30 minutes, 1 hour, forever). Empty keeps the preset value; `0` unloads immediately; `-1` keeps the model loaded.
- Fixed numeric `keep_alive`: Ollama rejects `"-1"` as a string with `time: missing unit in duration "-1"`; the gateway now sends `-1` and `0` as numbers and durations as strings.
- The Library now offers **Download** for models that are not installed, using the same local Ollama pull flow.
- System language on first run: new installs default to **Automatic (system)**, mapping the base language (`pt` → pt-BR, `en` → English, `es` → Spanish, `ru` → Russian) with English fallback. Explicit choices and existing installations keep their saved language.
- Translation audit: added the new manager, benchmark and keep-alive strings plus the missing `modelo disponível` plural unit to English, Spanish and Russian; the checker now validates every singular used by `countText`/`plural`.
- Validation: 192/192 app tests, including 11 Ollama manager tests and API route coverage. Real Ollama 0.40.19: status/disk, benchmark (12.4 tokens/s average on `qwen2.5:1.5b`), a 398 MB download of `qwen2.5:0.5b`, cancel without a partial model, removal, unload, managed start/stop, and a real chat with `keep_alive: -1` (expiry in 2319). UI checked in English, Spanish and Russian with a clean console. The 0.18.0 installer updated the existing per-user 0.17.1 install in place, preserved `%APPDATA%\Orbe Studio` byte for byte (including all six profiles and the saved language), recreated the Desktop and Start Menu shortcuts, and the installed app answered `/health` 0.18.0 with the manager card online.
- `Orbe-Studio-0.18.0-win-x64.zip`: 160,501,186 bytes, SHA-256 `F24ADA3FD309F659533A48A9497E4575CF114F43629F83B3C01DF4CDCBBBCA5A`. `Orbe-Studio-Setup-0.18.0-win-x64.exe`: 122,515,963 bytes, SHA-256 `32C8041E95C9968DC4678221890F8B87B0336E46518B24D8F9C91C37CEF4062C`.
- The addon remains **2.2.2**; the JAR is unchanged and not reuploaded. No gameplay, relationship, consent, scene, animation or backend-contract changes. The 2.2.2 release and its assets are preserved.

## Orbe Studio 0.17.1 — 2026-12-04

- Fixed the Ollama filler heuristic: a reply that is only "Então vamos lá..." (or "Vamos lá...") is now treated as filler when the player asks for content, so the adapter retries once with a targeted nudge instead of accepting the transition line.
- Added a regression test based on the real `qwen2.5:1.5b` story turn: the first reply is filler, the second is substantive, and the adapter must return the second one.
- Validation: 171/171 app tests. Real Ollama (`qwen2.5:1.5b`) story turn on an isolated gateway produced a substantive reply; the exact filler was not accepted. UI validation on the real gateway covered streaming, stop, regenerate, comparison, inspector and copy with a clean console. Portable ZIP 0.17.1 smoke on an isolated data folder and port 4409 confirmed `/health` 0.17.1, `/ui/`, `start/delta/done` streaming, inspector, regeneration and comparison rejection outside Ollama; the packaged app also answered a real Ollama story turn. The installer updated the existing per-user 0.17.0 install in place, preserved `%APPDATA%\Orbe Studio` and all six profiles, recreated the Desktop shortcut and answered `/health` 0.17.1 in Ollama mode.
- `Orbe-Studio-0.17.1-win-x64.zip`: 160,477,294 bytes, SHA-256 `9CCAB1701D5457829C73474B5DECE79ABDF4A5AEB99C7C667AE0BB06498AC378`. `Orbe-Studio-Setup-0.17.1-win-x64.exe`: 122,499,852 bytes, SHA-256 `F5029944C9BA428FD5C959C512DB1AE8AB456554C50CF21F4A63297E8CA04A77`.
- The addon remains **2.2.2**; the JAR is unchanged and not reuploaded. No gameplay, relationship, consent, scene, animation or backend-contract changes. The 2.2.2 release and its assets are preserved.

## Orbe Studio 0.17.0 — 2026-12-04

- Added **Chat console 2.0**: replies stream into the test chat as the model generates, with a blinking caret and a **Stop** button that cancels the request without saving a partial reply.
- Added **Regenerate** in the chat header and on the last test message. The previous reply stays visible until the new one succeeds; interrupted turns can be completed without duplicating the player message.
- Added **Copy** on every message and on comparison results, plus a toast confirmation.
- Added a **prompt/tools inspector** showing the system prompt, messages that would be sent, available tools and model/preset settings without calling the model. It can copy the prompt or the full JSON.
- Added **model comparison** for Ollama: up to four installed models answer the same message and history one at a time, side by side, with latency, tokens and copy buttons. Comparison results are not written to history.
- New app-only routes: `POST /api/test-chat/stream` (NDJSON `start`/`delta`/`done`/`error`), `/api/test-chat/regenerate`, `/api/test-chat/compare` and `/api/test-chat/inspect`. The existing `/api/test-chat` JSON route still works.
- Streaming adapters: Ollama `/api/chat` with `stream: true`, OpenAI-compatible SSE and Gemini `streamGenerateContent?alt=sse`. Partial JSON is reduced to the `message` text; the final `done` event replaces the preview with the normalized reply.
- Test-chat history now keeps `source: "test"` so regeneration is offered only for test turns and still never contaminates the in-game context.
- Added 31 translated strings in English, Spanish and Russian, plus streaming, message-action, inspector and comparison styles.
- Validation: 170/170 app tests, including NDJSON streaming, client abort, regeneration without duplication, comparison in Ollama mode and rejection outside it, inspector without a model call, partial-JSON extraction, OpenAI/Gemini SSE and translation parity. Browser validation covered streaming, stop (partial discarded, user turn kept), regenerating an interrupted turn, copy, inspector and two-model comparison on an isolated fake Ollama gateway, with a clean console.
- Portable ZIP smoke on an isolated data directory and port 4406 confirmed `/health` 0.17.0, `/ui/`, NDJSON streaming (`start,delta,done`), inspector, regeneration and comparison rejection outside Ollama; the port was released on exit. Installer silently installed on port 4407, answered `/health` 0.17.0, repeated the same API smoke, and uninstalled while preserving `%APPDATA%\Orbe Studio`.
- `Orbe-Studio-0.17.0-win-x64.zip`: 160,476,885 bytes, SHA-256 `FA5E7B102E4B5D5FD4D006DD324223850B5C7DDFF601331272754D990707E565`. `Orbe-Studio-Setup-0.17.0-win-x64.exe`: 122,499,379 bytes, SHA-256 `AA50A09C14E79EF5B54D4FD12EDB944C7A47D8E3148868F16F890287E9635881`.
- The addon remains **2.2.2**; the JAR is unchanged and not reuploaded. No gameplay, relationship, consent, scene, animation or backend-contract changes. The 2.2.2 release and its assets are preserved.

## Orbe Studio 0.16.1 — 2026-12-04

- Added **Backup 2.0**: restore preview before applying, automatic-backup list, local `.json` file picker and an **Open backup folder** action.
- Restores can be complete or selective by **profiles** (persona, prompt, preset and memory), **history** (messages only), **settings** and **packs**. Unchecked sections stay unchanged; history without profiles applies only to characters that already exist.
- Every restore still writes a `pre-restore-*.json` safety copy. API keys remain excluded.
- `POST /api/backup/preview` summarizes date, version, profiles, messages, packs and settings without mutating data. `/api/restore` accepts either a backup object or a validated `auto-backup-*.json` filename; path traversal is rejected.
- Added 26 translated strings in English, Spanish and Russian, plus light-theme and small-screen styles for the restore modal.
- Validation: 155/155 app tests; browser flow covered automatic-backup preview, history-only restore (Jenny 4 → 2 messages without changing model/language), section toggles, file preview, backup-folder fallback, light theme and a clean console; portable ZIP smoke on an isolated data directory and port 4403 confirmed `/health` 0.16.1, NPC smoke, `/ui/`, connection test, support bundle, preview, selective restore and traversal rejection (400); installer silently installed/uninstalled while preserving `%APPDATA%\Orbe Studio`.
- `Orbe-Studio-0.16.1-win-x64.zip`: 160,463,328 bytes, SHA-256 `4D1F02F3371BD028922A2111339B862B044E513D5105501774E6F9AFCCF74AC8`. `Orbe-Studio-Setup-0.16.1-win-x64.exe`: 122,488,062 bytes, SHA-256 `9160889CE098D28054CD0937B42CBB2601899469245E5C98872C38751D74CF80`.
- The addon remains **2.2.2**; the JAR is unchanged and not reuploaded. No gameplay, relationship, consent, scene, animation or backend-contract changes. The 2.2.2 release and its assets are preserved.

## Orbe Studio 0.16.0 — 2026-12-04

- Added a **studio health checklist** to the Overview: gateway, active backend, default model, last addon call and automatic backup, each with a direct action and a ready-count badge.
- Added **Test connection**, which makes a real call to the active backend and shows provider, model, latency and error; in test mode it confirms the local protocol.
- Added a **live addon card** showing the last route, game, relative time and total calls received since the gateway started, refreshed every 12 seconds. Tracking is in memory only and covers `responses`, `spawn`, `chat`, `kill` and `tts`.
- Added **manual update checks** (`GET /api/update-check`): the local gateway reads the latest GitHub release with a 10-minute cache and extracts the app version from the release name/body. Nothing is downloaded or installed, and the request only happens when the user clicks.
- Added a **command palette** (`Ctrl+K` or the titlebar search button) for pages and actions, with arrow/Enter/Esc navigation.
- Added a **logs modal** with up to 300 events, filter by info/warn/error, copy and `.txt` download; `/api/logs` accepts `limit` 1–500 and returns `total`.
- Added a redacted **support bundle** (`GET /api/support`) with version, client state, diagnostics and recent logs; keys and user paths are removed.
- All new strings are translated into English, Spanish and Russian, with key-parity tests.
- Validation: 151/151 app tests; UI exercised in a browser with the real gateway (health checklist, connection test, live addon update after a spawn, log filter, palette navigation, update check, light/dark theme, clean console); portable ZIP smoke on an isolated data directory and port 4402 (`/health` 0.16.0, `/ui/` with the palette, connection test ok, support bundle 200, port released); installer silently installed and uninstalled while preserving `%APPDATA%\Orbe Studio`.
- `Orbe-Studio-0.16.0-win-x64.zip`: 160,455,824 bytes, SHA-256 `BA546B46103DFB0D363CB97749555AB0EDC69B91C5D34994BBB20D47F1421186`. `Orbe-Studio-Setup-0.16.0-win-x64.exe`: 122,480,983 bytes, SHA-256 `12F8264FE442B767211BF6F81721B95D4FFCE3AB4EF04BF5C515CD0FB3385DDF`.
- The addon remains **2.2.2**; the JAR is unchanged and not reuploaded. No gameplay, relationship, consent, scene, animation or backend-contract changes. The 2.2.2 release and its assets are preserved.

## 2.2.2 — 2026-12-04

- Made the in-game unreachable message name the configured backend. When `baseUrl` points to Orbe Studio (anything that is not Player2 or port `4315`), the addon now says “O Orbe Studio não está ligado”; when it points to Player2, the Player2 wording is kept. The message uses a `%s` placeholder in all 11 language files, and a regression test covers both backends.
- Updated the portable app asset and added a Windows installer for **Orbe Studio 0.15.0**:
  - **3D model viewer:** opens Blockbench `.bbmodel` projects and Blender-exported `.glb`/`.gltf`, with animation playback, statistics, a Minecraft/GeckoLib checklist, GLB export, PNG capture and up to 12 recent files stored locally in IndexedDB. Files are processed in the app window and are never uploaded. Direct `.blend` support is out of scope; export to `.glb`/`.gltf` in Blender.
  - **Light/dark theme:** persisted in settings, applied on boot and synced with the Electron title bar.
  - **Automatic backup:** enabled by default every 24 hours, keeps 7 rotated copies in `data/backups`, never includes API keys, and adds a **Fazer backup agora** action.
  - **GPU/VRAM detection:** local detection through `nvidia-smi`, the Windows driver registry or macOS `system_profiler`, cached for 10 minutes. VRAM only caps the Library recommendation downward.
  - **Windows installer:** per-user NSIS x64 installer with desktop and Start Menu shortcuts, selectable install folder and uninstall that preserves `%APPDATA%\Orbe Studio`. The portable ZIP remains available. The installer is unsigned, so SmartScreen may warn.
- Validation: addon 56/56 tests; app 145/145 tests; Electron viewer loaded an embedded-base64 `.gltf` (1 mesh, 12 triangles, 1 animation), saved a recent entry, exported GLB and PNG with a clean console; light theme and automatic backup were exercised; the final installer was silently installed and uninstalled, creating and removing both shortcuts while preserving a marker in `%APPDATA%\Orbe Studio`.
- `jennyai-2.2.2.jar`: 447,868 bytes, SHA-256 `6D2F6D64024C31C6C3ABEA08738349012E0D8D5ADD3825CD20017530B7895D70`. `Orbe-Studio-0.15.0-win-x64.zip`: 160,440,698 bytes, SHA-256 `535D067ABFA12E0D6CFC94C77C6649048673328A2686F7E573C7769BF533204A`. `Orbe-Studio-Setup-0.15.0-win-x64.exe`: 122,470,826 bytes, SHA-256 `EDE7948EC733D28ACFDB7870BC758BF74CBFC01F04CDA0512AA32EE19402E692`.
- No other gameplay, relationship, consent, scene, animation or backend-contract changes. The 2.2.0 and 2.2.1 release history and assets are preserved.

## 2.2.1 — 2026-12-04

- Added `pt_pt` and the regional Spanish language files (`es_ar`, `es_cl`, `es_ec`, `es_mx`, `es_uy`, `es_ve`) as copies of the existing translations, so the radial menu and the rest of the addon follow the game locale instead of falling back to English. All 72 compiled classes remain byte-identical to 2.2.0; only language resources and version metadata changed.
- Updated the portable app asset to **Orbe Studio 0.14.0**. It adds read-only diagnostic and catalog exports (redacted, without conversation text, keys, user paths or embedded covers) and consistent spacing between explanatory text and action buttons in Settings. It keeps the **0.13.0** SFW model library, the first-run help guide and `?` button, a confirmation when a Library preset or recommendation is applied, and the current profile/model/preset row. The gateway now states the player's name in the prompt, forbids addressing the player with the character's own name, cleans self-address deterministically, corrects a model-chosen wave to a dance when the player asks for one or accepts a dance invitation, keeps `spoken_text` aligned with the full chat line, trims replies to two sentences, retries empty/template/repeated/refusal/curiosity-deflection/question-dodging/farewell replies once with a targeted nudge, answers yes/no questions directly, addresses the player in the singular, and ignores an identical message while the previous reply is still queued.
- Validated with real Ollama and `qwen2.5:3b`: greeting with `wave` and the player's name, dance request with `fortnite`, refusal with no command, farewell with `wave_idle`, and “Sim!” after a dance invitation continuing the dance. A nine-turn quality battery kept 8/9 replies contextual after the second pass, with 6.6–13.9 s after warmup and 12–23 s for the first reply. Local tests: 140/140.
- `jennyai-2.2.1.jar`: 447,834 bytes, SHA-256 `EFC02E6AC3C211E2CDCCCA178E94AF9B9213562CB07405C3093FC936D25BE5BE`. `Orbe-Studio-0.14.0-win-x64.zip`: 160,152,865 bytes, SHA-256 `FB9B6CEE9601234874255FED5475D1375D4D2553EFCFB4EF0630C7160DD990E6`.
- No gameplay, relationship, consent, scene or backend changes.

## 2.2.0 — 2026-12-01

- **2026-12-04:** the portable app asset was updated to **Orbe Studio 0.13.0** (SFW model library). It adds a static, curated catalog of 10 SFW models and four hardware presets, with RAM/CPU recommendations, installed-state detection, copyable `ollama pull` commands and no automatic downloads. Applying a preset changes only power/overrides. It also repairs default taglines saved with `U+FFFD` by older versions without touching custom taglines, and preserves history. The gateway now normalizes animation tool calls from small models (canonical `{name, arguments}`, flat arguments and function wrappers) and adds a safe `wave`/`wave_idle` fallback for greetings and farewells when the model returns no command; `qwen2.5:3b` is recommended for context-based animations. The addon JAR is unchanged; gameplay, relationships, scenes, consent and backend usage are untouched. Local tests: 118/118.
- **2026-12-04:** the portable app asset was updated to **Orbe Studio 0.12.0** (Creator 2.0). The `.orbe` format moves to schema v2 with declarative **content skills** (tone, style or lore text, never executable code) and a `kind` field; the Creator library gains search by name/author/tag and a type filter, and the editor edits skills. Selected skills are appended to the character prompt inside a fixed guarded block that keeps game rules, tools, consent, relationships, scenes and safety above them; persona + skills is capped at 8,000 characters and rejected before any profile change, and revert still restores the pre-pack snapshot. The free offline Orbe Tools catalog gains **Ateliê de Estilo** (PT-BR, `style`, five skills), and schema v1 packs remain importable and are normalized to v2. The addon JAR is unchanged; gameplay, relationships, scenes, consent, animations and backend usage are untouched.
- **2026-12-03:** the portable app asset was updated to **Orbe Studio 0.11.0**. It adds local PT-BR voice output through Windows SAPI: the app selects an installed female pt-BR voice, returns MP3 to the addon, and lets the user enable, choose and test the voice in Settings. Piper is optional and no Piper binary or voice is bundled. The audio is generated offline, limited to 600 characters and 700 KB per reply, and the addon plays up to 30 seconds. The addon JAR is unchanged; gameplay, relationships, scenes, consent, animations and backend usage are untouched.
- **2026-12-03:** the portable app asset was updated to **Orbe Studio 0.10.0**. It adds local conversation memory summaries (older turns are folded into a compact extractive summary, with no extra model call and no invented facts), latency/memory metrics for the last 60 replies (no conversation text is stored) and an advisory preset recommendation based on RAM, CPU and recent latency. The addon JAR is unchanged; gameplay, relationships, scenes, consent, animations and backend usage are untouched.
- Rebranded the public setup around **JennyAI Local** as the recommended AI backend. **Player2** remains optional and clearly separated.
- The separate portable app asset was updated to **Orbe Studio 0.9.1** (formerly JennyAI Local). It adds an 18+ first-use notice (acceptance required; positioning/terms, not identity verification), JSON backup/restore for profiles, history, settings and packs (API keys excluded; restoring creates a safety copy), a redacted diagnostics report, a separate key per cloud provider and Windows DPAPI encryption for `secrets.json` in the desktop app. On top of that, 0.9.0 added pack application and revert to the free **Orbe Tools** catalog and the local **Creator Studio** for declarative `.orbe` packs. Applying a pack previews the persona, preset and chat suggestions; the persona replaces only the character's identity prompt, and the change can be reverted from Agents, Chat or the agent settings. Name, history, relationships, scenes, animations and game rules are untouched. Orbe Tools ships three curated packs, works offline and installs into the Creator library without an account, checkout or community uploads. The addon JAR is unchanged. Profiles, history and API keys still migrate automatically.
- Updated the Mod Menu description, in-game messages and documentation to refer to the configured AI backend instead of naming Player2 everywhere.
- Kept the Player2 compatibility layer, legal notices, privacy warning and terms-of-service warning for users who choose Player2.
- No changes to gameplay, relationship rules, morph behavior, scene consent, animations or backend token/credit usage.

## 2.1.0 — 2026-12-01

- Added full interface translations for **Brazilian Portuguese, English, Spanish and Russian** (347 keys per language, validated for key parity).
- Added a separate **AI language** setting: Auto (game language), Portuguese, English, Spanish or Russian. Chat replies, scripted lines, command feedback and relationship text follow this setting.
- Added a short language instruction to the Player2 system prompt and restarted active Player2 NPCs when the language changes, so the next conversation uses the new language.
- Added localized reasons for unavailable menu actions, relationship history, autonomy lines, status output and Pleasure Horizons bridge diagnostics on the server.
- Added language and TTS tooltips to the settings panel. **Voice output (TTS) remains Brazilian Portuguese only.**
- Repository preparation for open source: MIT license, third-party notices, English README with a Portuguese section, original mod icon, GitHub Actions build and an expanded `.gitignore`.
- Added `SECURITY.md`, `TRADEMARKS.md`, GitHub issue templates and a pull request template for support, security and branding guidance.
- Hardened debug logs: chat response bodies and malformed stream lines are no longer logged, and settings changes log the player UUID instead of the display name. Documented exactly which data is sent to Player2.
- Rewrote the five default personality descriptions as original text that preserves each character's traits without Pleasure Horizons-specific lore. Existing default configs are migrated by SHA-256 hash; custom texts are preserved.
- No changes to gameplay, relationship rules, morph behavior, scene consent, animations or Player2 token usage.

## 2.0.0 — 2026-11-30

- Added the `first_meet` gesture and the `hug_player` clip for Jenny, Mika, Lucy, Bia, Slime Girl and Galath.
- The first-meeting menu now waits for the gesture to finish before opening.
- Kept the 1.9.0 radial menu, autonomy, day/night routine, home visits, persistent state, hardened Pleasure Horizons bridge and morph commands.

## 1.9.0

- Radial interaction menu, local autonomy, day/night routine, home visits, persistent state and morph commands.

## Earlier versions

See the GitHub releases page for the full history.
