import fs from "node:fs";
import path from "node:path";

import { PROVIDER_ENV_KEYS, SECRET_PROVIDERS, matchCloudPreset } from "../app/ui/providers.js";

const PROVIDERS = new Set(SECRET_PROVIDERS);
const FILE_FORMAT = "orbe-secrets";
const FILE_VERSION = 2;

/**
 * Chaves de provedores de nuvem ficam fora do profiles.json, em um arquivo
 * separado na pasta de dados. A interface só recebe "configurado: sim/não";
 * a chave em si nunca volta para o navegador nem para os logs.
 *
 * No aplicativo Electron, o main process injeta um adaptador do safeStorage
 * (DPAPI no Windows). Assim o secrets.json fica criptografado e vinculado ao
 * usuário do sistema. Quando o gateway roda sozinho em Node, não existe
 * safeStorage; nesse caso o arquivo fica em texto puro com permissão 0600 e o
 * estado de criptografia é informado abertamente no diagnóstico.
 *
 * Variáveis de ambiente são aceitas como alternativa para quem prefere não
 * gravar a chave em disco. Elas nunca são copiadas para o secrets.json.
 */
export class SecretsStore {
  constructor(dataDir, log = console, env = process.env, options = {}) {
    this.file = path.join(path.resolve(dataDir), "secrets.json");
    this.log = log;
    this.env = env;
    this.crypto = options.crypto ?? null;
    this.cryptoAvailable = Boolean(this.crypto?.isAvailable?.());
    this.openaiUrl = String(options.openaiUrl ?? "");
    this.unreadable = new Map();
    this.legacy = false;
    this.state = this.#load();

    // Migra o formato antigo (chaves soltas, texto puro) assim que houver
    // criptografia disponível. Sem DPAPI, o arquivo antigo continua legível.
    if (this.legacy && this.cryptoAvailable) this.#save();
  }

  #load() {
    if (!fs.existsSync(this.file)) {
      return { version: FILE_VERSION, encryption: "plaintext", secrets: {} };
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { version: FILE_VERSION, encryption: "plaintext", secrets: {} };
      }

      // Formato 2: { format, version, encryption, secrets: { provider: value } }
      if (parsed.version === FILE_VERSION && parsed.secrets && typeof parsed.secrets === "object" && !Array.isArray(parsed.secrets)) {
        const encryption = parsed.encryption === "dpapi" ? "dpapi" : "plaintext";
        const secrets = {};
        for (const [provider, value] of Object.entries(parsed.secrets)) {
          if (!PROVIDERS.has(provider) || typeof value !== "string" || !value.trim()) continue;
          if (encryption === "dpapi") {
            if (!this.cryptoAvailable) {
              this.unreadable.set(provider, value);
              continue;
            }
            try {
              const plain = this.crypto.decrypt(value);
              if (typeof plain === "string" && plain.trim()) secrets[provider] = plain.trim();
            } catch (error) {
              this.unreadable.set(provider, value);
              this.log.warn?.(`[gateway] não consegui descriptografar a chave de ${provider}: ${error.message}`);
            }
          } else {
            secrets[provider] = value.trim();
          }
        }
        return { version: FILE_VERSION, encryption, secrets };
      }

      // Formato 1: { openai: "...", gemini: "..." } em texto puro.
      const secrets = {};
      for (const [provider, value] of Object.entries(parsed)) {
        if (PROVIDERS.has(provider) && typeof value === "string" && value.trim()) {
          secrets[provider] = value.trim();
        }
      }

      // A 0.9.0 usava uma única chave "openai" para qualquer endereço
      // OpenAI-compatível. Copia a chave para o provedor do endereço salvo,
      // preservando o uso atual sem reutilizá-la em outro serviço.
      const current = this.openaiUrl ? matchCloudPreset(this.openaiUrl) : "";
      if (secrets.openai && current && current !== "openai" && !secrets[current]) {
        secrets[current] = secrets.openai;
      }

