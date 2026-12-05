/* Auditoria de traduções: encontra valores não traduzidos e textos fixos.
 *
 * Uso: node scripts/audit-i18n.mjs
 *
 * 1. Compara o valor de es/ru com a chave em português. Igual = suspeito.
 * 2. Procura palavras portuguesas comuns em valores de es/ru.
 * 3. Lista textos literais visíveis no app.js que não passam por t().
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import en from "../app/ui/lang/en.js";
import es from "../app/ui/lang/es.js";
import ru from "../app/ui/lang/ru.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

// Nomes próprios, marcas e termos técnicos que podem ficar iguais.
const ALLOW_SAME = new Set([
  "Orbe", "Orbe Studio", "Orbe Tools", "JennyAI", "Jenny", "Mika", "Lucy", "Bia",
  "Luna", "Mira", "Nova", "Ollama", "OpenAI", "Gemini", "OpenRouter", "Groq",
  "DeepSeek", "LM Studio", "Minecraft", "Java", "Windows", "Linux", "macOS",
  "Piper", "SAPI", "GPU", "VRAM", "CPU", "RAM", "JSON", "HTTP", "HTTPS", "API",
  "URL", "ID", "OK", "Ctrl K", "18+", "SFW", "NSFW", "TTS", "LLM", "IA", "AI",
  "Backup", "backup", "Setup", "setup", "Prompt", "prompt", "Token", "token",
  "Modelo", "modelo", "Teste", "teste", "Chat", "chat", "Pack", "pack", "Packs",
  "packs", "Preset", "preset", "Presets", "presets", "Seed", "seed", "Tag",
  "tags", "Tags", "Status", "status", "Log", "log", "Logs", "logs", "Modo",
  "modo", "Versão", "versão", "Nome", "nome", "Título", "título", "Texto",
  "texto", "Tema", "tema", "Interface", "Idioma", "idioma", "Português",
  "Português (Brasil)", "English", "Español", "Русский", "Automático",
  "automático", "Manual", "manual", "Rápido", "rápido", "Lento", "lento",
  "Sim", "sim", "Não", "não", "E-mail", "Email", "email", "Link", "link",
  "Site", "site", "Download", "download", "Upload", "upload", "Player",
  "player", "Server", "server", "Cliente", "cliente", "Servidor", "servidor",
  "Arquivo", "arquivo", "Pasta", "pasta", "Projeto", "projeto", "Editor",
  "editor", "Console", "console", "Terminal", "terminal", "Comando", "comando",
  "Comandos", "comandos", "Ação", "ação", "Ações", "ações", "Evento", "evento",
  "Mensagem", "mensagem", "Histórico", "histórico", "Memória", "memória",
  "Personagem", "personagem", "Agente", "agente", "Agentes", "agentes",
  "Modelos", "modelos", "Biblioteca", "biblioteca", "Catálogo", "catálogo",
  "Configurações", "configurações", "Preferências", "preferências", "Ajuda",
  "ajuda", "Sobre", "sobre", "Início", "início", "Voltar", "voltar", "Sair",
  "sair", "Salvar", "salvar", "Cancelar", "cancelar", "Editar", "editar",
  "Remover", "remover", "Adicionar", "adicionar", "Criar", "criar", "Novo",
  "novo", "Nova", "nova", "Abrir", "abrir", "Fechar", "fechar", "Copiar",
  "copiar", "Colar", "colar", "Buscar", "buscar", "Pesquisar", "pesquisar",
  "Filtrar", "filtrar", "Exportar", "exportar", "Importar", "importar",
  "Atualizar", "atualizar", "Recarregar", "recarregar", "Testar", "testar",
  "Parar", "parar", "Iniciar", "iniciar", "Continuar", "continuar", "Gerar",
  "gerar", "Enviar", "enviar", "Aplicar", "aplicar", "Restaurar", "restaurar",
  "Baixar", "baixar", "Instalar", "instalar", "Desinstalar", "desinstalar"
]);

// Marcadores que só existem em português. Espanhol usa á/é/í/ó/ú, mas nunca
// ã/õ/ç/ê/ô/à; as palavras abaixo também não existem em espanhol.
const PT_ONLY = /[ãõçêôà]|\b(?:você|vocês|não|são|estão|também|arquivo|arquivos|pasta|pastas|configurações|conexão|conexões|histórico|memória|mensagem|mensagens|selecione|escolha|escolher|remova|remover|baixe|baixar|atualize|atualizar|salve|salvar|feche|fechar|pesquise|pesquisar|preferências|disponível|disponíveis|necessário|necessária|usuário|usuários|nível|níveis|pra|pro|numa|pelos|pelas|pela|com|sem|uma|um|ao|aos|em|nós|ela|isso|isto|aqui|assim|mais|muito|muita|pouco|bem|fazer|pode|tem|vai|tudo|outro|outra|esse|essa|aquele|quando|onde|então|depois|agora|sempre)\b/i;

function stripHtml(value) {
  return String(value).replace(/<[^>]*>/g, " ");
}

function normalize(text) {
  return String(text).replace(/\s+/g, " ").replace(/[.!?…:;]+$/g, "").trim();
}

function wordCount(text) {
  return normalize(text).split(/\s+/).filter(Boolean).length;
}

function looksPortuguese(name, key, value) {
  if (ALLOW_SAME.has(key) || ALLOW_SAME.has(normalize(key))) return false;
  const text = stripHtml(value);
  if (/:\/\//.test(text) || /\.com\b/i.test(text)) return false;
  if (PT_ONLY.test(text)) return true;
  // Frase longa idêntica ao português: quase sempre ficou sem tradução.
  if (wordCount(key) >= 6 && normalize(value) === normalize(key)) return true;
  if (name === "ru") {
    // Em russo, uma frase inteira em latim é suspeita, mesmo sem acento.
    const latinWords = text.match(/\b[A-Za-z]{2,}\b/g) ?? [];
    const cyrillic = text.replace(/[^А-Яа-яЁё]/g, "");
    if (latinWords.length >= 4 && cyrillic.length === 0) return true;
    return false;
  }
  // Espanhol com o texto em inglês (3+ palavras) provavelmente não foi traduzido.
  const english = en.text[key];
  if (typeof english === "string" && english !== key && wordCount(english) >= 3 && normalize(value) === normalize(english)) {
    return true;
  }
  return false;
}

let suspicious = 0;
for (const [name, dictionary] of [["es", es], ["ru", ru]]) {
  const issues = [];
  for (const [key, value] of Object.entries(dictionary.text)) {
    if (typeof value !== "string") continue;
    if (looksPortuguese(name, key, value)) issues.push([key, value]);
  }
  if (issues.length) {
    suspicious += issues.length;
    console.log(`\n[${name}] ${issues.length} valor(es) suspeito(s):`);
    for (const [key, value] of issues) {
      console.log(`  chave: ${key}`);
      console.log(`  valor: ${value}`);
    }
  } else {
    console.log(`[${name}] nenhum valor suspeito`);
  }
}

// Textos fixos no app.js: strings literais em HTML/template que parecem frases
// em português e não estão dentro de t(...). Heurística conservadora.
const app = fs.readFileSync(path.join(root, "app/ui/app.js"), "utf8");
const literal = /(?<!t\()(["'`])([^"'`\n]{18,120})\1/g;
const fixed = new Map();
let match;
while ((match = literal.exec(app))) {
  const text = match[2].trim();
  if (!/[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(text)) continue;
  if (/^[a-z0-9_\-./:#]+$/i.test(text)) continue;
  if (text.includes("${")) continue;
  if (fixed.has(text)) continue;
  fixed.set(text, match.index);
}
console.log(`\n[app.js] ${fixed.size} string(ns) com acento fora de t():`);
for (const text of [...fixed.keys()].slice(0, 40)) {
  console.log(`  ${text.slice(0, 110)}`);
}

process.exitCode = suspicious > 0 ? 1 : 0;
