/**
 * Utilitários de streaming compartilhados pelos provedores.
 *
 * Os adaptadores recebem JSON completo do modelo (`{"message":"...","command":[]}`).
 * Para o console de chat, extraímos apenas o texto de `message` enquanto o JSON
 * ainda está incompleto, sem mostrar chaves, escapes ou o campo `command`.
 */

/**
 * Lê o valor parcial de `"message"` de um JSON ainda em construção.
 * Retorna "" enquanto o campo ainda não começou ou o escape está incompleto.
 */
export function partialJsonMessage(raw) {
  const match = /"message"\s*:\s*"((?:\\.|[^"\\])*)/.exec(String(raw ?? ""));
  if (!match) return "";
  const value = match[1];

  // O último escape pode estar cortado entre dois chunks (`\`, `\u12`).
  // Tentamos encurtar o final até obter um JSON válido; o primeiro resultado
  // é o prefixo mais longo que já pode ser exibido.
  for (let cut = 0; cut <= 6 && cut <= value.length; cut += 1) {
    const candidate = cut === 0 ? value : value.slice(0, -cut);
    try {
      return JSON.parse(`"${candidate}"`);
    } catch {
      // tenta o próximo corte
    }
  }
  return "";
}

/**
 * Acumula o texto bruto do modelo e devolve apenas os deltas visíveis.
 * Se o modelo ignorar o modo JSON, o texto puro é repassado como está.
 */
export function createVisibleExtractor() {
  let raw = "";
  let emitted = "";
  let plain = false;

  return {
    push(chunk) {
      const text = String(chunk ?? "");
      if (!text) return "";
      raw += text;

      if (!plain) {
        const trimmed = raw.trimStart();
        if (trimmed.startsWith("{")) {
          const message = partialJsonMessage(raw);
          if (message.length > emitted.length && message.startsWith(emitted)) {
            const delta = message.slice(emitted.length);
            emitted = message;
            return delta;
          }
          return "";
        }
        if (!trimmed) return "";
        // Não começou como objeto JSON: trata como resposta em texto puro.
        plain = true;
      }

      const delta = raw.slice(emitted.length);
      emitted = raw;
      return delta;
    },
    get raw() {
      return raw;
    },
    get visible() {
      return emitted;
    }
  };
}

/** Lê um corpo NDJSON/SSE linha a linha, sem carregar tudo na memória. */
export async function readLines(response, onLine) {
  if (!response?.body) {
    throw new Error("O provedor não enviou um corpo de streaming.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const flush = async (line) => {
    // Linhas vazias são importantes para separar eventos SSE.
    await onLine(line.replace(/\r$/, ""));
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        await flush(line);
      }
    }
    buffer += decoder.decode();
    if (buffer) await flush(buffer);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // o corpo já pode ter sido encerrado pelo abort
    }
  }
}

/** Interpreta uma linha NDJSON; devolve null para linhas vazias ou inválidas. */
export function parseJsonLine(line) {
  const text = String(line ?? "").trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Lê eventos SSE (`data: {...}` separados por linha em branco). */
export async function readSse(response, onEvent) {
  let pending = [];

  const flush = () => {
    if (pending.length === 0) return;
    const payload = pending.join("\n");
    pending = [];
    if (!payload || payload === "[DONE]") return;
    try {
      onEvent(JSON.parse(payload));
    } catch {
      // evento incompleto ou comentário do provedor
    }
  };

  await readLines(response, (line) => {
    if (line.startsWith("data:")) {
      pending.push(line.slice(5).trimStart());
      return;
    }
    if (!line.trim()) flush();
  });
  flush();
}

/** Junta o timeout do provedor com o sinal de cancelamento do cliente. */
export function combineSignals(timeoutMs, signal) {
  const timeout = Number(timeoutMs) > 0 ? AbortSignal.timeout(Number(timeoutMs)) : null;
  if (!timeout) return signal ?? undefined;
  if (!signal) return timeout;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([timeout, signal]);
  }

  const controller = new AbortController();
  const abort = () => controller.abort();
  timeout.addEventListener("abort", abort, { once: true });
  signal.addEventListener("abort", abort, { once: true });
  if (timeout.aborted || signal.aborted) abort();
  return controller.signal;
}
