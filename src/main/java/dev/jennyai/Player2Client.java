package dev.jennyai;

import com.google.gson.*;
import org.slf4j.Logger;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.function.Consumer;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/** Cliente da API local do Player2 (rotas /npc/games/{game_id}/npcs/...). Não depende do Minecraft. */
public final class Player2Client {

    public record NpcResponse(String npcId, String message, JsonArray commands, byte[] audio) {}
    public record ChatResult(int status, String errorMessage) {}
    private static final int MAX_AUDIO_BYTES = JennyVoicePayload.MAX_AUDIO_BYTES;

    private static final Pattern UUID_RE =
            Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final String base;
    private final String gameId;
    private final String gameKey;
    private final boolean debug;
    private final Logger log;

    private volatile boolean running = true;
    private Thread streamThread;

    public Player2Client(String baseUrl, String gameId, String gameKey, boolean debug, Logger log) {
        String normalizedBase = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.base = normalizedBase.endsWith("/v1") ? normalizedBase : normalizedBase + "/v1";
        this.gameId = gameId;
        this.gameKey = gameKey == null ? "" : gameKey;
        this.debug = debug;
        this.log = log;
    }

    private String path(String suffix) {
        return base + "/npc/games/" + URLEncoder.encode(gameId, StandardCharsets.UTF_8) + "/npcs" + suffix;
    }

