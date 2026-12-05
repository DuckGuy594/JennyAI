# Jenny AI

Unofficial AI companion addon for **Pleasure Horizons** on **Minecraft 1.21.1 / Fabric**.

Jenny AI connects compatible Pleasure Horizons NPCs to **Orbe Studio** (recommended, formerly JennyAI Local) or [Player2](https://player2.game/) (optional) for in-character chat while keeping movement, routines, relationships, scenes and animations under server-side rules. It is an independent addon/bridge: **no models, textures, sounds, animations or source code from Pleasure Horizons are included in this repository**.

> **18+ notice:** Pleasure Horizons is an adult mod. This addon is intended for adults. You must install Pleasure Horizons and an AI backend (Orbe Studio or Player2) separately and follow their terms.
>
> **Player2 terms (only if you use Player2):** Player2's Terms of Service prohibit obscene or pornographic content. Keep the text you send to Player2 within their rules; the addon does not change Player2's terms.

> **Project status:** unofficial addon maintained on a best-effort basis. Only the latest 2.x release is supported. This repository is SFW: it contains no explicit assets or screenshots. Adult content belongs to your local Pleasure Horizons installation and its own channels.

**Current release: 2.2.3** — this patch makes an empty `voiceId` behave as `orbe`, so the local PT-BR voice works out of the box, and keeps the backend-aware unreachable message (“O Orbe Studio não está ligado” for Orbe Studio, Player2 wording for Player2). It includes **Orbe Studio 1.0.4**, with the local gateway token, Host/Origin hardening, a re-runnable first-run wizard, app CI, the Windows tray with optional auto-start and 226 automated tests, plus the 1.0.4 fix to the Orbe Tools catalog note, on top of the free-model presets for OpenRouter/Groq/Gemini, the current Gemini Flash alias and automatic updates; the app keeps the 0.15.0 3D viewer, a local **3D model viewer** for Blockbench `.bbmodel` and Blender-exported `.glb`/`.gltf` (animations, stats, Minecraft/GeckoLib checklist, GLB export, PNG capture and recent files), a light/dark theme, automatic local backups with rotation, local GPU/VRAM detection for library recommendations, and a per-user Windows installer; the portable ZIP remains available. The app keeps the 0.13.0 SFW model library, the 0.14.0 read-only diagnostic/catalog exports, local PT-BR voice through Windows SAPI (MP3, voice selection and an audio test; Piper optional), memory summaries, latency/memory metrics, the 18+ first-use notice, JSON backup/restore, redacted diagnostics, per-provider cloud keys and Windows DPAPI encryption, pack application/revert, the free **Orbe Tools** catalog and the **Creator Studio** for open `.orbe` packs. The gateway also tells the model the player's name, prevents the character from addressing the player with her own name, corrects a model-chosen wave to a dance when the player asks for one or accepts a dance invitation, keeps `spoken_text` aligned with the full chat line, trims replies to two sentences, retries refusal/curiosity/question/farewell replies once with a targeted nudge, answers yes/no questions directly, and ignores an identical message while the previous reply is queued. Orbe Studio remains the recommended AI backend, replacing JennyAI Local; profiles, history and API keys migrate automatically. Player2 remains an optional, clearly separated alternative. See [CHANGELOG.md](CHANGELOG.md).

## Features

- **Free chat with Orbe Studio (recommended) or Player2** for Jenny, Mika, Lucy, Bia, Slime Girl and Galath, each with her own personality and memory context.
- **Relationship progression** per player and per character: Unknown, Friend, Girlfriend and Wife, with proposals, gifts and recent history stored inside the world.
- **Local autonomy**: first meeting, follow/stay/come, sitting, lying down, opening wooden doors, day/night routine, sleeping, and scheduled visits to the player's home.
- **Radial interaction menu** (`R`) with server-side validation and a short reason whenever an action is unavailable.
- **Optional intimacy flow** gated by relationship level, desire, privacy and explicit consent on both sides. The addon never starts a Pleasure Horizons scene without player and NPC consent.
- **Expressive gestures, sounds and optional AI-requested animations**, always limited to animations validated for each character.
- **Morph commands** using Pleasure Horizons' native morph system; the addon only changes the appearance of the player who ran the command.
- **Four UI languages** (Brazilian Portuguese, English, Spanish and Russian) and a separate **AI language** setting: Auto, Portuguese, English, Spanish or Russian. Voice output (TTS) remains Brazilian Portuguese only.
- **Local PT-BR voice with Orbe Studio**: Windows SAPI by default, offline and free, with voice selection and an audio test in Settings; the reply comes back as MP3 and `voiceId` `orbe` turns speech on. Since 2.2.3 an empty `voiceId` also means `orbe`; set `enableVoice` to `false` to disable speech. Piper is optional and no voice or binary is bundled.
- **Backend-aware connection message**: when the AI backend is unreachable, the addon names the configured service — “O Orbe Studio não está ligado” for Orbe Studio, or the Player2 wording when `baseUrl` points to Player2.
- **Orbe Studio 1.0.4 extras**: local gateway token and Host/Origin hardening, re-runnable first-run wizard, Windows tray with optional auto-start, app CI and 226 automated tests, the corrected Orbe Tools catalog note, plus the local 3D viewer for Blockbench and Blender exports, light/dark theme, automatic backups, GPU/VRAM-aware library recommendations, a Windows installer and free-model presets for OpenRouter/Groq/Gemini, while the addon JAR remains independent.
- **Safe fallbacks**: if the Pleasure Horizons bridge changes, chat, menus and local movement keep working and only the affected animation/pose features are disabled.

## Requirements

| Component | Version |
| --- | --- |
| Minecraft | 1.21.1 |
| Fabric Loader | 0.16.0 or newer |
| Fabric API | 1.21.1 build |
| Java | 21 |
| Pleasure Horizons | 0.8.2 (tested; newer versions may work with reduced bridge features) |
| AI backend | **Orbe Studio** (recommended) or **Player2** (optional) |

### AI backend

**Orbe Studio (recommended)** is the independent desktop app for this addon, formerly called JennyAI Local. It runs local models through Ollama, does not require an account, and keeps conversations on your computer. Point `baseUrl` to `http://127.0.0.1:4316/v1`. Since 1.0.3, fresh installs generate a local gateway token that you copy from the app into `gameKey`; older installs without a token keep working. The desktop app is distributed separately from this addon as a Windows installer or portable ZIP; see the [Releases](https://github.com/DuckGuy594/JennyAI/releases) page. The app source is public in [`orbe-studio/`](orbe-studio/), with build instructions and the signing workflow. Version 0.6.0 migrates data from `%APPDATA%\JennyAI Local` to `%APPDATA%\Orbe Studio` on first launch. Version 0.7.0 adds a local Creator Studio for declarative `.orbe` packs with personas, prompts, presets, cover images, import and export; it does not execute pack content or change gameplay. Version 0.8.0 adds **Orbe Tools**, a free, curated, offline catalog of `.orbe` packs that installs into the Creator library; it has no account, checkout or community uploads yet. Version 0.9.0 applies a pack to a profile after a preview: the persona replaces only the character's identity prompt, the preset sets power/overrides, and chosen prompts become chat suggestions. Name, history, relationships, scenes, animations and game rules do not change, and a **Revert pack** button restores the previous state. Version 0.9.1 adds an 18+ notice on first use, backup/restore in JSON (API keys excluded; a safety copy is created before restoring), a redacted diagnostics report, a separate key per cloud provider and Windows DPAPI encryption for `secrets.json` in the desktop app. Version 0.10.0 adds local memory summaries for long conversations (older turns are folded into a compact extractive summary, with no extra model call and no invented facts), latency/memory metrics for the last 60 replies (no conversation text is stored), and an advisory preset recommendation based on RAM, CPU and recent latency. Version 0.11.0 adds local PT-BR voice output through Windows SAPI: the app picks an installed female pt-BR voice, returns MP3 to the addon, and lets you enable, choose and test the voice in Settings. Piper is optional and no Piper binary or voice is bundled. Version 0.12.0 adds Creator 2.0: the `.orbe` schema v2 includes declarative **content skills** (tone, style or lore guidance, never code) and a pack type, the library has search and type filters, and applying a pack can append selected skills inside a guarded prompt block capped at 8,000 characters with the persona. Old schema v1 packs still import. Orbe Tools gains the five-skill **Ateliê de Estilo** pack. Version 0.13.0 adds a curated **SFW model and preset library** with conservative hardware recommendations and copyable `ollama pull` commands (the app never downloads models), and repairs default taglines saved with `U+FFFD` by older versions. Version 0.14.0 adds read-only diagnostic and catalog exports and consistent spacing in Settings. Version 0.15.0 adds a local 3D model viewer for `.bbmodel` and `.glb`/`.gltf` (animations, stats, Minecraft/GeckoLib checklist, GLB export, PNG capture and recent files), a light/dark theme, automatic backups with rotation, local GPU/VRAM detection for library recommendations and a per-user Windows installer; the portable ZIP remains available. Versions 0.16–0.19 add the health panel, Backup 2.0, the chat console 2.0 and the 3D viewer 2.0. Version 1.0.0 stabilizes formats, adds automatic updates and the installer. Version 1.0.1 adds free-model presets for OpenRouter/Groq/Gemini, fixes the retired Gemini 2.0 default and documents the SignPath signing path. Version 1.0.2 fixes the build-time npm audit alerts, publishes the desktop app source in [`orbe-studio/`](orbe-studio/) and adds the SignPath build workflow. The 18+ notice is a positioning/terms acknowledgement, not identity verification.

**Player2 (optional)** is the original app and remains supported. Point `baseUrl` to `http://127.0.0.1:4315/v1`. Player2's terms, privacy policy and token costs apply when you use it.

> **Building from source:** the mod runs on Java 21, but the current Gradle build requires **JDK 25** because the Loom snapshot needs JVM 25. The CI workflow uses Temurin 25.

The optional `JennyAI-Animation-Overrides` resource pack adds the `first_meet` and `hug_player` clips used by version 2.x. It contains only original Jenny AI animation overrides and must be placed above the Pleasure Horizons pack.

## Installation

1. Install Fabric Loader for Minecraft 1.21.1 and put Fabric API in your `mods` folder.
2. Install Pleasure Horizons 0.8.2 (or the version you use) in the same profile.
3. Download `jennyai-<version>.jar` from the [Releases](https://github.com/DuckGuy594/JennyAI/releases) page and put it in `mods`.
4. Start the game once to generate `config/jennyai.json`.
5. Start your AI backend. For **Orbe Studio** (recommended), open the app, copy the local gateway token from the app into `gameKey`, and set `baseUrl` to `http://127.0.0.1:4316/v1` in `config/jennyai.json`. Installs created before 1.0.3 have no token, so `gameKey` can stay empty. For **Player2**, open its app and use `http://127.0.0.1:4315/v1` with the credentials it provides.
6. Optionally install the animation override pack above Pleasure Horizons.

The mod works in single-player and on a server. On a dedicated server, install it on the server and on the client when the client-side screens are desired. Use the **same Jenny AI version** on both sides: the settings panel and the language sync rely on matching network payloads.

## Controls

| Key | Action |
| --- | --- |
| `H` | Open the Jenny AI settings panel |
| `R` | Open the radial interaction menu near an NPC |

If another mod uses `R`, change it in **Options > Controls > Jenny AI**.

## AI language and UI language

The interface follows Minecraft's language automatically. The AI language is independent and can be set in the panel to:

- **Auto (game language)** — uses the language reported by the client;
- **Português (Brasil)**;
- **English**;
- **Español**;
- **Русский**.

The choice is stored in `config/jennyai.json` as `aiLanguage` and applies to the whole server/world. When the language changes, NPCs already registered in the AI backend are reset so the next conversation starts with the new language instruction. Chat, scripted lines and command feedback follow the selected AI language. In **Auto**, the client reports its game language and the NPC session uses the language of the player who starts or restarts it; on a shared server, set an explicit language if all players should see the same one.

**Voice:** TTS is available only in Brazilian Portuguese (PT-BR). Orbe Studio provides it locally through Windows SAPI (Piper optional), with MP3 audio and no cloud service; leave `voiceId` empty or set it to `orbe` (since 2.2.3 an empty value also means `orbe`) and enable the voice in **Settings > Local voice (TTS)**. Set `enableVoice` to `false` to disable speech. If no pt-BR voice is installed, the text chat still works. The text chat follows the selected AI language.

## Configuration

The first launch creates `config/jennyai.json`. The most important fields are:

| Field | Meaning |
| --- | --- |
| `baseUrl` | AI backend URL. Orbe Studio: `http://127.0.0.1:4316/v1`; Player2: `http://127.0.0.1:4315/v1` (config default) |
| `gameId`, `gameKey` | Credentials used by the AI backend. Orbe Studio 1.0.3 fresh installs show a local token to copy into `gameKey`; older installs accept an empty key, and `config.json`/`GATEWAY_TOKEN` can lock the value. Player2 creates its own credentials in its app |
| `girlId` | `MasterGirlID` used by the main Jenny entity |
| `displayName` | Name shown for the main Jenny |
| `voiceId` | Voice ID used for TTS. Use `orbe` for Orbe Studio's local PT-BR voice; since 2.2.3 an empty value also means `orbe`. Set `enableVoice` to `false` to disable speech. Only PT-BR audio |
| `aiLanguage` | `auto`, `pt_br`, `en_us`, `es_es` or `ru_ru` |
| `hearingRadius`, `menuRadius`, `autonomyRadius` | Interaction distances in blocks |
| `enableAutonomy`, `enableRoutine`, `enableVisits` | Local behavior toggles |
| `enablePleasureHorizonsScenes` | Allows consensual couple scenes |
| `commandPermissionLevel` | `0` for everyone, `2` for operators |
| `debug` | Verbose timing logs |

Do not commit `config/jennyai.json` or any file containing your `gameKey`.

## Commands

All commands are under `/jennyai` and respect `commandPermissionLevel`.

| Command | Purpose |
| --- | --- |
| `/jennyai status` | Show the Pleasure Horizons bridge, poses, native follow and animation state |
| `/jennyai presente` | Give the item in your main hand to the nearest compatible NPC |
| `/jennyai cena` | Send a consensual scene invitation to Jenny (Girlfriend/Wife) |
| `/jennyai casa` | Show the nearest NPC's home |
| `/jennyai casa definir` | Set the NPC's home at your position |
| `/jennyai casa limpar` | Clear the home so the next night chooses a new one |
| `/jennyai visita` | Force a visit from the nearest compatible NPC |
| `/jennyai primeira` | Reset the first-meeting gesture for testing |
| `/jennyai demo primeira` | Play the `first_meet` clip and schedule the menu |
| `/jennyai demo abraco` | Play the `hug_player` clip |
| `/jennyai relacionamento importar` | Import legacy relationship progress into this world |
| `/jennyai morph list` | List available Pleasure Horizons morph IDs |
| `/jennyai morph <id>` | Apply a morph to yourself |
| `/jennyai morph off` | Remove your morph |
| `/jennyai anim <name>` | Play an allowed animation (testing) |
| `/jennyai stop` | Clear a manual animation |

Short local chat commands also work without calling the AI backend: `segue`, `fica`, `vem`, `senta`, `deita`, `abraça`, `levanta`, `status`.

## Data and privacy

- Jenny AI does not include telemetry, analytics or a remote server of its own.
- To generate replies, the mod sends the player's chat message, the NPC's configured description/system prompt and a short game-state summary (distance, health, time, relationship level and similar context) to the AI backend configured in `baseUrl` (Orbe Studio on your PC, or Player2 if you choose it).
- Jenny AI does not send them to any other destination. If you use Player2, its terms and privacy policy apply to its processing. Orbe Studio processes requests on your own computer through the model runtime you configure (for example, Ollama).
- Relationship data is stored per world in `data/jennyai-relationships.json`; NPC state is stored in `data/jennyai-npc-state.json`.
- Configuration and emotion files stay in `config/`.
- Debug logs are written locally. Since 2.1.0 they do not include chat response bodies or raw malformed stream lines; review logs before sharing and redact player names or UUIDs if you consider them personal.
- The repository ignores `run/`, `logs/`, `config/`, `work/`, `build/`, archives and local secrets. Never publish your `gameKey`.

## Support and project scope

- Jenny AI is an unofficial addon, not affiliated with or endorsed by Pleasure Horizons, Player2, Mojang, Fabric or the NPC creators.
- Support is **best effort**. Only the latest 2.x release is actively tested against the versions in [Requirements](#requirements); older versions may work but are not supported.
- Bug reports should use the issue templates and include the requested versions. Remove keys, personal paths and unredacted logs before posting.
- Feature requests are welcome, but may be declined when they would change gameplay, relationship rules, scene consent or backend token/credit usage.
- This repository is **SFW**. Do not post explicit screenshots, logs or assets in issues or pull requests. Adult content belongs to your local Pleasure Horizons installation and its own community channels.

## Security

- Never paste `config/jennyai.json`, a `gameKey` or a full log with credentials into an issue, pull request or Discord message.
- Report vulnerabilities, leaked credentials or privacy problems privately through [GitHub Security Advisories](https://github.com/DuckGuy594/JennyAI/security/advisories/new). See [SECURITY.md](SECURITY.md).
- If a key was exposed, revoke or rotate it in the AI backend app immediately (Player2, if that is what you use).
- Jenny AI reads the key from `config/jennyai.json` at runtime; the key is not bundled in the JAR or committed to the repository.

## Name, forks and branding

The MIT license covers the source code, not the project name or the original icon. Forks are welcome, but they must not imply that they are the official Jenny AI or endorsed by DuckGuy594. Use a different name and icon, or clearly mark the fork as unofficial. See [TRADEMARKS.md](TRADEMARKS.md) for details.

## Building from source

```text
gradlew test
gradlew build
```

The JAR is written to `build/libs/jennyai-<version>.jar`. The project targets Java 21 and uses Mojang mappings; the Gradle build requires JDK 25 (see [Requirements](#requirements)).

## Contributing

Pull requests are welcome. Please:

1. Keep gameplay, relationship rules, morph behavior and backend token/credit usage unchanged unless the change is the subject of the PR.
2. Run `gradlew test` and `gradlew build` before opening a PR.
3. Add translation keys to **all four** language files when adding user-facing text.
4. Do not commit assets from Pleasure Horizons or other third-party mods. Test with your own local installation.
5. Use the issue templates and include the requested versions. Remove keys, personal data and unredacted logs before posting.
6. Keep issues and pull requests SFW: no explicit screenshots, assets or logs.

Use the issue tracker for bug reports. Security issues and leaked keys must be reported privately through [SECURITY.md](SECURITY.md).

## License and third-party notices

The Jenny AI source code is released under the **MIT License**. See [LICENSE](LICENSE). The license does not grant rights to the project name or the original icon; see [TRADEMARKS.md](TRADEMARKS.md).

Jenny AI is an independent addon. Pleasure Horizons, Player2 and Minecraft are not affiliated with this project and keep their own licenses and terms. The JAR embeds the `jlayer` library (LGPL); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for details.

---

## Português (Brasil)

**Jenny AI** é um addon não oficial de IA para **Pleasure Horizons** no **Minecraft 1.21.1 / Fabric**. Ele conecta as NPCs compatíveis ao **Orbe Studio** (recomendado, antigo JennyAI Local) ou ao **Player2** (opcional) para conversa livre, mantendo relacionamento, autonomia, rotina, visitas, menu radial, animações e consentimento sob validação do servidor.

O repositório contém **apenas o código do addon**. Modelos, texturas, sons, animações e código-fonte do Pleasure Horizons não são distribuídos aqui; instale o mod original separadamente. O Orbe Studio é um app separado, distribuído à parte. A versão 0.6.0 migra automaticamente os perfis, o histórico e as chaves de API da pasta antiga do JennyAI Local; a 0.7.0 adiciona o **Creator Studio** e pacotes `.orbe` declarativos (personas, prompts, presets e capa), sem executar conteúdo nem alterar o jogo; a 0.8.0 adiciona o **Orbe Tools**, catálogo gratuito, curado e offline de pacotes `.orbe`, sem conta, checkout ou envio pela comunidade; a 0.9.0 aplica esses pacotes a um perfil com prévia e botão de reverter, sem alterar nome, histórico, relações, cenas, animações ou regras do jogo; a 0.9.1 adiciona aviso 18+ no primeiro uso, backup/restauração em JSON (sem chaves de API e com cópia de segurança antes de restaurar), diagnóstico redigido, chave separada por provedor de nuvem e criptografia DPAPI do `secrets.json` no app desktop; a 0.10.0 adiciona resumo local de memória para conversas longas (sem chamada extra ao modelo e sem inventar fatos), métricas de latência e memória das últimas 60 respostas (sem guardar o texto) e recomendação de preset baseada em RAM, CPU e latência recente; a 0.11.0 adiciona voz local em PT-BR pelo SAPI do Windows, com MP3, seleção de voz e teste de áudio nas Configurações (o Piper é opcional e não acompanha binário nem voz); a 0.12.0 adiciona o **Creator 2.0**, com content skills declarativas, tipo de pacote, busca e filtro por tipo na biblioteca e o pacote de estilo **Ateliê de Estilo** no Orbe Tools, sem executar conteúdo nem alterar o jogo; a 0.13.0 adiciona a **Biblioteca SFW** de modelos e presets, com recomendação conservadora por hardware e comandos `ollama pull` copiáveis (o app não baixa modelos), e corrige taglines padrão gravadas com `U+FFFD` por versões antigas. A 0.14.0 adiciona exportações somente leitura do diagnóstico e do catálogo e espaçamento consistente nas Configurações; a 0.15.0 adiciona o visualizador local de modelos 3D (`.bbmodel`, `.glb` e `.gltf`), tema claro/escuro, backup automático com rotação, detecção de GPU/VRAM para a Biblioteca e instalador Windows, mantendo o ZIP portátil. As versões 0.16–0.19 adicionam painel de saúde, Backup 2.0, console de chat 2.0 e visualizador 2.0. A 1.0.0 estabiliza os formatos, adiciona atualização automática e o instalador. A 1.0.1 adiciona presets de modelos gratuitos (OpenRouter, Groq e Gemini), corrige o Gemini 2.0 aposentado e documenta o caminho de assinatura SignPath. O aviso 18+ é um aceite de posicionamento e termos, não uma verificação de identidade.

- **Termos do Player2 (somente se você usar o Player2):** os termos do Player2 proíbem conteúdo obsceno ou pornográfico. Mantenha o texto enviado ao Player2 dentro dessas regras.

- **Interface em 4 idiomas:** português do Brasil, inglês, espanhol e russo. O idioma da interface segue o Minecraft.
- **Idioma da IA separado:** Automático, Português, English, Español ou Русский, configurável no painel (`H`).
- **Voz (TTS):** disponível apenas em português do Brasil. O Orbe Studio fornece a voz localmente pelo SAPI do Windows (Piper opcional), com MP3 e sem serviço de nuvem; use `voiceId` `orbe` ou deixe vazio (a partir do 2.2.3 o vazio também vira `orbe`) e ative a voz em **Configurações > Voz local (TTS)**. Para desligar, use `enableVoice: false`. Sem voz pt-BR instalada, o texto continua funcionando. O texto segue o idioma escolhido para a IA.
- **Requisitos:** Minecraft 1.21.1, Fabric Loader 0.16+, Fabric API, Java 21, Pleasure Horizons 0.8.2 e um backend de IA: **Orbe Studio** (recomendado) ou **Player2** (opcional).
- **Instalação:** coloque o JAR em `mods`, abra o jogo uma vez e configure `baseUrl` em `config/jennyai.json`: `http://127.0.0.1:4316/v1` no Orbe Studio (recomendado) ou `http://127.0.0.1:4315/v1` no Player2. No Orbe Studio, `gameKey` pode ficar vazio e `voiceId` `orbe` (ou vazio, a partir do 2.2.3) liga a voz local; use `enableVoice: false` para desligar.
- **Teclas:** `H` abre o painel; `R` abre o menu radial perto de uma NPC.
- **Privacidade:** o mod não tem telemetria. O texto do chat vai apenas para o backend de IA configurado em `baseUrl` (Orbe Studio no seu PC, ou Player2 se você escolher). Nunca publique seu `gameKey`.
- **Suporte e segurança:** suporte best-effort apenas para a versão 2.x mais recente. Vulnerabilidades e chaves vazadas devem ser reportadas em privado; veja `SECURITY.md`.
- **Repositório SFW:** sem assets ou capturas explícitas. O conteúdo adulto fica na instalação local do Pleasure Horizons e nos canais próprios dele.
- **Licença:** código sob MIT. O JAR inclui a biblioteca `jlayer` (LGPL); veja `THIRD_PARTY_NOTICES.md`. O nome e o ícone do projeto não são licenciados para forks se passarem por oficiais; veja `TRADEMARKS.md`.

Este é um projeto para adultos. Respeite os termos do Pleasure Horizons, do backend de IA escolhido e as regras dos servidores onde o mod for usado.
