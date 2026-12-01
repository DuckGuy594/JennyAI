package dev.jennyai;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Funções que a IA pode chamar (definidas no spawn do NPC no Player2) e leitura dos comandos que ela devolve.
 * Não depende do Minecraft.
 *
 * Formato do Player2 (conforme o Swagger):
 *  - no spawn:     commands: [{name, description, parameters: {type:"object", properties:{...}, required:[...]}}]
 *  - na resposta:  command:  [{name, arguments}]   (arguments vem como texto JSON)
 */
public final class NpcCommands {
    public static final String PLAY = "play_animation";
    public static final String STOP = "stop_animation";
    public static final String PROPOSE_SCENE = "propose_couple_scene";
    public static final String ACCEPT_SCENE = "accept_couple_scene_request";
    public static final String DECLINE_SCENE = "decline_couple_scene_request";

    public record Cmd(String name, String animation, String spokenText) {}

    private NpcCommands() {}

    /** Definição das funções. Sem animações permitidas, devolve lista vazia (a IA não recebe função nenhuma). */
    public static JsonArray spec(List<String> allowed, Map<String, String> descriptions, boolean scenesEnabled) {
        JsonArray out = new JsonArray();
        if (allowed != null && !allowed.isEmpty()) {
            JsonArray names = new JsonArray();
            StringBuilder help = new StringBuilder("Animation to play");
            String sep = ": ";
            for (String a : allowed) {
                String n = a.toLowerCase(Locale.ROOT);
                names.add(n);
                String d = descriptions == null ? null : descriptions.get(n);
                help.append(sep).append(n);
                if (d != null && !d.isBlank()) help.append(" = ").append(d);
                sep = "; ";
            }

        JsonObject anim = new JsonObject();
        anim.addProperty("type", "string");
        anim.addProperty("description", help.toString());
        anim.add("enum", names);
        JsonObject props = new JsonObject();
        props.add("animation", anim);
        JsonObject spokenText = new JsonObject();
        spokenText.addProperty("type", "string");
        spokenText.addProperty("description", "The character's complete spoken line in the requested language. Always fill it in; the animation can never replace the speech.");
        props.add("spoken_text", spokenText);
        JsonArray required = new JsonArray();
        required.add("animation");
        required.add("spoken_text");
        JsonObject params = new JsonObject();
        params.addProperty("type", "object");
        params.add("properties", props);
        params.add("required", required);

        JsonObject play = new JsonObject();
        play.addProperty("name", PLAY);
        play.addProperty("description",
                "Reply to the player in the requested language and choose one short animation to accompany the character's speech. "
                + "Put the complete spoken reply in spoken_text; always fill that field. "
                + "Use at most one animation per reply.");
        play.add("parameters", params);
        out.add(play);

        JsonObject stopParams = new JsonObject();
        JsonObject stopProps = new JsonObject();
        stopProps.add("spoken_text", spokenText.deepCopy());
        JsonArray stopRequired = new JsonArray();
        stopRequired.add("spoken_text");
        stopParams.addProperty("type", "object");
        stopParams.add("properties", stopProps);
        stopParams.add("required", stopRequired);
        JsonObject stop = new JsonObject();
        stop.addProperty("name", STOP);
        stop.addProperty("description", "Stops the character's current animation and returns to normal. Always include the line she should say in spoken_text.");
        stop.add("parameters", stopParams);
        out.add(stop);
        }

        if (scenesEnabled) {
            JsonObject spoken = new JsonObject();
            spoken.addProperty("type", "string");
            spoken.addProperty("description", "The complete line the character says to the player in the requested language.");
            JsonObject props = new JsonObject();
            props.add("spoken_text", spoken);
            JsonArray required = new JsonArray();
            required.add("spoken_text");
            JsonObject params = new JsonObject();
            params.addProperty("type", "object");
            params.add("properties", props);
            params.add("required", required);

            out.add(sceneTool(PROPOSE_SCENE,
                    "Invites the player to a Pleasure Horizons couple scene. Only use it when the relationship "
                            + "is girlfriend or wife and the conversation clearly indicates that the character wants to invite. "
                            + "The call only proposes; the scene starts only if the player answers yes. Always include spoken_text.", params));
            out.add(sceneTool(ACCEPT_SCENE,
                    "Explicitly accepts a couple scene invitation made by the player in this conversation. Only use it when "
                            + "a player request is pending and the character truly consents. Always include spoken_text.", params));
            out.add(sceneTool(DECLINE_SCENE,
                    "Explicitly declines a pending couple scene invitation from the player. Always include spoken_text.", params));
        }
        return out;
    }

    private static JsonObject sceneTool(String name, String description, JsonObject params) {
        JsonObject tool = new JsonObject();
        tool.addProperty("name", name);
        tool.addProperty("description", description);
        tool.add("parameters", params.deepCopy());
        return tool;
    }

    /** Lê o campo "command" de uma resposta. Itens inválidos são ignorados (nunca lança exceção). */
    public static List<Cmd> parse(JsonArray arr) {
        List<Cmd> out = new ArrayList<>();
        if (arr == null) return out;
        for (JsonElement el : arr) {
            try {
                if (!el.isJsonObject()) continue;
                JsonObject o = el.getAsJsonObject();
                if (!o.has("name") || o.get("name").isJsonNull()) continue;
                String name = o.get("name").getAsString().trim();
                String anim = null;
                String spoken = null;
                JsonElement args = o.get("arguments");
                if (args != null && !args.isJsonNull()) {
                    JsonObject ao = null;
                    if (args.isJsonObject()) {
                        ao = args.getAsJsonObject();
                    } else if (args.isJsonPrimitive() && !args.getAsString().isBlank()) {
                        JsonElement parsed = JsonParser.parseString(args.getAsString());
                        if (parsed.isJsonObject()) ao = parsed.getAsJsonObject();
                    }
                    if (ao != null && ao.has("animation") && !ao.get("animation").isJsonNull()) {
                        anim = ao.get("animation").getAsString().trim().toLowerCase(Locale.ROOT);
                    }
                    if (ao != null && ao.has("spoken_text") && !ao.get("spoken_text").isJsonNull())
                        spoken = ao.get("spoken_text").getAsString().trim();
                }
                out.add(new Cmd(name, anim, spoken));
            } catch (Exception ignored) {
                // argumentos malformados: ignora só esse item
            }
        }
        return out;
    }
}