      this.legacy = true;
      return { version: FILE_VERSION, encryption: "plaintext", secrets };
    } catch (error) {
      this.log.warn?.(`[gateway] secrets.json inválido (${error.message}); usando chaves vazias.`);
      return { version: FILE_VERSION, encryption: "plaintext", secrets: {} };
    }
  }

  #write(payload, encryption) {
    const json = `${JSON.stringify(payload, null, 2)}\n`;
    const tmp = `${this.file}.tmp`;
    try {
      fs.writeFileSync(tmp, json, { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmp, this.file);
      try {
        fs.chmodSync(this.file, 0o600);
      } catch {
        // No Windows o chmod é limitado; a pasta do usuário já é privada.
      }
      this.state.encryption = encryption;
      return true;
    } catch (error) {
      this.log.warn?.(`[gateway] não consegui salvar secrets.json: ${error.message}`);
      return false;
    }
  }

  #save() {
    const plaintext = Object.entries(this.state.secrets).filter(([provider, value]) => (
      PROVIDERS.has(provider) && typeof value === "string" && value.trim()
    ));

    // Sem DPAPI, um arquivo criptografado só pode ser reescrito se continuar
    // 100% criptografado. Isso permite remover chaves ilegíveis, mas nunca
    // misturar texto puro com valores que só o DPAPI consegue abrir.
    if (!this.cryptoAvailable && this.unreadable.size > 0) {
      if (plaintext.length > 0) {
        this.log.warn?.("[gateway] safeStorage indisponível; não misturei chaves novas com o secrets.json criptografado.");
        return false;
      }
      return this.#write({
        format: FILE_FORMAT,
        version: FILE_VERSION,
        encryption: "dpapi",
        updatedAt: new Date().toISOString(),
        secrets: Object.fromEntries(this.unreadable)
      }, "dpapi");
    }

    const encryption = this.cryptoAvailable ? "dpapi" : "plaintext";
    const secrets = {};
    try {
      for (const [provider, value] of plaintext) {
        secrets[provider] = encryption === "dpapi" ? this.crypto.encrypt(value) : value;
      }
    } catch (error) {
      this.log.warn?.(`[gateway] não consegui criptografar as chaves: ${error.message}`);
      return false;
    }
    // Preserva chaves que não puderam ser descriptografadas nesta máquina.
    for (const [provider, value] of this.unreadable) {
      if (!Object.hasOwn(secrets, provider)) secrets[provider] = value;
    }

    return this.#write({
      format: FILE_FORMAT,
      version: FILE_VERSION,
      encryption,
      updatedAt: new Date().toISOString(),
      secrets
    }, encryption);
  }

  get(provider) {
    if (!PROVIDERS.has(provider)) return "";
    const stored = typeof this.state.secrets[provider] === "string"
      ? this.state.secrets[provider].trim()
      : "";
    if (stored) return stored;
    return String(this.env?.[PROVIDER_ENV_KEYS[provider]] ?? "").trim();
  }

  /** true quando a chave veio do ambiente e não pode ser removida pela UI. */
  fromEnvironment(provider) {
    if (!PROVIDERS.has(provider)) return false;
    const stored = typeof this.state.secrets[provider] === "string"
      ? this.state.secrets[provider].trim()
      : "";
    return !stored && Boolean(String(this.env?.[PROVIDER_ENV_KEYS[provider]] ?? "").trim());
  }

  has(provider) {
    return Boolean(this.get(provider));
  }

  set(provider, value) {
    if (!PROVIDERS.has(provider)) return false;
    const key = String(value ?? "").trim();
    if (!key) return this.clear(provider);

    const previous = this.state.secrets[provider];
    const previousUnreadable = this.unreadable.get(provider);
    this.state.secrets[provider] = key;
    this.unreadable.delete(provider);
    if (!this.#save()) {
      if (previous === undefined) delete this.state.secrets[provider];
      else this.state.secrets[provider] = previous;
      if (previousUnreadable !== undefined) this.unreadable.set(provider, previousUnreadable);
      return false;
    }
    return true;
  }

  clear(provider) {
    if (!PROVIDERS.has(provider)) return false;
    const previous = this.state.secrets[provider];
    const previousUnreadable = this.unreadable.get(provider);
    const hadStored = Object.hasOwn(this.state.secrets, provider);
    const hadUnreadable = this.unreadable.delete(provider);
    if (!hadStored && !hadUnreadable) return true;
    delete this.state.secrets[provider];
    if (!this.#save()) {
      if (previous !== undefined) this.state.secrets[provider] = previous;
      if (previousUnreadable !== undefined) this.unreadable.set(provider, previousUnreadable);
      return false;
    }
    return true;
  }

  /** Estado seguro para a interface: nunca inclui a chave. */
  publicState() {
    return Object.fromEntries(SECRET_PROVIDERS.map((provider) => [provider, this.has(provider)]));
  }

  /** Estado da criptografia para a interface e para o diagnóstico. */
  encryptionState() {
    return {
      backend: this.cryptoAvailable ? "dpapi" : "plaintext",
      available: this.cryptoAvailable,
      encrypted: this.state.encryption === "dpapi",
      unreadable: [...this.unreadable.keys()]
    };
  }
}
