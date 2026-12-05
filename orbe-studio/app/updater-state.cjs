"use strict";

/**
 * Decide se o auto-update pode funcionar neste pacote. O electron-updater só
 * instala builds NSIS empacotados; a pasta portátil e o modo de desenvolvimento
 * continuam usando o download manual pelo GitHub.
 */
function updaterAvailability({ isPackaged, platform, portable = false, hasUpdateConfig = false } = {}) {
  if (!isPackaged) return { supported: false, reason: "dev" };
  if (platform !== "win32") return { supported: false, reason: "platform" };
  if (portable) return { supported: false, reason: "portable" };
  if (!hasUpdateConfig) return { supported: false, reason: "portable" };
  return { supported: true, reason: "" };
}

/** Normaliza releaseNotes (string ou lista) para um texto curto e seguro. */
function releaseNotesText(info, limit = 6000) {
  const notes = info?.releaseNotes;
  let text = "";
  if (typeof notes === "string") {
    text = notes;
  } else if (Array.isArray(notes)) {
    text = notes.map((entry) => {
      if (typeof entry === "string") return entry;
      if (!entry || typeof entry !== "object") return "";
      const version = entry.version ? `v${entry.version}\n` : "";
      return `${version}${entry.note ?? ""}`;
    }).filter(Boolean).join("\n\n");
  }
  return String(text).replace(/\r\n/g, "\n").trim().slice(0, limit);
}

function updateErrorText(error) {
  if (!error) return "";
  const message = typeof error === "string" ? error : error.message;
  return String(message || "erro desconhecido").replace(/\s+/g, " ").trim().slice(0, 500);
}

module.exports = { updaterAvailability, releaseNotesText, updateErrorText };
