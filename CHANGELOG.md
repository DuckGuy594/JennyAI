# Changelog

## 2.2.0 — 2026-12-01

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
