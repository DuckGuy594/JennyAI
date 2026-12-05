# JennySP ↔ Orbe Studio: a small local contract for NPC chat, tools and TTS

**Status:** draft for discussion. Not sent.

## Goal

Give JennySP a stable, local-only way to hand NPC dialogue to Orbe Studio and receive streamed text, tool calls and optional TTS, without coupling either project to the other's internals.

## Principles

- **Local by default:** bind to `127.0.0.1`; no telemetry, uploads or CDN.
- **Additive and versioned:** the existing `/v1/chat` JSON contract keeps working; new routes are opt-in and negotiated through capabilities.
- **JennySP owns the world:** it decides which NPCs exist, their game context, spawn/despawn and which tools are allowed. Orbe Studio owns prompt assembly, model execution, streaming and local voice.
- **SFW public surface:** no adult content in the contract, examples or public repository.
- **No arbitrary code:** tools are named capabilities with JSON arguments, validated by both sides.

## Proposed surface

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/v1/health` | Status, version, active backend and uptime. |
| `GET` | `/v1/capabilities` | Contract version, streaming formats, tool list, TTS voices and limits. |
| `POST` | `/v1/npc/register` | Register an NPC profile: id, name, persona, language, voice, allowed tools. Returns an Orbe profile id. |
| `POST` | `/v1/npc/unregister` | Remove the profile when the NPC despawns. |
| `POST` | `/v1/chat` | Existing JSON response: `{ "message": "...", "command": [] }`. |
| `POST` | `/v1/chat/stream` | SSE (default) or NDJSON: `start`, `delta`, `tool_call`, `tool_result`, `done`, `error`. |
| `POST` | `/v1/tts` | Local voice: `{ text, voiceId, format }` → audio bytes or a local file URL. |

JennySP still spawns the entity. Orbe Studio does not need world authority; it only needs the NPC profile and the current scene context.

## Streaming shape

```json
{"type":"start","requestId":"..."}
{"type":"delta","text":"A horta amanheceu..."}
{"type":"tool_call","name":"play_animation","arguments":{"animation":"wave_idle"}}
{"type":"tool_result","name":"play_animation","ok":true}
{"type":"done","message":"A horta amanheceu...","usage":{"outputTokens":42}}
```

SSE is the default because it is easy to consume from Java HTTP clients. NDJSON stays available for clients that already use it. A request id lets either side cancel cleanly.

## Tools

- JennySP declares the allowed tools per NPC (for example `play_animation`, `give_item`, `set_emotion`).
- Orbe Studio validates the model output against that list and emits `tool_call`; JennySP executes it and returns `tool_result`.
- The final `done` message contains the spoken line only. Tool arguments never contain executable code, file paths or secrets.
- Unknown tools are rejected with a normal `error` event; the conversation continues.

## TTS

- Local engines only by default: Windows SAPI or an optional Piper voice.
- Request limits: 600 characters, 700 KB and 30 seconds of audio per reply.
- `voiceId` is resolved by Orbe Studio; JennySP can list voices from `/v1/capabilities`.
- No audio is uploaded or retained after the response.

## Security and compatibility

- Localhost binding, optional bearer token, restricted CORS and request-size limits.
- API keys and user paths never appear in logs, errors or support bundles.
- `/v1/chat` remains the compatibility route; new routes are additive.
- Contract version in `X-Orbe-Contract: 1`; unknown fields are ignored.
- Deprecations are announced one minor version ahead.

## Suggested next steps

1. Confirm which side owns NPC state and whether JennySP can expose an HTTP callback for tool results.
2. Pick SSE or NDJSON for the first adapter.
3. Agree on the initial tool list and argument schema.
4. Build a reference adapter and a fake-NPC test harness.
5. Ship behind a config flag, then document the contract publicly.

Happy to provide a PT-BR version or a minimal reference client once the surface is agreed.
