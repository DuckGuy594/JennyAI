/* Atalhos para serviços compatíveis com a API OpenAI.
 *
 * Eles não são backends novos: apenas preenchem endereço e modelo no cartão
 * "OpenAI-compatível". O usuário pode editar os dois campos e usar qualquer
 * outro serviço que fale /chat/completions.
 *
 * Os modelos marcados como gratuitos usam a camada gratuita do provedor. Os
 * catálogos mudam com o tempo; o campo de modelo continua editável e a lista
 * de modelos do provedor é carregada depois que a chave é configurada.
 */
export const CLOUD_PRESETS = Object.freeze([
  {
    id: "openai",
    label: "OpenAI",
    url: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    free: false,
    keyUrl: "https://platform.openai.com/api-keys"
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    url: "https://openrouter.ai/api/v1",
    model: "openrouter/free",
    free: true,
    keyUrl: "https://openrouter.ai/keys",
    freeModels: Object.freeze([
      { id: "openrouter/free", label: "Roteador gratuito (automático)" },
      { id: "google/gemma-4-31b-it:free", label: "Gemma 4 31B" },
      { id: "nvidia/nemotron-3-ultra-550b-a55b:free", label: "Nemotron 3 Ultra 550B" },
      { id: "recursive/flint-v1.1:free", label: "Flint 1.1" },
      { id: "baidu/ernie-5.5-flash-preview:free", label: "ERNIE 5.5 Flash" }
    ])
  },
  {
    id: "groq",
    label: "Groq",
    url: "https://api.groq.com/openai/v1",
    model: "openai/gpt-oss-120b",
    free: true,
    keyUrl: "https://console.groq.com/keys",
    freeModels: Object.freeze([
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B" },
      { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B (mais rápido)" },
      { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B" }
    ])
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    url: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    free: false,
    keyUrl: "https://platform.deepseek.com/api_keys"
  },
  {
    id: "xai",
    label: "xAI (Grok)",
    url: "https://api.x.ai/v1",
    model: "grok-3-mini",
    free: false,
    keyUrl: "https://console.x.ai/"
  },
  {
    id: "nvidia",
    label: "NVIDIA NIM (Nemotron)",
    url: "https://integrate.api.nvidia.com/v1",
    model: "nvidia/llama-3.1-nemotron-70b-instruct",
    free: false,
    keyUrl: "https://build.nvidia.com/"
  },
  {
    id: "custom",
    label: "Personalizado",
    url: "",
    model: "",
    free: false,
    keyUrl: ""
  }
]);

/* Modelos do Gemini com camada gratuita (Flash e Flash-Lite). O alias
 * "gemini-flash-latest" acompanha o Flash mais recente e evita quebrar quando
 * o Google aposenta uma geração. */
export const GEMINI_KEY_URL = "https://aistudio.google.com/app/apikey";

export const GEMINI_FREE_MODELS = Object.freeze([
  { id: "gemini-flash-latest", label: "Gemini Flash (mais recente)" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite" }
]);

/* Identificadores usados pelo SecretsStore. Cada atalho OpenAI-compatível
 * tem a própria chave; "gemini" fica no mesmo arquivo por conveniência.
 * O módulo é compartilhado com o servidor (sem APIs de navegador).
 */
export const SECRET_PROVIDERS = Object.freeze([
  ...CLOUD_PRESETS.map((preset) => preset.id),
  "gemini"
]);

export const PROVIDER_ENV_KEYS = Object.freeze({
  openai: "OPENAI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  groq: "GROQ_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  xai: "XAI_API_KEY",
  nvidia: "NVIDIA_API_KEY",
  custom: "CUSTOM_API_KEY",
  gemini: "GEMINI_API_KEY"
});

export function normalizeProviderUrl(value) {
  return String(value ?? "").trim().replace(/\/+$/, "").toLowerCase();
}

/** Nome legível de um provedor de chave. */
export function providerLabel(id) {
  if (id === "gemini") return "Gemini";
  return CLOUD_PRESETS.find((preset) => preset.id === id)?.label ?? String(id ?? "");
}

/** Descobre qual atalho corresponde ao endereço salvo. */
export function matchCloudPreset(url) {
  const normalized = normalizeProviderUrl(url);
  if (!normalized) return "custom";
  const preset = CLOUD_PRESETS.find((item) => (
    item.id !== "custom" && normalizeProviderUrl(item.url) === normalized
  ));
  return preset?.id ?? "custom";
}

export function cloudPresetById(id) {
  return CLOUD_PRESETS.find((item) => item.id === id)
    ?? CLOUD_PRESETS[CLOUD_PRESETS.length - 1];
}

/** Modelos gratuitos conhecidos de um atalho (lista pode estar vazia). */
export function freeModelsFor(id) {
  if (id === "gemini") return GEMINI_FREE_MODELS;
  return CLOUD_PRESETS.find((preset) => preset.id === id)?.freeModels ?? [];
}
