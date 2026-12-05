const LOOPBACK_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "0:0:0:0:0:0:0:1",
  "::ffff:127.0.0.1"
]);

function normalizeHostname(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
}

/**
 * `0.0.0.0` e `::` expõem o gateway para a rede. Nesse caso o usuário escolheu
 * aceitar conexões de qualquer host e a checagem estrita de Host/Origin é
 * desligada; o token continua sendo a proteção principal.
 */
export function isWildcardHost(host) {
  const value = normalizeHostname(host);
  return value === "0.0.0.0" || value === "::";
}

export function parseHostHeader(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (text.startsWith("[")) {
    const end = text.indexOf("]");
    return end > 0 ? normalizeHostname(text.slice(1, end)) : "";
  }
  const first = text.indexOf(":");
  const last = text.lastIndexOf(":");
  const host = first >= 0 && first === last ? text.slice(0, first) : text;
  return normalizeHostname(host);
}

export function isLoopbackHostname(host) {
  const value = normalizeHostname(host);
  if (LOOPBACK_HOSTS.has(value)) return true;
  return /^127(?:\.\d{1,3}){3}$/.test(value);
}

export function allowedHostnames(config = {}) {
  const values = new Set(["localhost", "127.0.0.1", "::1"]);
  const configured = normalizeHostname(config.host);
  if (configured && !isWildcardHost(configured)) values.add(configured);
  return values;
}

export function hostAllowed(hostHeader, config = {}) {
  if (isWildcardHost(config.host)) return true;
  const host = parseHostHeader(hostHeader);
  if (!host) return false;
  return isLoopbackHostname(host) || allowedHostnames(config).has(host);
}

/**
 * Aceita Origin ausente (addon, curl, navegação) e origens do próprio gateway.
 * Um site aberto no navegador tem outra origem e é recusado antes de chegar às
 * rotas. `Origin: null` também é recusado.
 */
export function originAllowed(origin, config = {}) {
  if (origin === undefined || origin === null || origin === "") return true;
  if (isWildcardHost(config.host)) return true;

  const text = String(origin).trim();
  if (!text || text === "null") return false;

  let url;
  try {
    url = new URL(text);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;

  const host = normalizeHostname(url.hostname);
  if (!isLoopbackHostname(host) && !allowedHostnames(config).has(host)) return false;

  const configuredPort = Number(config.port);
  if (Number.isInteger(configuredPort) && configuredPort > 0) {
    const originPort = url.port
      ? Number(url.port)
      : (url.protocol === "https:" ? 443 : 80);
    if (originPort !== configuredPort) return false;
  }
  return true;
}

export function checkRequestSource(req, config = {}) {
  if (isWildcardHost(config.host)) return { ok: true };
  if (!hostAllowed(req?.headers?.host, config)) return { ok: false, reason: "host" };
  if (!originAllowed(req?.headers?.origin, config)) return { ok: false, reason: "origin" };
  return { ok: true };
}
