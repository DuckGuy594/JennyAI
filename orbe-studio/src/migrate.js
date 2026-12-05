import fs from "node:fs";
import path from "node:path";

function hasEntries(directory) {
  try {
    return fs.readdirSync(directory).length > 0;
  } catch {
    return false;
  }
}

function copyWindowState(oldUserData, newUserData) {
  const oldWindow = path.join(oldUserData, "window-state.json");
  const newWindow = path.join(newUserData, "window-state.json");
  if (!fs.existsSync(oldWindow) || fs.existsSync(newWindow)) return;
  try {
    fs.mkdirSync(newUserData, { recursive: true });
    fs.copyFileSync(oldWindow, newWindow);
  } catch {
    // O estado da janela é conveniência; não deve impedir a migração dos dados.
  }
}

/**
 * Move os dados da pasta antiga do JennyAI Local para a pasta do Orbe Studio.
 *
 * A cópia só acontece quando a pasta nova ainda não tem dados. Se algo falhar,
 * o app continua usando a pasta antiga em vez de começar vazio.
 */
export function migrateLegacyData({ oldUserData, newUserData, logger = console } = {}) {
  if (!oldUserData || !newUserData) {
    throw new Error("oldUserData e newUserData são obrigatórios");
  }

  const oldData = path.join(oldUserData, "data");
  const newData = path.join(newUserData, "data");

  if (path.resolve(oldUserData) === path.resolve(newUserData)) {
    return { dataDir: newData, migrated: false };
  }

  if (hasEntries(newData) || !hasEntries(oldData)) {
    copyWindowState(oldUserData, newUserData);
    return { dataDir: newData, migrated: false };
  }

  try {
    fs.mkdirSync(newUserData, { recursive: true });
    fs.cpSync(oldData, newData, { recursive: true });
    copyWindowState(oldUserData, newUserData);
    logger.info?.(`[orbe] dados migrados de ${oldUserData} para ${newUserData}`);
    return { dataDir: newData, migrated: true };
  } catch (error) {
    logger.error?.("[orbe] falha ao migrar dados antigos:", error.message);
    return { dataDir: oldData, migrated: false, fallback: true, error };
  }
}
