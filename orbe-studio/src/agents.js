import crypto from "node:crypto";

const MAX_HISTORY_MESSAGES = 24;

/**
 * Armazenamento em memória dos agentes (NPCs) criados pelo mod via /spawn.
 * O JennyAI recria os NPCs ao entrar no mundo e ao trocar de idioma, então
 * memória é suficiente para o PoC. A persistência em JSON/SQLite fica para a próxima fase.
 */
export class AgentStore {
  #agents = new Map();

  spawn(input = {}) {
    const id = crypto.randomUUID();
    const name = String(input.name ?? "NPC").trim() || "NPC";
    const agent = {
      id,
      name,
      shortName: String(input.short_name ?? name).trim() || name,
      description: String(input.character_description ?? ""),
      systemPrompt: String(input.system_prompt ?? ""),
      voiceId: input.voice_id == null ? "" : String(input.voice_id),
      commands: Array.isArray(input.commands) ? input.commands : [],
      profileId: null,
      model: "",
      preset: "balanced",
      overrides: {},
      history: [],
      createdAt: Date.now()
    };
    this.#agents.set(id, agent);
    return agent;
  }

  get(id) {
    return this.#agents.get(id) ?? null;
  }

  kill(id) {
    return this.#agents.delete(id);
  }

  list() {
    return [...this.#agents.values()];
  }

  clear() {
    this.#agents.clear();
  }

  /** Guarda uma mensagem no histórico e descarta as mais antigas. */
  remember(id, role, content) {
    const agent = this.#agents.get(id);
    if (!agent || typeof content !== "string" || !content.trim()) return;
    agent.history.push({ role, content: content.trim() });
    if (agent.history.length > MAX_HISTORY_MESSAGES) {
      agent.history.splice(0, agent.history.length - MAX_HISTORY_MESSAGES);
    }
  }
}