    private HttpRequest.Builder req(String url) {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(url));
        if (!gameKey.isEmpty()) b.header("player2-game-key", gameKey);
        return b;
    }

    private HttpRequest post(String url, JsonObject body) {
        return req(url).timeout(Duration.ofSeconds(15))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8)).build();
    }

    /** Cria o NPC no app do Player2 e devolve o npc_id. */
    public String spawn(String name, String shortName, String description, String systemPrompt, String voiceId)
            throws IOException, InterruptedException {
        return spawn(name, shortName, description, systemPrompt, voiceId, new JsonArray());
    }

    /** Igual ao spawn simples, mas registra também as funções ("commands") que a IA pode chamar. */
    public String spawn(String name, String shortName, String description, String systemPrompt, String voiceId,
                        JsonArray commands) throws IOException, InterruptedException {
        JsonObject body = new JsonObject();
        body.addProperty("name", name);
        body.addProperty("short_name", shortName);
        body.addProperty("character_description", description);
        body.addProperty("system_prompt", systemPrompt);
        body.add("commands", commands == null ? new JsonArray() : commands);
        if (voiceId != null && !voiceId.isBlank()) body.addProperty("voice_id", voiceId);

        HttpResponse<String> r = http.send(post(path("/spawn"), body), HttpResponse.BodyHandlers.ofString());
        if (debug) log.info("[jennyai] spawn -> HTTP {} ({} bytes).", r.statusCode(), r.body().length());
        if (r.statusCode() / 100 != 2) throw new IOException("spawn falhou: HTTP " + r.statusCode() + " " + r.body());
        return parseId(r.body());
    }

    /** Envia uma fala ao NPC e mantém o texto de erro retornado pelo Player2 para diagnóstico. */
    public ChatResult chat(String npcId, String senderName, String message, String gameState)
            throws IOException, InterruptedException {
        return chat(npcId, senderName, message, gameState, false);
    }

    public ChatResult chat(String npcId, String senderName, String message, String gameState, boolean requestVoice)
            throws IOException, InterruptedException {
        JsonObject body = new JsonObject();
        body.addProperty("sender_name", senderName);
        body.addProperty("sender_message", message);
        body.addProperty("game_state_info", gameState);
        if (requestVoice) body.addProperty("tts", "server");
        HttpResponse<String> r = http.send(post(path("/" + npcId + "/chat"), body),
                HttpResponse.BodyHandlers.ofString());
        if (debug || r.statusCode() != 200) log.info("[jennyai] chat -> HTTP {} ({} bytes).", r.statusCode(), r.body().length());
        return new ChatResult(r.statusCode(), r.statusCode() == 200 ? "" : parseErrorMessage(r.body()));
    }

    private static String parseErrorMessage(String body) {
        if (body == null || body.isBlank()) return "";
        String message = body.trim();
        try {
            JsonElement root = JsonParser.parseString(message);
            if (root.isJsonObject()) {
                JsonObject object = root.getAsJsonObject();
                for (String key : new String[]{"message", "detail", "error"}) {
                    JsonElement value = object.get(key);
                    if (value != null && value.isJsonPrimitive()) {
                        message = value.getAsString().trim();
                        break;
                    }
                }
            }
        } catch (Exception ignored) {
            // Preserva uma resposta em texto puro para os diagnósticos abaixo.
        }
        message = message.replaceAll("\\s+", " ");
        return message.length() > 180 ? message.substring(0, 180) + "…" : message;
    }

    /** Gera MP3 usando apenas TTS quando uma resposta de comando não trouxe áudio no stream. */
    public byte[] speak(String text, String voiceId) throws IOException, InterruptedException {
        if (text == null || text.isBlank() || voiceId == null || voiceId.isBlank()) return null;
        JsonObject body = new JsonObject();
        body.addProperty("text", text);
        body.addProperty("play_in_app", false);
        body.addProperty("speed", 1.0);
        body.addProperty("audio_format", "mp3");
        JsonArray voices = new JsonArray();
        voices.add(voiceId);
        body.add("voice_ids", voices);
        HttpRequest rq = req(base + "/tts/speak").timeout(Duration.ofSeconds(45))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8)).build();
        HttpResponse<String> response = http.send(rq, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() / 100 != 2) {
            log.warn("[jennyai] TTS do Player2 falhou com HTTP {}.", response.statusCode());
            return null;
        }
        try {
            return parseAudio(JsonParser.parseString(response.body()));
        } catch (Exception e) {
            log.warn("[jennyai] resposta do TTS do Player2 não era um JSON de áudio válido.");
            return null;
        }
    }

    public void kill(String npcId) {
        try {
            HttpRequest rq = req(path("/" + npcId + "/kill")).timeout(Duration.ofSeconds(3))
                    .POST(HttpRequest.BodyPublishers.noBody()).build();
            http.send(rq, HttpResponse.BodyHandlers.discarding());
        } catch (Exception ignored) {
        }
    }

    static String parseId(String body) throws IOException {
        String t = body == null ? "" : body.trim();
        try {
            JsonElement el = JsonParser.parseString(t);
            if (el.isJsonPrimitive()) return el.getAsString();
            if (el.isJsonObject()) {
                for (String k : new String[]{"npc_id", "id", "uuid"}) {
                    if (el.getAsJsonObject().has(k)) return el.getAsJsonObject().get(k).getAsString();
                }
            }
        } catch (JsonParseException ignored) {
        }
        var m = UUID_RE.matcher(t);
        if (m.find()) return m.group();
        throw new IOException("Não consegui achar o npc_id na resposta do spawn: " + t);
    }

    /** Abre (uma vez) a conexão de streaming com as respostas dos NPCs e reconecta se cair. */
    public synchronized void ensureStream(Consumer<NpcResponse> onResponse) {
        if (streamThread != null && streamThread.isAlive()) return;
        running = true;
        streamThread = new Thread(() -> streamLoop(onResponse), "jennyai-stream");
        streamThread.setDaemon(true);
        streamThread.start();
    }

    private void streamLoop(Consumer<NpcResponse> onResponse) {
        long backoff = 2000;
        while (running) {
            try {
                HttpRequest rq = req(path("/responses")).header("Accept", "application/x-json-stream").GET().build();
                HttpResponse<Stream<String>> r = http.send(rq, HttpResponse.BodyHandlers.ofLines());
                if (r.statusCode() == 200) {
                    backoff = 2000;
                    try (Stream<String> lines = r.body()) {
                        lines.forEach(line -> handleLine(line, onResponse));
                    }
                } else {
                    log.warn("[jennyai] stream HTTP {}", r.statusCode());
                }
            } catch (InterruptedException e) {
                return;
            } catch (Exception e) {
                if (running) log.warn("[jennyai] stream caiu ({}). O app do Player2 está aberto?", e.toString());
            }
            try {
                Thread.sleep(backoff);
            } catch (InterruptedException e) {
                return;
            }
            backoff = Math.min(30000, backoff * 2);
        }
    }

    private void handleLine(String line, Consumer<NpcResponse> onResponse) {
        if (line == null || line.isBlank()) return;
        try {
            JsonObject o = JsonParser.parseString(line.trim()).getAsJsonObject();
            String npc = o.has("npc_id") && !o.get("npc_id").isJsonNull() ? o.get("npc_id").getAsString() : null;
            String msg = o.has("message") && !o.get("message").isJsonNull() ? o.get("message").getAsString() : "";
            JsonArray cmds = o.has("command") && o.get("command").isJsonArray()
                    ? o.getAsJsonArray("command") : new JsonArray();
            byte[] audio = parseAudio(o.get("audio"));
            if (debug) log.info("[jennyai] stream: resposta recebida (npc={}, mensagem={}, comandos={}, áudio={}).",
                    npc, msg == null || msg.isBlank() ? "ausente" : "presente", cmds.size(),
                    audio == null ? "ausente" : "presente");
            if (npc != null) onResponse.accept(new NpcResponse(npc, msg, cmds, audio));
        } catch (Exception e) {
            log.warn("[jennyai] linha do stream ilegível ({} caracteres); conteúdo omitido.", line.length());
        }
    }

    private byte[] parseAudio(JsonElement element) {
        if (element == null || !element.isJsonObject()) return null;
        JsonElement dataElement = element.getAsJsonObject().get("data");
        if (dataElement == null || !dataElement.isJsonPrimitive()) return null;
        String data = dataElement.getAsString();
        int comma = data.indexOf(',');
        if (data.startsWith("data:")) {
            if (comma < 0) return null;
            String mimeType = data.substring(0, comma).toLowerCase();
            if (!mimeType.contains("audio/mpeg") && !mimeType.contains("audio/mp3")) return null;
            data = data.substring(comma + 1);
        }
        if (data.length() > ((MAX_AUDIO_BYTES + 2L) / 3L) * 4L) {
            log.warn("[jennyai] áudio do Player2 excedeu o limite de {} KiB; fala escrita preservada.",
                    MAX_AUDIO_BYTES / 1024);
            return null;
        }
        try {
            byte[] decoded = java.util.Base64.getDecoder().decode(data);
            if (decoded.length == 0 || decoded.length > MAX_AUDIO_BYTES) return null;
            return decoded;
        } catch (IllegalArgumentException e) {
            log.warn("[jennyai] áudio recebido do Player2 não era base64 válido; fala escrita preservada.");
            return null;
        }
    }

    public void shutdown() {
        running = false;
        if (streamThread != null) streamThread.interrupt();
    }
}
