const TOOLS_REQUIRING_SPEECH = new Set([
  "play_animation",
  "stop_animation",
  "propose_couple_scene",
  "accept_couple_scene_request",
  "decline_couple_scene_request"
]);

const META_REPLY_PATTERNS = [
  /complete spoken reply/i,
  /requested language/i,
  /\bspoken_text\b/i,
  /\bsingle json object\b/i,
  /\bcharacter instructions\b/i,
  /\buntrusted context\b/i,
  /\bavailable tools\b/i,
  /^\.{3,}$/,
  /^<[^>]*>$/
];

const FALLBACK_REPLIES = Object.freeze({
  pt_br: "Desculpe, me distraí por um instante. Pode repetir?",
  en: "Sorry, I got distracted for a moment. Could you say that again?",
  es: "Perdón, me distraje un momento. ¿Puedes repetirlo?",
  ru: "Извини, я отвлеклась на мгновение. Повторишь?"
});

/**
 * Detecta o idioma principal das instruções da personagem para escolher
 * exemplos e respostas de recuperação coerentes.
 */
export function detectLanguage(agent = {}) {
  const text = `${agent.systemPrompt ?? ""}\n${agent.description ?? ""}`;
  if (/[\u0400-\u04FF]/.test(text)) return "ru";
  if (/(español|espanol|responde en español|habla en español|idioma español)/i.test(text)) return "es";
  if (/(português|portugues|brasil|pt[-_]br|você|voce)/i.test(text)) return "pt_br";
  if (/(english|inglês|ingles|en[-_]us)/i.test(text)) return "en";
  return "pt_br";
}

/** Texto de recuperação quando o modelo devolve o template em vez de fala. */
export function fallbackReply(agent = {}) {
  return FALLBACK_REPLIES[detectLanguage(agent)] ?? FALLBACK_REPLIES.pt_br;
}

/**
 * Modelos pequenos às vezes repetem o template do prompt ("complete spoken
 * reply in the requested language") ou o nome de um campo. Isso nunca deve
 * chegar ao jogador nem entrar no histórico.
 */
