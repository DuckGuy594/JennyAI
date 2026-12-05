/**
 * Memória de conversa do Orbe Studio.
 *
 * O perfil guarda as mensagens recentes completas. Quando o histórico passa do
 * limite, as falas mais antigas são dobradas em um resumo extrativo local: um
 * bloco compacto com as próprias falas, sem chamada extra ao modelo e sem
 * inventar fatos. Isso mantém continuidade sem custo e sem alucinação.
 */

export const MEMORY_VERSION = 1;
export const MEMORY_MAX_CHARS = 1000;
export const MEMORY_LINE_MAX = 140;
export const MEMORY_TURNS_MAX = 500;

export function emptyMemory() {
  return { summary: "", turns: 0, updatedAt: null };
}

export function normalizeMemory(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return emptyMemory();
  const summary = String(value.summary ?? "").trim().slice(-MEMORY_MAX_CHARS);
  const turns = Math.max(
    0,
    Math.min(MEMORY_TURNS_MAX, Math.trunc(Number(value.turns) || 0))
  );
  const updatedAt = Number.isFinite(Number(value.updatedAt)) ? Number(value.updatedAt) : null;
  return { summary, turns, updatedAt };
}

function cleanLine(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim().slice(0, MEMORY_LINE_MAX);
}

/** Transforma uma fala em uma linha curta do resumo. */
export function memoryLine(entry, profileName = "Personagem") {
  if (!entry || (entry.role !== "user" && entry.role !== "assistant")) return "";
  const text = cleanLine(entry.content);
  if (!text) return "";
  if (entry.role === "assistant") {
    const name = cleanLine(profileName) || "Personagem";
    return `- ${name}: ${text}`;
  }
  // As mensagens do jogador já chegam como "Nome: fala"; mantém o prefixo.
  return `- ${text}`;
}

function appendSummary(previous, lines, maxChars = MEMORY_MAX_CHARS) {
  const merged = [previous, ...lines].filter(Boolean).join("\n").trim();
  if (merged.length <= maxChars) return merged;
  let trimmed = merged.slice(-maxChars);
  const firstBreak = trimmed.indexOf("\n");
  if (firstBreak > 0) trimmed = trimmed.slice(firstBreak + 1);
  return trimmed.trim();
}

/**
 * Dobra as falas mais antigas no resumo e devolve o histórico enxuto.
 * Mensagens de teste não entram no resumo do jogo, mas também são removidas
 * quando ficam velhas para o histórico não crescer sem limite.
 */
export function foldHistory(history, memory, { profileName = "Personagem", keep = 16 } = {}) {
  const entries = Array.isArray(history) ? history : [];
  const safeKeep = Math.max(1, Math.trunc(Number(keep) || 16));
  const foldCount = Math.max(0, entries.length - safeKeep);
  const current = normalizeMemory(memory);
  if (foldCount === 0) {
    return { memory: current, history: entries.slice(), folded: 0 };
  }

  const folded = entries.slice(0, foldCount);
  const kept = entries.slice(foldCount);
  const lines = folded
    .filter((entry) => entry?.source !== "test")
    .map((entry) => memoryLine(entry, profileName))
    .filter(Boolean);

  if (lines.length === 0) {
    return { memory: current, history: kept, folded: foldCount };
  }

  const turns = Math.min(MEMORY_TURNS_MAX, current.turns + lines.length);
  return {
    memory: {
      summary: appendSummary(current.summary, lines),
      turns,
      updatedAt: Date.now()
    },
    history: kept,
    folded: foldCount
  };
}
