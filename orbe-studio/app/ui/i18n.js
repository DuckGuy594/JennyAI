/* JennyAI Local — traduções da interface.
 *
 * As chaves são os textos em português. Um texto sem tradução cai no português,
 * então a interface nunca fica com chaves cruas. Para frases com valores use
 * {nome}, {modelo}, etc. e passe um objeto em t().
 */
import en from "./lang/en.js";
import es from "./lang/es.js";
import ru from "./lang/ru.js";

export const AUTO_LANGUAGE = "auto";

export const LANGUAGES = Object.freeze([
  { id: "pt_br", label: "Português (Brasil)", locale: "pt-BR", htmlLang: "pt-BR" },
  { id: "en", label: "English", locale: "en-US", htmlLang: "en" },
  { id: "es", label: "Español", locale: "es-ES", htmlLang: "es" },
  { id: "ru", label: "Русский", locale: "ru-RU", htmlLang: "ru" }
]);

const LANGUAGE_BY_ID = new Map(LANGUAGES.map((language) => [language.id, language]));
const DICTIONARIES = { en: en.text, es: es.text, ru: ru.text };
const UNITS = { en: en.units, es: es.units, ru: ru.units };

let current = "pt_br";

// Mesmo mapeamento do servidor: decide pelo idioma base para não perder
// pt-PT/es-MX por causa da região. Sem correspondência, a interface fica em
// inglês.
export function detectLanguage(tag) {
  const value = String(tag ?? "").trim().toLowerCase().replace(/_/g, "-");
  const base = value.split("-")[0];
  if (base === "pt") return "pt_br";
  if (base === "en") return "en";
  if (base === "es") return "es";
  if (base === "ru") return "ru";
  return "en";
}

function systemLocale() {
  if (typeof navigator !== "undefined") {
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
      return navigator.languages[0];
    }
    if (navigator.language) return navigator.language;
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return "en";
  }
}

export function resolveLanguage(id) {
  if (isLanguage(id)) return id;
  if (id === AUTO_LANGUAGE || id == null || id === "") {
    return detectLanguage(systemLocale());
  }
  return "en";
}

export function isLanguage(id) {
  return LANGUAGE_BY_ID.has(id);
}

export function setLanguage(id) {
  current = resolveLanguage(id);
  const language = LANGUAGE_BY_ID.get(current);
  if (typeof document !== "undefined") {
    document.documentElement.lang = language.htmlLang;
  }
  return current;
}

export function getLanguage() {
  return current;
}

export function locale() {
  return LANGUAGE_BY_ID.get(current).locale;
}

export function languageLabel(id) {
  if (id === AUTO_LANGUAGE) return t("Automático (sistema)");
  return (LANGUAGE_BY_ID.get(id) ?? LANGUAGE_BY_ID.get("en")).label;
}

export function languageOptions(selected) {
  const auto = `<option value="${AUTO_LANGUAGE}" ${selected === AUTO_LANGUAGE ? "selected" : ""}>${t("Automático (sistema)")}</option>`;
  return auto + LANGUAGES.map((language) => (
    `<option value="${language.id}" ${language.id === selected ? "selected" : ""}>${language.label}</option>`
  )).join("");
}

/** Traduz uma frase. O texto em português é a chave e o fallback. */
export function t(template, values) {
  const dictionary = DICTIONARIES[current];
  let output = dictionary?.[template] ?? template;
  if (values) {
    output = output.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
  }
  return output;
}

/** Plural real por idioma. Mantém a chamada antiga: plural(n, singular, plural). */
export function plural(count, singular, pluralForm) {
  const value = Number(count) || 0;
  if (current === "pt_br") return value === 1 ? singular : pluralForm;
  const forms = UNITS[current]?.[singular];
  if (!forms) return value === 1 ? singular : pluralForm;
  const category = new Intl.PluralRules(locale()).select(value);
  return forms[category] ?? forms.other ?? pluralForm;
}

export function countText(count, singular, pluralForm) {
  const value = Number(count) || 0;
  return `${new Intl.NumberFormat(locale()).format(value)} ${plural(value, singular, pluralForm)}`;
}

/** Aplica as traduções marcadas no HTML estático. */
export function applyStaticTranslations(root = document) {
  for (const element of root.querySelectorAll("[data-i18n]")) {
    element.textContent = t(element.dataset.i18n);
  }
  for (const element of root.querySelectorAll("[data-i18n-aria-label]")) {
    element.setAttribute("aria-label", t(element.dataset.i18nAriaLabel));
  }
  for (const element of root.querySelectorAll("[data-i18n-title]")) {
    element.setAttribute("title", t(element.dataset.i18nTitle));
  }
  for (const element of root.querySelectorAll("[data-i18n-placeholder]")) {
    element.setAttribute("placeholder", t(element.dataset.i18nPlaceholder));
  }
}