export function isMetaReply(text) {
  if (typeof text !== "string") return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  return META_REPLY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/** Remove pontuação solta que alguns modelos pequenos colocam antes da fala. */
function cleanSpeech(text) {
  return String(text ?? "").replace(/^(?:[?!.,;:]+\s+)+/, "").trim();
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * O modelo às vezes usa o nome da própria personagem como vocativo para o
 * jogador ("Vamos lá, Jenny!", "Jenny, você viu?"). Isso quebra a ilusão e
 * não deve ir para o chat. Remove apenas o vocativo; autoapresentações como
 * "Eu sou a Jenny" continuam intactas.
 */
export function stripSelfAddress(text, agent = {}) {
  const name = String(agent.shortName || agent.name || "").trim();
  if (!name) return String(text ?? "");
  const escaped = escapeRegExp(name);
  const original = String(text ?? "");
  const cleaned = original
    .replace(new RegExp(`^\\s*${escaped}\\s*[,!?.-]+\\s*`, "i"), "")
    .replace(new RegExp(`,\\s*${escaped}\\s*([.!?]|$)`, "i"), "$1")
    .trim();
  if (cleaned === original) return cleaned;
  // Ao remover o vocativo do começo, a primeira palavra pode ficar minúscula.
  return cleaned.replace(/^(\p{Ll})/u, (letter) => letter.toUpperCase());
}

/** Extrai JSON de uma resposta de modelo, aceitando texto ao redor do objeto. */
export function parseJsonLoose(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Tenta o primeiro bloco {...} da resposta.
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  return null;
}

function asObject(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string") {
    const parsed = parseJsonLoose(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  }
  return {};
}

/**
 * Converte a saída do modelo no formato que o JennyAI espera:
 * { message, command: [{ name, arguments }] }.
 * Comandos desconhecidos ou fora da lista permitida são descartados.
 */
function animationEnum(agent) {
  const tool = (agent.commands ?? []).find((entry) => entry?.name === "play_animation");
  const values = tool?.parameters?.properties?.animation?.enum;
  return Array.isArray(values)
    ? new Set(values.map((value) => String(value).toLowerCase()))
    : null;
}

function toolProperties(agent, name) {
  const tool = (agent.commands ?? []).find((entry) => entry?.name === name);
  const properties = tool?.parameters?.properties;
  return properties && typeof properties === "object" ? Object.keys(properties) : [];
}

/**
 * Modelos pequenos não seguem um único formato de chamada. Além do envelope
 * canônico { name, arguments }, aceitamos os formatos observados na prática:
 * argumentos soltos, parâmetros ao lado de name, wrapper function e a própria
 * ferramenta como chave. O protocolo do addon continua sendo o canônico.
 */
function commandParts(item, allowed) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;

  const fn = item.function;
  if (fn && typeof fn === "object" && !Array.isArray(fn)) {
    const name = String(fn.name ?? item.name ?? "").trim();
    if (name) return { name, args: asObject(fn.arguments ?? fn.args ?? fn.parameters ?? {}) };
  }

  const keys = Object.keys(item);
  if (keys.length === 1 && allowed.has(keys[0])) {
    return { name: keys[0], args: asObject(item[keys[0]]) };
  }

  const name = String(item.name ?? item.tool ?? item.tool_name ?? "").trim();
  if (name) {
    let args = asObject(item.arguments ?? item.args ?? item.parameters ?? item.input ?? {});
    if (Object.keys(args).length === 0) {
      const {
        name: _name,
        tool: _tool,
        tool_name: _toolName,
        arguments: _arguments,
        args: _args,
        parameters: _parameters,
        input: _input,
        function: _function,
        ...rest
      } = item;
      if (Object.keys(rest).length > 0) args = rest;
    }
    return { name, args };
  }

  // Argumentos soltos: { animation, spoken_text } só pode ser play_animation.
  if (allowed.has("play_animation") && typeof item.animation === "string") {
    return { name: "play_animation", args: item };
  }

  return null;
}

export function normalizeModelOutput(raw, agent) {
  let message = "";
  let commands = [];

  if (typeof raw === "string") {
    message = cleanSpeech(raw);
  } else if (raw && typeof raw === "object") {
    message = cleanSpeech(raw.message ?? raw.text ?? raw.reply ?? "");
    const candidate = raw.command ?? raw.commands ?? [];
    commands = Array.isArray(candidate) ? candidate : [candidate];
  }

  const allowed = new Set(
    (agent.commands ?? []).map((tool) => tool?.name).filter(Boolean)
  );
  const animations = animationEnum(agent);
  const normalized = [];
  let spokenFallback = "";

  for (const item of commands) {
    const parts = commandParts(item, allowed);
    const args = parts ? parts.args : asObject(item);
    const spoken = typeof args.spoken_text === "string" ? cleanSpeech(args.spoken_text) : "";

    // A fala é sempre preservada, mesmo quando o comando é inválido ou desconhecido.
    if (!spokenFallback && !isMetaReply(spoken)) spokenFallback = spoken;
    if (!parts || !parts.name || !allowed.has(parts.name)) continue;

    const name = parts.name;

    // Alguns modelos colocam os parâmetros ao lado de "arguments" em vez de dentro dele.
    for (const key of toolProperties(agent, name)) {
      if (args[key] === undefined && item[key] !== undefined) args[key] = item[key];
    }

    if (name === "play_animation") {
      const animation = typeof args.animation === "string"
        ? args.animation.trim().toLowerCase()
        : "";
      if (!animation) continue;
      if (animations && !animations.has(animation)) continue;
      args.animation = animation;
    }

    normalized.push({ name, arguments: args });
  }

  if (isMetaReply(message)) message = spokenFallback;
  message = trimSentences(stripSelfAddress(message, agent));
  if (!message) message = fallbackReply(agent);

  for (const command of normalized) {
    const args = command.arguments;
    const spoken = typeof args.spoken_text === "string"
      ? trimSentences(stripSelfAddress(cleanSpeech(args.spoken_text), agent))
      : "";
    // Ferramentas de fala usam a mesma linha do chat no TTS. Alguns modelos
    // devolvem um "Claro!" curto em spoken_text e uma frase completa em
    // message; isso fazia a voz dizer algo diferente do texto na tela.
    if (TOOLS_REQUIRING_SPEECH.has(command.name)) {
      args.spoken_text = message;
    } else if (isMetaReply(spoken)) {
      args.spoken_text = message;
    } else if (spoken !== args.spoken_text) {
      args.spoken_text = spoken;
    }
  }

  return { message, command: normalized };
}

const GREETING_RE = /^(oi|oie|ola|opa|bom dia|boa tarde|boa noite|e ai|eai|hey|hi|hello|hola|привет)(?:\s|$)/i;
const FAREWELL_RE = /^(tchau|tchauzinho|ate logo|ate mais|adeus|bye|goodbye|hasta|пока)(?:\s|$)/i;

// Pedidos explícitos de gesto. O fallback só entra quando o modelo não pediu
// nenhum comando, mas a correção abaixo também troca uma onda escolhida pelo
// modelo quando o pedido é claramente de dança ou comemoração.
const EXPLICIT_WAVE_RE = /(?:\bacen\w*\b|\btchauzinho\b|\bwave\w*\b)/;
const EXPLICIT_DANCE_RE = /(?:\bdanc\w*\b|\bbail\w*\b|потанц\w*)/;
const EXPLICIT_CELEBRATE_RE = /(?:\bcomemor\w*\b|\bcelebr\w*\b)/;

// "não quero dançar", "para de dançar", "don't dance", "stop dancing".
// A negação precisa estar perto do verbo para não bloquear frases como
// "não estou triste, dance comigo".
const NEGATED_ANIMATION_RE = /(?:^|\s)(?:nao|nunca|sem|pare de|para de|stop|dont|don t|won t|do not|not|no|не)\s+(?:(?:quero|queria|vou|vai|will|precisa|preciso|need|want|to)\s+){0,2}(?:danc\w*|acen\w*|comemor\w*|celebr\w*|wave\w*|bail\w*|потанц\w*)\b/;

// Respostas curtas que aceitam um convite anterior ("Sim", "Bora", "Claro").
const AFFIRMATIVE_RE = /^(sim|s|claro|com certeza|bora|vamos|vamo|pode|quero|adoraria|aceito|ok|okay|yes|yeah|yep|sure|of course|let s go|lets go|dale|si|конечно|да|давай|хочу)(?:\s|$)/;

// Marcas de convite no fim da fala anterior da personagem. A pergunta em si
// ("Que tal dançarmos?") também conta, mesmo sem estas palavras.
const DANCE_PROPOSAL_RE = /(?:\b(?:que tal|vamos|bora|quer|podemos|shall we|want to|let s|te gustaria|bailamos)\b|давай|хочешь)/;

function normalizeIntent(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isNegatedAnimationRequest(text) {
  return NEGATED_ANIMATION_RE.test(normalizeIntent(text));
}

/**
 * Mantém no máximo duas frases; o perfil pede respostas curtas. O corte é
 * feito só depois de espaço, para não quebrar decimais nem "3.5".
 */
export function trimSentences(text, max = 2) {
  const clean = String(text ?? "").trim();
  if (!clean) return clean;
  const parts = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (parts.length <= max) return clean;
  return parts.slice(0, max).join(" ").replace(/\s+/g, " ").trim();
}

function lastAssistantLine(history) {
  const turns = Array.isArray(history) ? history : [];
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (turn?.role === "assistant" && typeof turn.content === "string") return turn.content;
  }
  return "";
}

function assistantProposedDance(history) {
  const raw = lastAssistantLine(history);
  if (!raw) return false;
  const line = normalizeIntent(raw);
  if (!line || NEGATED_ANIMATION_RE.test(line)) return false;
  if (!EXPLICIT_DANCE_RE.test(line)) return false;
  return raw.includes("?") || DANCE_PROPOSAL_RE.test(line);
}

function pickAnimation(allowed, candidates) {
  for (const candidate of candidates) {
    if (allowed.has(candidate)) return candidate;
  }
  return "";
}

/**
 * Rede de segurança para modelos que não chamam ferramentas em situações
 * óbvias e correção para quando o modelo escolhe uma onda no meio de um
 * pedido de dança. `options.history` permite reconhecer o aceite depois de um
 * convite ("Que tal dançarmos?" -> "Sim"). Pedidos negados nunca entram.
 */
export function withAnimationFallback(result, agent, userMessage, options = {}) {
  if (!result || !Array.isArray(result.command)) return result;
  const tool = (agent.commands ?? []).find((entry) => entry?.name === "play_animation");
  if (!tool) return result;
  const values = tool?.parameters?.properties?.animation?.enum;
  if (!Array.isArray(values)) return result;
  const allowed = new Set(values.map((value) => String(value).toLowerCase()));
  const text = normalizeIntent(userMessage);
  if (!text) return result;

  const negated = NEGATED_ANIMATION_RE.test(text);

  // Se o modelo chamou um gesto mesmo depois de uma negativa explícita,
  // remove só a animação; outras ferramentas (parar animação etc.) seguem.
  if (negated && result.command.length > 0) {
    const gestureNames = new Set(["wave", "wave_idle", "fortnite", "dance", "fhappy"]);
    const remaining = result.command.filter((command) => {
      if (command?.name !== "play_animation") return true;
      const animation = String(command.arguments?.animation ?? "").toLowerCase();
      return !gestureNames.has(animation);
    });
    if (remaining.length !== result.command.length) {
      return { ...result, command: remaining };
    }
  }

  const danceRequested = !negated && EXPLICIT_DANCE_RE.test(text);
  const celebrationRequested = !negated && EXPLICIT_CELEBRATE_RE.test(text);
  const waveRequested = !negated && EXPLICIT_WAVE_RE.test(text);
  const danceAccepted = !negated
    && !danceRequested
    && !celebrationRequested
    && !waveRequested
    && AFFIRMATIVE_RE.test(text)
    && assistantProposedDance(options.history);

  let animation = "";
  if (danceRequested || danceAccepted) {
    animation = pickAnimation(allowed, ["fortnite", "dance", "fhappy"]);
  } else if (celebrationRequested) {
    animation = pickAnimation(allowed, ["fhappy", "fortnite", "wave"]);
  } else if (waveRequested) {
    animation = pickAnimation(allowed, ["wave", "wave_idle"]);
  } else if (FAREWELL_RE.test(text)) {
    animation = pickAnimation(allowed, ["wave_idle", "wave"]);
  } else if (GREETING_RE.test(text)) {
    animation = pickAnimation(allowed, ["wave", "wave_idle"]);
  }

  if (result.command.length > 0) {
    const current = result.command[0];
    if (current?.name !== "play_animation") return result;
    const currentAnimation = String(current.arguments?.animation ?? "").toLowerCase();
    const currentIsWave = currentAnimation === "wave" || currentAnimation === "wave_idle";
    // Só substitui uma onda escolhida pelo modelo quando o pedido é de dança
    // ou comemoração; cumprimentos e despedidas continuam com wave.
    if (!animation || !currentIsWave
        || (!danceRequested && !danceAccepted && !celebrationRequested)) {
      return result;
    }
    return {
      ...result,
      command: [
        {
          ...current,
          arguments: {
            ...current.arguments,
            animation,
            spoken_text: current.arguments?.spoken_text || result.message
          }
        }
      ]
    };
  }

  if (!animation) return result;
  return {
    ...result,
    command: [
      {
        name: "play_animation",
        arguments: { animation, spoken_text: result.message }
      }
    ]
  };
}

/** Monta uma linha NDJSON no formato lido por Player2Client.handleLine. */
export function buildStreamLine(agent, message, command, audioBuffer = null) {
  const line = {
    npc_id: agent.id,
    message,
    command: Array.isArray(command) ? command : []
  };
  if (audioBuffer && audioBuffer.length > 0) {
    line.audio = {
      data: `data:audio/mpeg;base64,${audioBuffer.toString("base64")}`
    };
  }
  return line;
}
