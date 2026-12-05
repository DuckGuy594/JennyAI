/* Visualizador 3D do Orbe Studio.
 *
 * A página é montada uma vez por render e o canvas tem ciclo de vida próprio
 * para não ser destruído pelos re-renders do resto da interface. O bundle do
 * three.js é carregado sob demanda em ./vendor/viewer.js e nada sai do PC:
 * arquivos ficam em memória e, se o usuário quiser, nos recentes do IndexedDB.
 */
import { t } from "./i18n.js";
import {
  baseName,
  buildBoneTree,
  collectKeyframes,
  formatBytes,
  formatTimelineTime,
  modelKind,
  rulerTicks,
  turntableFrameCount,
  validateModel
} from "./viewer-model.js";

const DB_NAME = "orbe-models";
const DB_VERSION = 1;
const STORE = "models";
const MAX_RECENTS = 12;
const THUMB_WIDTH = 480;
const THUMB_HEIGHT = 270;
const TURNTABLE_FPS = 30;
const GIF_FPS = 10;
const GIF_MAX_SIZE = 540;

let bundlePromise = null;
let active = null;
let generation = 0;
let currentFiles = null;
let currentName = "";
let recentsCache = [];
let dbPromise = null;
let toastFn = null;

const viewerIcon = {
  open: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 19h16"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/></svg>`,
  image: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 15-5-5L5 20"/></svg>`,
  box: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M4 7.5l8 4.5 8-4.5"/><path d="M12 12v9"/></svg>`,
  frame: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/></svg>`,
  grid: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>`,
  ruler: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20 20 4"/><path d="m7 17 2 2M10 14l2 2M13 11l2 2M16 8l2 2M19 5l2 2"/></svg>`,
  wireframe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/><path d="m4 16.5 8-4.5 8 4.5"/></svg>`,
  texture: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15 8 10l4 4 3-3 6 6"/><circle cx="8" cy="8" r="1.3"/></svg>`,
  rotate: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>`,
  compare: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="7" height="14" rx="1.5"/><rect x="14" y="5" width="7" height="14" rx="1.5"/><path d="M12 3v18"/></svg>`,
  turntable: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14.9-4"/><path d="M20 12a8 8 0 0 1-14.9 4"/><path d="M19 3v5h-5"/><path d="M5 21v-5h5"/><circle cx="12" cy="12" r="2"/></svg>`,
  transparent: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h6V3M9 9h6V3M15 9h6V3M3 15h6v6M9 15h6v6M15 15h6v6" opacity=".45"/></svg>`,
  bone: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="2"/><circle cx="18" cy="18" r="2"/><path d="m7.5 7.5 9 9"/><circle cx="12" cy="12" r="1"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  reset: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>`,
  play: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 11 7-11 7V5Z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>`,
  warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5M12 17.5v.1"/></svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.1"/></svg>`
};

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[character]));

function formatNumber(value) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(value) || 0);
}

function formatDimension(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "-";
  return number >= 100 ? number.toFixed(0) : number.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

function formatDate(timestamp) {
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(new Date(timestamp));
  } catch {
    return "";
  }
}

export function renderViewerPage() {
  return `
    <section class="viewer-page">
      <header class="viewer-header">
        <div class="viewer-heading">
          <span class="eyebrow">${t("CRIADOR 3D")}</span>
          <h1>${t("Visualizador de modelos")}</h1>
          <p class="page-sub">${t("Abra um .bbmodel do Blockbench ou um .glb/.gltf exportado do Blender. Tudo fica no seu PC.")}</p>
        </div>
        <div class="viewer-header-actions">
          <button class="btn primary" data-viewer-action="open">${viewerIcon.open} ${t("Abrir modelo")}</button>
          <button class="btn ghost" data-viewer-action="compare" id="viewer-compare" disabled>${viewerIcon.compare} ${t("Comparar")}</button>
          <button class="btn ghost" data-viewer-action="turntable" id="viewer-turntable-open" disabled>${viewerIcon.turntable} ${t("Turntable")}</button>
          <button class="btn ghost" data-viewer-action="export" id="viewer-export" disabled>${viewerIcon.download} ${t("Exportar GLB")}</button>
          <button class="btn ghost" data-viewer-action="shot" id="viewer-shot" disabled>${viewerIcon.image} ${t("Captura PNG")}</button>
        </div>
      </header>

      <div class="viewer-layout">
        <aside class="viewer-sidebar">
          <div class="viewer-drop" id="viewer-drop" tabindex="0" role="button" aria-label="${t("Abrir modelo")}">
            <div class="viewer-drop-icon">${viewerIcon.box}</div>
            <strong>${t("Arraste um modelo aqui")}</strong>
            <span>${t("ou clique para escolher .bbmodel, .glb ou .gltf")}</span>
          </div>

          <div class="card viewer-card">
            <div class="card-head">
              <div><h2>${t("Informações")}</h2></div>
            </div>
            <div id="viewer-info" class="viewer-info">
              <p class="muted">${t("Nenhum modelo aberto.")}</p>
            </div>
          </div>

          <div class="card viewer-card" id="viewer-anim-card" hidden>
            <div class="card-head">
              <div><h2>${t("Animações")}</h2></div>
              <span class="badge" id="viewer-anim-count">0</span>
            </div>
            <div id="viewer-animations" class="viewer-animations"></div>
            <div class="viewer-timeline" id="viewer-timeline">
              <div class="viewer-timeline-track" id="viewer-timeline-track"></div>
              <div class="viewer-timeline-playhead" id="viewer-timeline-playhead"></div>
              <input type="range" id="viewer-scrub" min="0" max="1000" value="0" step="1" disabled aria-label="${t("Progresso da animação")}">
            </div>
            <div class="viewer-timeline-meta">
              <span id="viewer-timeline-current">0.00 s</span>
              <span id="viewer-timeline-duration">0.00 s</span>
            </div>
            <div class="viewer-anim-controls">
              <button class="btn subtle small" data-viewer-action="play" id="viewer-play" disabled>${viewerIcon.play} ${t("Reproduzir")}</button>
              <select id="viewer-speed" class="select small" aria-label="${t("Velocidade")}" disabled>
                <option value="0.5">0.5x</option>
                <option value="1" selected>1x</option>
                <option value="1.5">1.5x</option>
                <option value="2">2x</option>
              </select>
            </div>
          </div>

          <div class="card viewer-card" id="viewer-bones-card" hidden>
            <div class="card-head">
              <div><h2>${t("Hierarquia de bones")}</h2></div>
              <span class="badge" id="viewer-bones-count">0</span>
            </div>
            <div id="viewer-bones" class="viewer-bones"></div>
            <p class="card-note">${t("Clique em um bone para centralizar a câmera.")}</p>
          </div>

          <div class="card viewer-card" id="viewer-compare-card" hidden>
            <div class="card-head">
              <div><h2>${t("Comparação")}</h2></div>
              <button class="btn subtle small" data-viewer-action="compare-remove">${t("Remover")}</button>
            </div>
            <div id="viewer-compare-info" class="viewer-compare-info"></div>
          </div>

          <div class="card viewer-card" id="viewer-validation-card" hidden>
            <div class="card-head">
              <div><h2>${t("Checklist Minecraft")}</h2></div>
              <span class="badge" id="viewer-validation-count">0</span>
            </div>
            <div id="viewer-validation" class="viewer-validation"></div>
            <p class="card-note">${t("Heurísticas para resource pack e GeckoLib; não substituem o teste no jogo.")}</p>
          </div>

          <div class="card viewer-card">
            <div class="card-head">
              <div><h2>${t("Recentes")}</h2></div>
              <button class="btn subtle small" data-viewer-action="clear-recents">${t("Limpar")}</button>
            </div>
            <div id="viewer-recents" class="viewer-recents">
              <p class="muted">${t("Os modelos abertos aparecem aqui.")}</p>
            </div>
          </div>
        </aside>

        <div class="viewer-stage" id="viewer-stage">
          <canvas id="viewer-canvas" aria-label="${t("Visualizador 3D")}"></canvas>
          <div class="viewer-empty" id="viewer-empty">
            <div class="viewer-empty-icon">${viewerIcon.box}</div>
            <strong>${t("Nenhum modelo aberto")}</strong>
            <span>${t("Arraste um arquivo ou use Abrir modelo.")}</span>
          </div>
          <div class="viewer-toolbar" role="toolbar" aria-label="${t("Controles do visualizador")}">
            <button class="icon-btn" data-viewer-action="fit" id="viewer-fit" title="${t("Enquadrar")}" disabled>${viewerIcon.frame}</button>
            <button class="icon-btn" data-viewer-action="grid" id="viewer-grid" title="${t("Grade")}" disabled>${viewerIcon.grid}</button>
            <button class="icon-btn" data-viewer-action="ruler" id="viewer-ruler" title="${t("Régua Minecraft")}" disabled>${viewerIcon.ruler}</button>
            <button class="icon-btn" data-viewer-action="wireframe" id="viewer-wireframe" title="${t("Wireframe")}" disabled>${viewerIcon.wireframe}</button>
            <button class="icon-btn" data-viewer-action="textures" id="viewer-textures" title="${t("Texturas")}" disabled>${viewerIcon.texture}</button>
            <button class="icon-btn" data-viewer-action="transparent" id="viewer-transparent" title="${t("PNG transparente")}" disabled>${viewerIcon.transparent}</button>
            <button class="icon-btn" data-viewer-action="rotate" id="viewer-rotate" title="${t("Girar sozinho")}" disabled>${viewerIcon.rotate}</button>
            <button class="icon-btn" data-viewer-action="reset" id="viewer-reset" title="${t("Redefinir")}" disabled>${viewerIcon.reset}</button>
          </div>
          <div class="viewer-scale" id="viewer-scale" hidden></div>
          <div class="viewer-status" id="viewer-status" role="status"></div>
        </div>
      </div>

      <dialog class="viewer-dialog" id="viewer-turntable" aria-labelledby="viewer-turntable-title">
        <form class="viewer-dialog-card" method="dialog">
          <header class="viewer-dialog-head">
            <div>
              <span class="eyebrow">${t("TURNTABLE")}</span>
              <h2 id="viewer-turntable-title">${t("Exportar turntable")}</h2>
              <p>${t("Gire o modelo 360° e salve como WebM ou GIF. A animação atual também é gravada.")}</p>
            </div>
            <button class="icon-btn" type="button" data-viewer-action="turntable-close" aria-label="${t("Fechar")}">${viewerIcon.close}</button>
          </header>
          <div class="viewer-dialog-grid">
            <label class="field">
              <span>${t("Formato")}</span>
              <select id="viewer-turntable-format">
                <option value="webm">${t("WebM (recomendado)")}</option>
                <option value="gif">GIF</option>
              </select>
            </label>
            <label class="field">
              <span>${t("Duração")}</span>
              <select id="viewer-turntable-duration">
                <option value="3">3 s</option>
                <option value="5" selected>5 s</option>
                <option value="8">8 s</option>
              </select>
            </label>
            <label class="field">
              <span>${t("Tamanho")}</span>
              <select id="viewer-turntable-size">
                <option value="360">360 px</option>
                <option value="540" selected>540 px</option>
                <option value="720">720 px</option>
              </select>
            </label>
          </div>
          <p class="card-note">${t("GIF é maior e mais lento; use 360 px para compartilhar. WebM é menor e tem melhor qualidade.")}</p>
          <div class="viewer-turntable-progress" id="viewer-turntable-progress" hidden>
            <div class="progress-track"><div class="progress-fill" id="viewer-turntable-fill"></div></div>
            <span id="viewer-turntable-status">${t("Preparando…")}</span>
          </div>
          <footer class="viewer-dialog-actions">
            <button class="btn ghost" type="button" data-viewer-action="turntable-close">${t("Cancelar")}</button>
            <button class="btn primary" type="button" data-viewer-action="turntable-start">${t("Gerar turntable")}</button>
          </footer>
        </form>
      </dialog>

      <input type="file" id="viewer-file" accept=".bbmodel,.glb,.gltf,.bin,.png,.jpg,.jpeg,.webp,.tga" multiple hidden>
      <input type="file" id="viewer-compare-file" accept=".bbmodel,.glb,.gltf,.bin,.png,.jpg,.jpeg,.webp,.tga" multiple hidden>
    </section>
  `;
}

function loadBundle() {
  bundlePromise ??= import("./vendor/viewer.js");
  return bundlePromise;
}

function setStatus(message = "", tone = "") {
  const status = document.querySelector("#viewer-status");
  if (!status) return;
  status.textContent = message;
  status.className = `viewer-status${tone ? ` ${tone}` : ""}`;
}

function setBusy(busy) {
  const root = document.querySelector(".viewer-page");
  if (!root) return;
  root.classList.toggle("is-busy", Boolean(busy));
}

function notify(message, isError = false) {
  if (typeof toastFn === "function") toastFn(message, isError);
  else setStatus(message, isError ? "error" : "");
}

function disposeMaterial(material) {
  if (!material) return;
  const materials = Array.isArray(material) ? material : [material];
  for (const item of materials) {
    if (!item) continue;
    for (const value of Object.values(item)) {
      if (value && value.isTexture) value.dispose?.();
    }
    item.dispose?.();
  }
}

function disposeObject(root) {
  if (!root) return;
  root.traverse?.((object) => {
    object.geometry?.dispose?.();
    disposeMaterial(object.material);
  });
}

export function disposeViewer() {
  generation += 1;
  if (!active) return;
  const state = active;
  active = null;
  cancelAnimationFrame(state.frame);
  state.controller?.abort();
  state.observer?.disconnect();
  state.timer?.disconnect?.();
  state.controls?.dispose?.();
  if (state.modelRoot) {
    state.scene?.remove(state.modelRoot);
    disposeObject(state.modelRoot);
  }
  if (state.comparison?.root) {
    state.scene?.remove(state.comparison.root);
    disposeObject(state.comparison.root);
  }
  disposeObject(state.ruler);
  disposeObject(state.grid);
  disposeMaterial(state.grid?.material);
  state.renderer?.dispose?.();
}

async function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB indisponível"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB indisponível"));
  }).catch((error) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

async function dbRequest(mode, run) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const store = transaction.objectStore(STORE);
    let request;
    try {
      request = run(store);
    } catch (error) {
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error ?? new Error("falha no IndexedDB"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB abortado"));
  });
}

async function listRecents() {
  try {
    const rows = await dbRequest("readonly", (store) => store.getAll());
    recentsCache = (Array.isArray(rows) ? rows : [])
      .sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt))
      .slice(0, MAX_RECENTS);
  } catch {
    recentsCache = [];
  }
  renderRecents();
  return recentsCache;
}

async function saveRecent(entry) {
  try {
    const rows = await dbRequest("readonly", (store) => store.getAll());
    const list = (Array.isArray(rows) ? rows : []).sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt));
    const id = entry.id || `${entry.name}|${entry.size}`;
    const record = {
      ...entry,
      id,
      updatedAt: Date.now()
    };
    await dbRequest("readwrite", (store) => store.put(record));
    const remaining = list.filter((item) => item.id !== id);
    for (const item of remaining.slice(MAX_RECENTS - 1)) {
      await dbRequest("readwrite", (store) => store.delete(item.id));
    }
    await listRecents();
  } catch {
    // Recentes são conveniência; o visualizador continua funcionando sem eles.
  }
}

async function deleteRecent(id) {
  try {
    await dbRequest("readwrite", (store) => store.delete(id));
    await listRecents();
  } catch {
    notify(t("Não consegui atualizar os recentes."), true);
  }
}

async function clearRecents() {
  try {
    await dbRequest("readwrite", (store) => store.clear());
    await listRecents();
    notify(t("Recentes limpos."));
  } catch {
    notify(t("Não consegui atualizar os recentes."), true);
  }
}

function recentFiles(record) {
  return (Array.isArray(record.files) ? record.files : [])
    .map((item) => {
      const blob = item?.blob;
      if (!blob) return null;
      return new File([blob], item.name || "modelo", { type: item.type || blob.type || "" });
    })
    .filter(Boolean);
}

function renderRecents() {
  const container = document.querySelector("#viewer-recents");
  if (!container) return;
  if (!recentsCache.length) {
    container.innerHTML = `<p class="muted">${t("Os modelos abertos aparecem aqui.")}</p>`;
    return;
  }
  container.innerHTML = recentsCache.map((record) => `
    <div class="viewer-recent">
      <button class="viewer-recent-open" data-viewer-action="recent" data-recent="${escapeHtml(record.id)}" title="${t("Abrir {name}", { name: record.name })}">
        ${record.thumbnail
          ? `<img src="${escapeHtml(record.thumbnail)}" alt="" loading="lazy">`
          : `<span class="viewer-recent-placeholder">${viewerIcon.box}</span>`}
        <span class="viewer-recent-copy">
          <strong>${escapeHtml(record.name)}</strong>
          <small>${escapeHtml((record.format || "").toUpperCase())} · ${formatBytes(record.size)}</small>
          <small>${escapeHtml(formatDate(record.updatedAt))}</small>
        </span>
      </button>
      <button class="icon-btn small danger" data-viewer-action="recent-delete" data-recent="${escapeHtml(record.id)}" title="${t("Remover dos recentes")}">${viewerIcon.trash}</button>
    </div>
  `).join("");
}

function checkText(check) {
  const values = check.values ?? {};
  switch (check.code) {
    case "no_geometry": return t("O modelo não tem geometria visível.");
    case "many_triangles": return t("{count} triângulos; acima de 100.000 pode pesar no jogo.", { count: formatNumber(values.count) });
    case "many_bones": return t("{count} ossos; acima de 128 pode pesar.", { count: formatNumber(values.count) });
    case "many_cubes": return t("{count} cubos; modelos muito detalhados podem pesar.", { count: formatNumber(values.count) });
    case "large_texture": return t("Textura {width}×{height}; acima de 2048 px pode pesar.", values);
    case "non_square_texture": return t("Textura {width}×{height} não é quadrada; confirme o UV no jogo.", values);
    case "no_textures": return t("Nenhuma textura encontrada; o modelo pode aparecer sem cor.");
    case "empty_animation_name": return t("Há animação sem nome.");
    case "duplicate_animation_name": return t("Nomes de animação repetidos: {names}.", values);
    case "space_animation_name": return t("Nomes com espaço podem dificultar chamadas no código: {names}.", values);
    case "tall_model": return t("Altura de {height} blocos; confirme a escala no jogo.", { height: formatDimension(values.height) });
    case "loader_warning": return t("O loader avisou: {message}", values);
    case "ok": return t("Nenhum problema óbvio encontrado.");
    default: return check.code;
  }
}

function checkIcon(level) {
  if (level === "ok") return viewerIcon.check;
  if (level === "warn") return viewerIcon.warning;
  if (level === "error") return viewerIcon.warning;
  return viewerIcon.info;
}

function renderValidation(result) {
  const card = document.querySelector("#viewer-validation-card");
  const container = document.querySelector("#viewer-validation");
  const count = document.querySelector("#viewer-validation-count");
  if (!card || !container || !count) return;
  card.hidden = false;
  count.textContent = String(result.checks.length);
  count.className = `badge ${result.errors ? "danger" : result.warnings ? "warn" : "success"}`;
  container.innerHTML = result.checks.map((check) => `
    <div class="viewer-check ${check.level}">
      <span class="viewer-check-icon">${checkIcon(check.level)}</span>
      <span>${escapeHtml(checkText(check))}</span>
    </div>
  `).join("");
}

function renderBoneNode(node) {
  const children = node.children?.length
    ? `<div class="viewer-bone-children">${node.children.map(renderBoneNode).join("")}</div>`
    : "";
  return `
    <div class="viewer-bone">
      <button class="viewer-bone-row" data-viewer-action="bone" data-bone="${escapeHtml(node.id)}" title="${escapeHtml(node.name)}">
        <span class="viewer-bone-dot"></span>
        <span class="viewer-bone-name">${escapeHtml(node.name)}</span>
      </button>
      ${children}
    </div>`;
}

function renderBones() {
  const card = document.querySelector("#viewer-bones-card");
  const list = document.querySelector("#viewer-bones");
  const count = document.querySelector("#viewer-bones-count");
  if (!card || !list || !count) return;
  const tree = active?.boneTree ?? [];
  if (!tree.length) {
    card.hidden = true;
    list.innerHTML = "";
    count.textContent = "0";
    return;
  }
  card.hidden = false;
  count.textContent = String(active.bones.length);
  list.innerHTML = tree.map(renderBoneNode).join("");
}

function focusBone(id) {
  if (!active?.modelRoot) return;
  const object = active.boneObjects?.get(id);
  if (!object) return;
  const box = new active.THREE.Box3().setFromObject(object);
  const center = box.isEmpty()
    ? object.getWorldPosition(new active.THREE.Vector3())
    : box.getCenter(new active.THREE.Vector3());
  const sceneBox = sceneBounds();
  const sceneSize = sceneBox ? sceneBox.getSize(new active.THREE.Vector3()) : new active.THREE.Vector3(1, 1, 1);
  const radius = box.isEmpty()
    ? Math.max(sceneSize.length() / 8, 0.25)
    : Math.max(box.getSize(new active.THREE.Vector3()).length() / 2, 0.25);
  const direction = new active.THREE.Vector3(1, 0.8, 1).normalize();
  active.camera.position.copy(center).add(direction.multiplyScalar(radius * 4));
  active.controls.target.copy(center);
  active.controls.update();
  active.renderer.render(active.scene, active.camera);
  setStatus(t("Bone centralizado: {name}", { name: object.name || id }), "ok");
}

function comparisonValue(stats, format) {
  return [
    format === "bbmodel" ? "bbmodel" : String(format || "").toUpperCase(),
    `${formatDimension(stats.size.x)} × ${formatDimension(stats.size.y)} × ${formatDimension(stats.size.z)}`,
    formatNumber(stats.triangles),
    formatNumber(stats.bones),
    formatNumber(stats.meshes)
  ];
}

function renderComparison() {
  const card = document.querySelector("#viewer-compare-card");
  const info = document.querySelector("#viewer-compare-info");
  if (!card || !info) return;
  const comparison = active?.comparison;
  if (!comparison) {
    card.hidden = true;
    info.innerHTML = "";
    return;
  }
  card.hidden = false;
  const primary = active;
  const left = comparisonValue(primary.stats, primary.format);
  const right = comparisonValue(comparison.stats, comparison.format);
  const labels = [t("Formato"), t("Dimensões"), t("Triângulos"), t("Ossos"), t("Malhas")];
  info.innerHTML = `
    <div class="viewer-compare-head">
      <span>${escapeHtml(primary.file?.name ?? "")}</span>
      <span>${escapeHtml(comparison.file?.name ?? "")}</span>
    </div>
    ${labels.map((label, index) => `
      <div class="viewer-compare-row">
        <span class="viewer-compare-label">${escapeHtml(label)}</span>
        <strong>${escapeHtml(left[index])}</strong>
        <strong>${escapeHtml(right[index])}</strong>
      </div>
    `).join("")}
  `;
}

function renderInfo(stats, format, file, textures, clips) {
  const container = document.querySelector("#viewer-info");
  if (!container) return;
  const unit = format === "bbmodel" ? t("blocos") : t("unidades");
  const rows = [
    [t("Formato"), format === "bbmodel" ? "Blockbench (.bbmodel)" : format === "glb" ? "glTF binário (.glb)" : "glTF (.gltf)"],
    [t("Arquivo"), file.name],
    [t("Tamanho"), formatBytes(file.size)],
    [t("Dimensões"), `${formatDimension(stats.size.x)} × ${formatDimension(stats.size.y)} × ${formatDimension(stats.size.z)} ${unit}`],
    [t("Régua"), format === "bbmodel" ? t("1 unidade = 1 bloco") : t("1 unidade")],
    [t("Malhas"), formatNumber(stats.meshes)],
    [t("Cubos"), formatNumber(stats.cubes)],
    [t("Ossos"), formatNumber(stats.bones)],
    [t("Triângulos"), formatNumber(stats.triangles)],
    [t("Texturas"), formatNumber(textures.length)],
    [t("Animações"), formatNumber(clips.length)]
  ];
  container.innerHTML = rows.map(([label, value]) => `
    <div class="viewer-info-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>
  `).join("");
}

function updateToolbar() {
  if (!active) return;
  const set = (id, enabled, pressed) => {
    const element = document.querySelector(id);
    if (!element) return;
    element.disabled = !enabled;
    element.classList.toggle("active", Boolean(pressed));
  };
  const hasModel = Boolean(active.modelRoot);
  set("#viewer-export", hasModel);
  set("#viewer-shot", hasModel);
  set("#viewer-compare", hasModel);
  set("#viewer-turntable-open", hasModel);
  set("#viewer-fit", hasModel);
  set("#viewer-grid", hasModel, active.gridVisible);
  set("#viewer-ruler", hasModel, active.rulerVisible);
  set("#viewer-wireframe", hasModel, active.wireframe);
  set("#viewer-textures", hasModel, active.textures);
  set("#viewer-transparent", hasModel, active.transparentShots);
  set("#viewer-rotate", hasModel, active.autoRotate);
  set("#viewer-reset", hasModel);
}

function updateAnimationControls() {
  const card = document.querySelector("#viewer-anim-card");
  const count = document.querySelector("#viewer-anim-count");
  const list = document.querySelector("#viewer-animations");
  const play = document.querySelector("#viewer-play");
  const scrub = document.querySelector("#viewer-scrub");
  const speed = document.querySelector("#viewer-speed");
  if (!card || !count || !list) return;
  const clips = active?.clips ?? [];
  card.hidden = clips.length === 0;
  count.textContent = String(clips.length);
  list.innerHTML = clips.map((clip, index) => `
    <button class="viewer-anim ${index === active?.currentIndex ? "active" : ""}" data-viewer-action="anim" data-index="${index}">
      <span>${escapeHtml(clip.name || t("Animação {index}", { index: index + 1 }))}</span>
      <small>${formatDimension(clip.duration)} s</small>
    </button>
  `).join("");
  if (play) {
    play.disabled = !active?.action;
    play.innerHTML = active?.playing ? `${viewerIcon.pause} ${t("Pausar")}` : `${viewerIcon.play} ${t("Reproduzir")}`;
  }
  if (scrub) scrub.disabled = !active?.action;
  if (speed) speed.disabled = !active?.action;
  if (scrub && active?.action) {
    const duration = active.action.getClip().duration || 1;
    scrub.value = String(Math.round((active.action.time / duration) * 1000));
  }
  const clip = active?.clips?.[active?.currentIndex];
  if (clip) renderTimeline(clip);
  else clearTimeline();
}

function renderTimeline(clip) {
  const timeline = document.querySelector("#viewer-timeline");
  const track = document.querySelector("#viewer-timeline-track");
  const current = document.querySelector("#viewer-timeline-current");
  const duration = document.querySelector("#viewer-timeline-duration");
  if (!timeline || !track) return;
  const total = Math.max(Number(clip?.duration) || 0, 0.001);
  const frames = collectKeyframes(clip, 240);
  track.innerHTML = frames.map((time) => `
    <span class="viewer-timeline-marker" style="left:${(time / total) * 100}%"></span>
  `).join("");
  if (duration) duration.textContent = formatTimelineTime(total);
  if (current) current.textContent = formatTimelineTime(0);
  timeline.style.setProperty("--timeline-progress", "0%");
  updateTimelinePlayhead();
}

function clearTimeline() {
  const timeline = document.querySelector("#viewer-timeline");
  const track = document.querySelector("#viewer-timeline-track");
  const current = document.querySelector("#viewer-timeline-current");
  const duration = document.querySelector("#viewer-timeline-duration");
  if (track) track.innerHTML = "";
  if (current) current.textContent = formatTimelineTime(0);
  if (duration) duration.textContent = formatTimelineTime(0);
  if (timeline) timeline.style.setProperty("--timeline-progress", "0%");
}

function updateTimelinePlayhead() {
  const timeline = document.querySelector("#viewer-timeline");
  if (!timeline || !active?.action) return;
  const total = active.action.getClip().duration || 0;
  const ratio = total > 0 ? Math.min(1, Math.max(0, active.action.time / total)) : 0;
  timeline.style.setProperty("--timeline-progress", `${ratio * 100}%`);
  const current = document.querySelector("#viewer-timeline-current");
  if (current) current.textContent = formatTimelineTime(active.action.time);
  const scrub = document.querySelector("#viewer-scrub");
  if (scrub && document.activeElement !== scrub) scrub.value = String(Math.round(ratio * 1000));
}

function updateEmpty() {
  const empty = document.querySelector("#viewer-empty");
  if (empty) empty.hidden = Boolean(active?.modelRoot);
}

function updateAll() {
  if (!active) return;
  renderInfo(active.stats, active.format, active.file, active.texturesInfo, active.clips);
  renderValidation(validateModel({
    format: active.format,
    stats: active.stats,
    animations: active.clips.map((clip) => clip.name),
    textures: active.texturesInfo,
    loaderWarnings: active.loaderWarnings
  }));
  updateAnimationControls();
  renderBones();
  renderComparison();
  updateRulerLabel();
  updateToolbar();
  updateEmpty();
}

function allModelRoots() {
  return [active?.modelRoot, active?.comparison?.root].filter(Boolean);
}

function applyTextures(enabled) {
  if (!active) return;
  active.textures = Boolean(enabled);
  for (const root of allModelRoots()) {
    root.traverse((object) => {
      if (!object.isMesh || !object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material.userData.orbeMap === undefined) material.userData.orbeMap = material.map ?? null;
        material.map = enabled ? material.userData.orbeMap : null;
        material.needsUpdate = true;
      }
    });
  }
  updateToolbar();
}

function applyWireframe(enabled) {
  if (!active) return;
  active.wireframe = Boolean(enabled);
  for (const root of allModelRoots()) {
    root.traverse((object) => {
      if (!object.isMesh || !object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) material.wireframe = active.wireframe;
    });
  }
  updateToolbar();
}

function applyGrid(enabled) {
  if (!active) return;
  active.gridVisible = Boolean(enabled);
  if (active.grid) active.grid.visible = active.gridVisible;
  updateToolbar();
}

function applyRuler(enabled) {
  if (!active) return;
  active.rulerVisible = Boolean(enabled);
  if (active.rulerVisible && !active.ruler) createRuler();
  if (active.ruler) active.ruler.visible = active.rulerVisible;
  updateRulerLabel();
  updateToolbar();
}

function updateRulerLabel() {
  const label = document.querySelector("#viewer-scale");
  if (!label) return;
  if (!active?.rulerVisible || !active.modelRoot) {
    label.hidden = true;
    return;
  }
  label.hidden = false;
  label.textContent = active.format === "bbmodel"
    ? t("Régua Minecraft · 1 unidade = 1 bloco")
    : t("Régua Minecraft · 1 unidade");
}

function applyAutoRotate(enabled) {
  if (!active) return;
  active.autoRotate = Boolean(enabled);
  if (active.controls) active.controls.autoRotate = active.autoRotate;
  updateToolbar();
}

function sceneBounds() {
  if (!active?.modelRoot) return null;
  const box = new active.THREE.Box3();
  for (const root of allModelRoots()) box.expandByObject(root);
  return box.isEmpty() ? null : box;
}

function fitView() {
  if (!active?.modelRoot) return;
  const { THREE, camera, controls, renderer } = active;
  const box = sceneBounds();
  if (!box) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, 0.25);
  camera.near = Math.max(radius / 500, 0.001);
  camera.far = Math.max(radius * 500, 500);
  camera.position.copy(center).add(new THREE.Vector3(radius * 2.1, radius * 1.5, radius * 2.1));
  camera.updateProjectionMatrix();
  controls.target.copy(center);
  controls.update();
  if (active.grid) {
    active.grid.position.y = box.min.y;
  }
  renderer.render(active.scene, camera);
}

function createGrid() {
  if (!active) return;
  const { THREE, scene } = active;
  if (active.grid) {
    scene.remove(active.grid);
    disposeObject(active.grid);
    disposeMaterial(active.grid.material);
  }
  const light = document.documentElement.dataset.theme === "light";
  const box = sceneBounds();
  const size = box ? Math.max(box.getSize(new THREE.Vector3()).x, box.getSize(new THREE.Vector3()).z, 8) : 64;
  const gridSize = Math.min(512, Math.max(16, Math.ceil((size * 1.6) / 16) * 16));
  const divisions = Math.min(256, Math.max(16, Math.round(gridSize)));
  const grid = new THREE.GridHelper(gridSize, divisions, light ? 0xc9c0b2 : 0x4a5058, light ? 0xdcd5c8 : 0x2a2f35);
  grid.material.transparent = true;
  grid.material.opacity = light ? 0.55 : 0.45;
  grid.position.y = box ? box.min.y : 0;
  grid.visible = active.gridVisible;
  scene.add(grid);
  active.grid = grid;
}

function rulerLabelSprite(text, scale) {
  const { THREE } = active;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const light = document.documentElement.dataset.theme === "light";
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = "600 30px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineWidth = 5;
  context.strokeStyle = light ? "rgba(244, 241, 234, 0.92)" : "rgba(11, 13, 16, 0.82)";
  context.strokeText(text, 64, 33);
  context.fillStyle = light ? "#6b5b45" : "#f0d7a6";
  context.fillText(text, 64, 33);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(scale * 2, scale, 1);
  return sprite;
}

function createRuler() {
  if (!active) return;
  const { THREE, scene } = active;
  if (active.ruler) {
    scene.remove(active.ruler);
    disposeObject(active.ruler);
    active.ruler = null;
  }
  const box = sceneBounds();
  if (!box) return;
  const size = box.getSize(new THREE.Vector3());
  const xTicks = rulerTicks(box.min.x, box.max.x);
  const zTicks = rulerTicks(box.min.z, box.max.z);
  const y = box.min.y + 0.01;
  const offset = Math.max(Math.max(size.x, size.z) * 0.08, 0.05);
  const zLine = box.min.z - offset;
  const xLine = box.min.x - offset;
  const positions = [];
  const pushLine = (x1, y1, z1, x2, y2, z2) => positions.push(x1, y1, z1, x2, y2, z2);
  pushLine(box.min.x, y, zLine, box.max.x, y, zLine);
  pushLine(xLine, y, box.min.z, xLine, y, box.max.z);
  for (const tick of xTicks) {
    const length = tick.major ? offset * 1.1 : offset * 0.55;
    pushLine(tick.value, y, zLine, tick.value, y, zLine - length);
  }
  for (const tick of zTicks) {
    const length = tick.major ? offset * 1.1 : offset * 0.55;
    pushLine(xLine, y, tick.value, xLine - length, y, tick.value);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const light = document.documentElement.dataset.theme === "light";
  const material = new THREE.LineBasicMaterial({
    color: light ? 0x8a6a3f : 0xe3b566,
    transparent: true,
    opacity: 0.9
  });
  const group = new THREE.Group();
  group.add(new THREE.LineSegments(geometry, material));
  const labelScale = Math.max(Math.max(size.x, size.z) / 16, 0.05);
  const addLabels = (ticks, place) => {
    const majors = ticks.filter((tick) => tick.major);
    const stride = Math.max(1, Math.ceil(majors.length / 8));
    for (let index = 0; index < majors.length; index += stride) {
      const tick = majors[index];
      const sprite = rulerLabelSprite(String(Math.round(tick.value)), labelScale);
      if (!sprite) continue;
      place(sprite, tick.value);
      group.add(sprite);
    }
  };
  addLabels(xTicks, (sprite, value) => {
    sprite.position.set(value, y + labelScale * 0.65, zLine - offset * 0.8);
  });
  addLabels(zTicks, (sprite, value) => {
    sprite.position.set(xLine - offset * 0.8, y + labelScale * 0.65, value);
  });
  group.visible = active.rulerVisible;
  scene.add(group);
  active.ruler = group;
}

function applyViewerTheme() {
  if (!active) return;
  const light = document.documentElement.dataset.theme === "light";
  active.renderer.setClearColor(light ? 0xf4f1ea : 0x0b0d10, 1);
  createGrid();
  createRuler();
}

function syncComparisonAnimation(index, autoplay = true) {
  const comparison = active?.comparison;
  if (!comparison?.mixer) return;
  comparison.mixer.stopAllAction();
  const clip = comparison.clips[index]
    ?? comparison.clips.find((item) => item.name === active?.clips[index]?.name);
  if (!clip) {
    comparison.action = null;
    comparison.currentIndex = -1;
    comparison.playing = false;
    return;
  }
  const action = comparison.mixer.clipAction(clip);
  action.reset();
  action.setLoop(active.THREE.LoopRepeat, Infinity);
  action.clampWhenFinished = false;
  action.timeScale = Number(document.querySelector("#viewer-speed")?.value) || 1;
  action.play();
  action.paused = !autoplay;
  comparison.action = action;
  comparison.currentIndex = index;
  comparison.playing = Boolean(autoplay);
}

function selectAnimation(index, { autoplay = true } = {}) {
  if (!active || !active.mixer) return;
  const clip = active.clips[index];
  if (!clip) return;
  active.mixer.stopAllAction();
  const action = active.mixer.clipAction(clip);
  action.reset();
  action.setLoop(active.THREE.LoopRepeat, Infinity);
  action.clampWhenFinished = false;
  action.timeScale = Number(document.querySelector("#viewer-speed")?.value) || 1;
  action.play();
  action.paused = !autoplay;
  active.action = action;
  active.currentIndex = index;
  active.playing = Boolean(autoplay);
  syncComparisonAnimation(index, autoplay);
  updateAnimationControls();
}

function togglePlay() {
  if (!active?.action) return;
  active.playing = !active.playing;
  active.action.paused = !active.playing;
  if (active.playing) active.action.play();
  if (active.comparison?.action) {
    active.comparison.playing = active.playing;
    active.comparison.action.paused = !active.playing;
    if (active.playing) active.comparison.action.play();
  }
  updateAnimationControls();
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function captureThumbnail() {
  if (!active?.renderer || !active.modelRoot) return "";
  try {
    active.renderer.render(active.scene, active.camera);
    const source = active.renderer.domElement;
    const canvas = document.createElement("canvas");
    canvas.width = THUMB_WIDTH;
    canvas.height = THUMB_HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) return "";
    context.fillStyle = document.documentElement.dataset.theme === "light" ? "#f4f1ea" : "#0b0d10";
    context.fillRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT);
    const ratio = Math.min(THUMB_WIDTH / source.width, THUMB_HEIGHT / source.height);
    const width = source.width * ratio;
    const height = source.height * ratio;
    context.drawImage(source, (THUMB_WIDTH - width) / 2, (THUMB_HEIGHT - height) / 2, width, height);
    return canvas.toDataURL("image/jpeg", 0.72);
  } catch {
    return "";
  }
}

function screenshot() {
  if (!active?.renderer || !active.modelRoot) return;
  const transparent = Boolean(active.transparentShots);
  const gridVisible = active.grid?.visible;
  const rulerVisible = active.ruler?.visible;
  const clearColor = active.renderer.getClearColor(new active.THREE.Color());
  const clearAlpha = active.renderer.getClearAlpha();
  const restore = () => {
    if (active.grid) active.grid.visible = gridVisible;
    if (active.ruler) active.ruler.visible = rulerVisible;
    active.renderer.setClearColor(clearColor, clearAlpha);
  };
  try {
    if (transparent) {
      if (active.grid) active.grid.visible = false;
      if (active.ruler) active.ruler.visible = false;
      active.renderer.setClearColor(0x000000, 0);
    }
    active.renderer.render(active.scene, active.camera);
    active.renderer.domElement.toBlob((blob) => {
      restore();
      if (!blob) {
        notify(t("Não consegui gerar a captura."), true);
        return;
      }
      downloadBlob(blob, `${baseName(active.file.name)}${transparent ? "-transparente" : ""}.png`);
      notify(transparent ? t("Captura PNG transparente salva.") : t("Captura salva."));
    }, "image/png");
  } catch {
    restore();
    notify(t("Não consegui gerar a captura."), true);
  }
}

async function exportGlb() {
  if (!active?.modelRoot) return;
  const previousTextures = active.textures;
  setBusy(true);
  setStatus(t("Exportando GLB…"));
  try {
    applyTextures(true);
    const exporter = new active.mod.GLTFExporter();
    const result = await exporter.parseAsync(active.modelRoot, {
      binary: true,
      animations: active.clips,
      onlyVisible: false
    });
    downloadBlob(new Blob([result], { type: "model/gltf-binary" }), `${baseName(active.file.name)}.glb`);
    notify(t("GLB exportado."));
  } catch {
    notify(t("Não consegui exportar o GLB."), true);
  } finally {
    applyTextures(previousTextures);
    setBusy(false);
    setStatus("");
  }
}

function setTurntableProgress(ratio, message = "") {
  const fill = document.querySelector("#viewer-turntable-fill");
  const status = document.querySelector("#viewer-turntable-status");
  if (fill) fill.style.width = `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`;
  if (status && message) status.textContent = message;
}

function setTurntableBusy(busy) {
  const dialog = document.querySelector("#viewer-turntable");
  if (!dialog) return;
  dialog.classList.toggle("is-busy", Boolean(busy));
  for (const element of dialog.querySelectorAll("select, [data-viewer-action='turntable-start'], [data-viewer-action='turntable-close']")) {
    element.disabled = Boolean(busy);
  }
  if (busy) {
    const progress = document.querySelector("#viewer-turntable-progress");
    if (progress) progress.hidden = false;
  }
}

function openTurntableDialog() {
  const dialog = document.querySelector("#viewer-turntable");
  if (!dialog || !active?.modelRoot) return;
  const progress = document.querySelector("#viewer-turntable-progress");
  if (progress) progress.hidden = true;
  setTurntableProgress(0, t("Preparando…"));
  if (!dialog.open) dialog.showModal();
}

function beginTurntable(size) {
  if (!active?.modelRoot) return null;
  const box = sceneBounds();
  if (!box) return null;
  const center = box.getCenter(new active.THREE.Vector3());
  const radius = Math.max(box.getSize(new active.THREE.Vector3()).length() / 2, 0.25);
  const saved = {
    position: active.camera.position.clone(),
    target: active.controls.target.clone(),
    aspect: active.camera.aspect,
    enabled: active.controls.enabled,
    autoRotate: active.controls.autoRotate
  };
  const oldSize = active.renderer.getSize(new active.THREE.Vector2());
  active.capturing = true;
  active.controls.enabled = false;
  active.controls.autoRotate = false;
  active.renderer.setSize(size, size, false);
  active.camera.aspect = 1;
  active.camera.updateProjectionMatrix();
  if (active.mixer) active.mixer.setTime(0);
  if (active.comparison?.mixer) active.comparison.mixer.setTime(0);
  return {
    center,
    distance: radius * 2.7,
    elevation: radius * 0.9,
    saved,
    oldSize,
    lastElapsed: 0
  };
}

function renderTurntableFrame(state, elapsed, duration) {
  const angle = (elapsed / Math.max(duration, 0.001)) * Math.PI * 2;
  active.camera.position.set(
    state.center.x + Math.cos(angle) * state.distance,
    state.center.y + state.elevation,
    state.center.z + Math.sin(angle) * state.distance
  );
  active.camera.lookAt(state.center);
  active.controls.target.copy(state.center);
  const delta = Math.max(0, elapsed - state.lastElapsed);
  state.lastElapsed = elapsed;
  if (active.mixer) active.mixer.update(delta);
  if (active.comparison?.mixer) active.comparison.mixer.update(delta);
  active.renderer.render(active.scene, active.camera);
}

function endTurntable(state) {
  active.capturing = false;
  active.controls.enabled = state.saved.enabled;
  active.controls.autoRotate = state.saved.autoRotate;
  active.camera.position.copy(state.saved.position);
  active.camera.aspect = state.saved.aspect;
  active.camera.updateProjectionMatrix();
  active.controls.target.copy(state.saved.target);
  active.renderer.setSize(state.oldSize.x, state.oldSize.y, false);
  active.controls.update();
  active.renderer.render(active.scene, active.camera);
}

async function recordTurntableWebm(state, duration) {
  const canvas = active.renderer.domElement;
  if (!canvas.captureStream || typeof MediaRecorder === "undefined") {
    throw new Error(t("WebM não é suportado neste navegador."));
  }
  const stream = canvas.captureStream(TURNTABLE_FPS);
  const mimeTypes = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
  const recorder = new MediaRecorder(stream, mimeType
    ? { mimeType, videoBitsPerSecond: 8_000_000 }
    : undefined);
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    recorder.ondataavailable = (event) => {
      if (event.data?.size) chunks.push(event.data);
    };
    recorder.onstop = () => resolve();
    recorder.onerror = (event) => reject(event.error ?? new Error("MediaRecorder"));
  });
  recorder.start(250);
  const start = performance.now();
  await new Promise((resolve) => {
    const frame = (now) => {
      const elapsed = Math.min((now - start) / 1000, duration);
      renderTurntableFrame(state, elapsed, duration);
      setTurntableProgress(elapsed / duration, t("Gravando… {percent}%", {
        percent: Math.round((elapsed / duration) * 100)
      }));
      if (elapsed < duration) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });
  recorder.stop();
  await done;
  stream.getTracks().forEach((track) => track.stop());
  if (!chunks.length) throw new Error(t("Não consegui gerar o turntable."));
  return new Blob(chunks, { type: "video/webm" });
}

async function recordTurntableGif(state, duration, size) {
  const frames = turntableFrameCount(duration, GIF_FPS);
  const gif = new active.mod.GIFEncoder();
  const capture = document.createElement("canvas");
  capture.width = size;
  capture.height = size;
  const context = capture.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error(t("Não consegui gerar o turntable."));
  for (let index = 0; index < frames; index += 1) {
    const elapsed = (duration * index) / frames;
    renderTurntableFrame(state, elapsed, duration);
    context.drawImage(active.renderer.domElement, 0, 0, size, size);
    const image = context.getImageData(0, 0, size, size);
    const palette = active.mod.quantize(image.data, 256);
    const indexed = active.mod.applyPalette(image.data, palette);
    gif.writeFrame(indexed, size, size, {
      palette,
      delay: Math.round(1000 / GIF_FPS)
    });
    setTurntableProgress((index + 1) / frames, t("Codificando GIF… {percent}%", {
      percent: Math.round(((index + 1) / frames) * 100)
    }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: "image/gif" });
}

async function runTurntable() {
  if (!active?.modelRoot || active.capturing) return;
  const dialog = document.querySelector("#viewer-turntable");
  const format = document.querySelector("#viewer-turntable-format")?.value === "gif" ? "gif" : "webm";
  const duration = Math.max(1, Math.min(15, Number(document.querySelector("#viewer-turntable-duration")?.value) || 5));
  let size = Math.max(240, Math.min(1080, Number(document.querySelector("#viewer-turntable-size")?.value) || 540));
  if (format === "gif") size = Math.min(size, GIF_MAX_SIZE);
  setTurntableBusy(true);
  setTurntableProgress(0, t("Preparando…"));
  const state = beginTurntable(size);
  try {
    if (!state) throw new Error(t("Nenhum modelo aberto."));
    const blob = format === "gif"
      ? await recordTurntableGif(state, duration, size)
      : await recordTurntableWebm(state, duration);
    downloadBlob(blob, `${baseName(active.file.name)}-turntable.${format === "gif" ? "gif" : "webm"}`);
    setTurntableProgress(1, t("Turntable salvo."));
    notify(t("Turntable salvo."));
    setTimeout(() => {
      if (dialog?.open) dialog.close();
    }, 600);
  } catch (error) {
    console.error("[viewer] turntable:", error);
    notify(`${t("Não consegui gerar o turntable.")} ${error?.message ? `— ${error.message}` : ""}`.trim(), true);
  } finally {
    if (state) endTurntable(state);
    setTurntableBusy(false);
  }
}

function countStats(root, documentData, format, skeleton = null) {
  const stats = {
    meshes: 0,
    skinnedMeshes: 0,
    bones: 0,
    triangles: 0,
    vertices: 0,
    materials: 0,
    cubes: 0,
    size: { x: 0, y: 0, z: 0 }
  };
  const materials = new Set();
  const bones = new Set();
  root.traverse((object) => {
    if (object.isBone) bones.add(object);
    if (!object.isMesh) return;
    stats.meshes += 1;
    if (object.isSkinnedMesh) stats.skinnedMeshes += 1;
    const geometry = object.geometry;
    if (geometry) {
      const position = geometry.attributes?.position;
      if (position) stats.vertices += position.count;
      if (geometry.index) stats.triangles += geometry.index.count / 3;
      else if (position) stats.triangles += position.count / 3;
    }
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) {
      if (!material) continue;
      materials.add(material);
      if (material.userData.orbeMap === undefined) material.userData.orbeMap = material.map ?? null;
    }
  });
  if (documentData?.elements) {
    stats.cubes = documentData.elements.filter((element) => element?.type === "cube").length;
  }
  stats.bones = bones.size || skeleton?.bones?.length || 0;
  stats.materials = materials.size;
  stats.triangles = Math.round(stats.triangles);
  return stats;
}

function collectTextures(root, documentData) {
  const found = new Map();
  root.traverse((object) => {
    if (!object.isMesh || !object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) {
        if (!value || !value.isTexture) continue;
        const key = value.uuid || `${value.image?.width}x${value.image?.height}`;
        if (found.has(key)) continue;
        found.set(key, {
          width: Number(value.image?.width) || 0,
          height: Number(value.image?.height) || 0,
          name: value.name || ""
        });
      }
    }
  });
  if (!found.size && documentData?.textures) {
    for (const texture of documentData.textures) {
      const width = Number(texture?.width) || 0;
      const height = Number(texture?.height) || 0;
      if (width > 0 && height > 0) found.set(`${width}x${height}`, { width, height, name: texture.name || "" });
    }
  }
  return [...found.values()];
}

function collectBoneEntries(root, boneMap = null) {
  const entries = [];
  if (boneMap instanceof Map && boneMap.size) {
    const idByBone = new Map();
    for (const [id, bone] of boneMap) idByBone.set(bone, id);
    for (const [id, bone] of boneMap) {
      entries.push({
        id: String(id),
        name: String(bone?.name || id),
        parentId: bone?.parent?.isBone ? idByBone.get(bone.parent) ?? null : null,
        object: bone
      });
    }
    return entries;
  }
  root?.traverse?.((object) => {
    if (!object.isBone) return;
    entries.push({
      id: object.uuid,
      name: object.name || t("Bone {index}", { index: entries.length + 1 }),
      parentId: object.parent?.isBone ? object.parent.uuid : null,
      object
    });
  });
  return entries;
}

async function parseModelFiles(files, preferredName = "") {
  const list = Array.from(files ?? []).filter((file) => file && typeof file.name === "string");
  const main = list.find((file) => preferredName && file.name === preferredName && modelKind(file.name))
    ?? list.find((file) => modelKind(file.name));
  if (!main) throw new Error(t("Formato não suportado. Use .bbmodel, .glb ou .gltf."));
  const format = modelKind(main.name);
  const objectUrls = [];
  try {
    let root;
    let clips = [];
    let loaderWarnings = [];
    let documentData = null;
    let skeleton = null;
    let boneMap = null;
    if (format === "bbmodel") {
      const text = await main.text();
      const loader = new active.mod.BBModelLoader(undefined, {
        unitScale: 1 / 16,
        animationSampleRate: "snapping"
      });
      const model = await loader.parseAsync(text, "");
      root = model.scene;
      clips = model.animations ?? [];
      loaderWarnings = model.warnings ?? [];
      documentData = model.document ?? null;
      skeleton = model.skeleton ?? null;
      boneMap = model.bones ?? null;
    } else {
      const manager = new active.THREE.LoadingManager();
      const byName = new Map();
      for (const file of list) {
        if (file === main) continue;
        const url = URL.createObjectURL(file);
        objectUrls.push(url);
        byName.set(file.name, url);
      }
      manager.setURLModifier((url) => {
        if (!url || url.startsWith("data:") || url.startsWith("blob:")) return url;
        const clean = decodeURIComponent(url.split("?")[0].split("#")[0]);
        const name = clean.split("/").pop();
        return byName.get(name) ?? byName.get(clean) ?? url;
      });
      const loader = new active.mod.GLTFLoader(manager);
      const data = format === "glb" ? await main.arrayBuffer() : await main.text();
      const gltf = await loader.parseAsync(data, "");
      root = gltf.scene;
      clips = gltf.animations ?? [];
    }
    if (!root) throw new Error(t("O modelo está vazio."));
    return { list, main, format, root, clips, loaderWarnings, documentData, skeleton, boneMap };
  } finally {
    for (const url of objectUrls) URL.revokeObjectURL(url);
  }
}

function removeComparison() {
  if (!active?.comparison) return;
  const comparison = active.comparison;
  active.scene.remove(comparison.root);
  comparison.mixer?.stopAllAction?.();
  disposeObject(comparison.root);
  active.comparison = null;
}

function removePrimary() {
  if (!active?.modelRoot) return;
  active.scene.remove(active.modelRoot);
  disposeObject(active.modelRoot);
  active.modelRoot = null;
  active.mixer = null;
  active.action = null;
  active.clips = [];
  active.currentIndex = -1;
  active.playing = false;
  active.format = "";
  active.file = null;
  active.stats = { meshes: 0, bones: 0, triangles: 0, vertices: 0, materials: 0, cubes: 0, size: { x: 0, y: 0, z: 0 } };
  active.texturesInfo = [];
  active.loaderWarnings = [];
  active.documentData = null;
  active.skeleton = null;
  active.bones = [];
  active.boneObjects = new Map();
  active.boneTree = [];
  if (active.ruler) {
    active.scene.remove(active.ruler);
    disposeObject(active.ruler);
    active.ruler = null;
  }
  updateEmpty();
}

function applyPrimaryModel(parsed) {
  if (!active) return;
  const { THREE } = active;
  removeComparison();
  removePrimary();
  active.scene.add(parsed.root);
  active.modelRoot = parsed.root;
  active.format = parsed.format;
  active.file = parsed.main;
  active.clips = parsed.clips;
  active.loaderWarnings = parsed.loaderWarnings;
  active.documentData = parsed.documentData;
  active.skeleton = parsed.skeleton;
  active.bones = collectBoneEntries(parsed.root, parsed.boneMap);
  active.boneObjects = new Map(active.bones.map((bone) => [bone.id, bone.object]));
  active.boneTree = buildBoneTree(active.bones);
  active.stats = countStats(parsed.root, parsed.documentData, parsed.format, parsed.skeleton);
  active.stats.bones = active.bones.length || active.stats.bones;
  const box = new THREE.Box3().setFromObject(parsed.root);
  const size = box.getSize(new THREE.Vector3());
  active.stats.size = { x: size.x, y: size.y, z: size.z };
  active.texturesInfo = collectTextures(parsed.root, parsed.documentData);
  active.mixer = new THREE.AnimationMixer(parsed.root);
  active.currentIndex = -1;
  active.action = null;
  active.playing = false;
  active.textures = true;
  active.wireframe = false;
  active.gridVisible = true;
  active.autoRotate = false;
  if (active.controls) {
    active.controls.autoRotate = false;
    active.controls.autoRotateSpeed = 1.2;
  }
  applyTextures(true);
  applyWireframe(false);
  createGrid();
  createRuler();
  applyGrid(true);
  applyAutoRotate(false);
  fitView();
  if (active.clips.length) selectAnimation(0, { autoplay: true });
  updateAll();
  setStatus(t("Modelo carregado."), "ok");
  const thumbnail = captureThumbnail();
  saveRecent({
    name: parsed.main.name,
    size: parsed.main.size,
    format: parsed.format,
    files: parsed.list.map((file) => ({ name: file.name, type: file.type, blob: file })),
    thumbnail
  });
}

function applyComparisonModel(parsed) {
  if (!active?.modelRoot) return;
  const { THREE } = active;
  removeComparison();
  const root = parsed.root;
  const primaryBox = new THREE.Box3().setFromObject(active.modelRoot);
  const comparisonBox = new THREE.Box3().setFromObject(root);
  if (!primaryBox.isEmpty() && !comparisonBox.isEmpty()) {
    const primarySize = primaryBox.getSize(new THREE.Vector3());
    const primaryCenter = primaryBox.getCenter(new THREE.Vector3());
    const comparisonCenter = comparisonBox.getCenter(new THREE.Vector3());
    const gap = Math.max(primarySize.x * 0.18, 0.5);
    root.position.x += primaryBox.max.x + gap - comparisonBox.min.x;
    root.position.y += primaryBox.min.y - comparisonBox.min.y;
    root.position.z += primaryCenter.z - comparisonCenter.z;
  }
  active.scene.add(root);
  const bones = collectBoneEntries(root, parsed.boneMap);
  const stats = countStats(root, parsed.documentData, parsed.format, parsed.skeleton);
  stats.bones = bones.length || stats.bones;
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  stats.size = { x: size.x, y: size.y, z: size.z };
  const mixer = new THREE.AnimationMixer(root);
  active.comparison = {
    root,
    file: parsed.main,
    format: parsed.format,
    stats,
    clips: parsed.clips,
    mixer,
    action: null,
    currentIndex: -1,
    playing: false,
    bones,
    texturesInfo: collectTextures(root, parsed.documentData),
    loaderWarnings: parsed.loaderWarnings
  };
  applyTextures(active.textures);
  applyWireframe(active.wireframe);
  createGrid();
  createRuler();
  fitView();
  if (active.currentIndex >= 0) syncComparisonAnimation(active.currentIndex, active.playing);
  updateAll();
}

async function loadModelFiles(files, preferredName = "") {
  if (!active) return;
  const session = active;
  setBusy(true);
  setStatus(t("Carregando modelo…"));
  try {
    const parsed = await parseModelFiles(files, preferredName);
    if (active !== session) {
      disposeObject(parsed.root);
      return;
    }
    applyPrimaryModel(parsed);
    currentFiles = parsed.list;
    currentName = parsed.main.name;
  } catch (error) {
    console.error("[viewer] falha ao carregar modelo:", error);
    if (active === session) {
      notify(`${t("Não consegui abrir o modelo.")} ${error?.message ? `— ${error.message}` : ""}`.trim(), true);
      setStatus(t("Não consegui abrir o modelo."), "error");
    }
  } finally {
    if (active === session) setBusy(false);
  }
}

async function loadComparisonFiles(files, preferredName = "") {
  if (!active?.modelRoot) {
    notify(t("Abra um modelo antes de comparar."), true);
    return;
  }
  const session = active;
  setBusy(true);
  setStatus(t("Carregando comparação…"));
  try {
    const parsed = await parseModelFiles(files, preferredName);
    if (active !== session) {
      disposeObject(parsed.root);
      return;
    }
    applyComparisonModel(parsed);
    setStatus(t("Comparação carregada."), "ok");
    notify(t("Modelo de comparação carregado."));
  } catch (error) {
    console.error("[viewer] falha ao carregar comparação:", error);
    if (active === session) {
      notify(`${t("Não consegui abrir o modelo.")} ${error?.message ? `— ${error.message}` : ""}`.trim(), true);
      setStatus(t("Não consegui abrir o modelo."), "error");
    }
  } finally {
    if (active === session) setBusy(false);
  }
}

async function loadRecent(id) {
  const record = recentsCache.find((item) => item.id === id);
  if (!record) return;
  const files = recentFiles(record);
  if (!files.length) {
    notify(t("Não consegui abrir o modelo."), true);
    return;
  }
  await loadModelFiles(files, record.name);
}

function onClick(event) {
  const target = event.target.closest("[data-viewer-action]");
  if (!target) return;
  const action = target.dataset.viewerAction;
  if (!action) return;
  event.preventDefault();
  if (action === "open") {
    document.querySelector("#viewer-file")?.click();
    return;
  }
  if (action === "compare") {
    document.querySelector("#viewer-compare-file")?.click();
    return;
  }
  if (action === "compare-remove") {
    removeComparison();
    createGrid();
    createRuler();
    fitView();
    updateAll();
    setStatus(t("Comparação removida."));
    return;
  }
  if (action === "turntable") {
    openTurntableDialog();
    return;
  }
  if (action === "turntable-close") {
    document.querySelector("#viewer-turntable")?.close();
    return;
  }
  if (action === "turntable-start") {
    runTurntable();
    return;
  }
  if (action === "export") {
    exportGlb();
    return;
  }
  if (action === "shot") {
    screenshot();
    return;
  }
  if (action === "fit") {
    fitView();
    return;
  }
  if (action === "grid") {
    applyGrid(!active?.gridVisible);
    return;
  }
  if (action === "ruler") {
    applyRuler(!active?.rulerVisible);
    return;
  }
  if (action === "wireframe") {
    applyWireframe(!active?.wireframe);
    return;
  }
  if (action === "textures") {
    applyTextures(!active?.textures);
    return;
  }
  if (action === "transparent") {
    if (!active) return;
    active.transparentShots = !active.transparentShots;
    updateToolbar();
    return;
  }
  if (action === "bone") {
    focusBone(target.dataset.bone);
    return;
  }
  if (action === "rotate") {
    applyAutoRotate(!active?.autoRotate);
    return;
  }
  if (action === "reset") {
    applyGrid(true);
    applyWireframe(false);
    applyTextures(true);
    applyAutoRotate(false);
    fitView();
    return;
  }
  if (action === "play") {
    togglePlay();
    return;
  }
  if (action === "anim") {
    selectAnimation(Number(target.dataset.index), { autoplay: true });
    return;
  }
  if (action === "recent") {
    loadRecent(target.dataset.recent);
    return;
  }
  if (action === "recent-delete") {
    deleteRecent(target.dataset.recent);
    return;
  }
  if (action === "clear-recents") {
    clearRecents();
  }
}

function onDrop(event) {
  event.preventDefault();
  const root = document.querySelector(".viewer-page");
  root?.classList.remove("dragging");
  const files = event.dataTransfer?.files;
  if (files?.length) loadModelFiles(files);
}

function onDragOver(event) {
  event.preventDefault();
  document.querySelector(".viewer-page")?.classList.add("dragging");
}

function onDragLeave(event) {
  if (event.relatedTarget && document.querySelector(".viewer-page")?.contains(event.relatedTarget)) return;
  document.querySelector(".viewer-page")?.classList.remove("dragging");
}

export async function mountViewer({ toast } = {}) {
  toastFn = toast;
  const root = document.querySelector(".viewer-page");
  if (!root) return;
  disposeViewer();
  const token = generation;
  const canvas = document.querySelector("#viewer-canvas");
  const stage = document.querySelector("#viewer-stage");
  if (!canvas || !stage) return;
  try {
    const mod = await loadBundle();
    if (token !== generation) return;
    const { THREE } = mod;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(document.documentElement.dataset.theme === "light" ? 0xf4f1ea : 0x0b0d10, 1);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 5000);
    const controls = new mod.OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controls.minDistance = 0.01;
    controls.maxDistance = 100000;
    controls.autoRotateSpeed = 1.2;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f45, 2.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(6, 10, 8);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.8);
    fill.position.set(-7, 4, -6);
    scene.add(fill);
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));

    const controller = new AbortController();
    const resize = () => {
      const width = Math.max(stage.clientWidth, 1);
      const height = Math.max(stage.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    resize();

    active = {
      token,
      mod,
      THREE,
      renderer,
      scene,
      camera,
      controls,
      controller,
      observer,
      root,
      stage,
      grid: null,
      gridVisible: true,
      ruler: null,
      rulerVisible: false,
      wireframe: false,
      textures: true,
      transparentShots: false,
      autoRotate: false,
      modelRoot: null,
      mixer: null,
      action: null,
      clips: [],
      currentIndex: -1,
      playing: false,
      format: "",
      file: null,
      stats: { meshes: 0, bones: 0, triangles: 0, vertices: 0, materials: 0, cubes: 0, size: { x: 0, y: 0, z: 0 } },
      texturesInfo: [],
      loaderWarnings: [],
      documentData: null,
      skeleton: null,
      bones: [],
      boneObjects: new Map(),
      boneTree: [],
      comparison: null,
      capturing: false,
      frame: 0
    };
    createGrid();
    applyViewerTheme();

    const timer = new active.THREE.Timer();
    timer.connect(document);
    active.timer = timer;
    const tick = (timestamp) => {
      if (!active || active.token !== token) return;
      timer.update(timestamp);
      const delta = timer.getDelta();
      if (active.capturing) {
        active.frame = requestAnimationFrame(tick);
        return;
      }
      if (active.mixer) active.mixer.update(delta);
      if (active.comparison?.mixer) active.comparison.mixer.update(delta);
      active.controls.update();
      active.renderer.render(active.scene, active.camera);
      updateTimelinePlayhead();
      active.frame = requestAnimationFrame(tick);
    };
    active.frame = requestAnimationFrame(tick);

    root.addEventListener("click", onClick, { signal: controller.signal });
    root.addEventListener("dragover", onDragOver, { signal: controller.signal });
    root.addEventListener("dragleave", onDragLeave, { signal: controller.signal });
    root.addEventListener("drop", onDrop, { signal: controller.signal });
    document.addEventListener("orbe:theme", applyViewerTheme, { signal: controller.signal });
    const fileInput = document.querySelector("#viewer-file");
    fileInput?.addEventListener("change", () => {
      if (fileInput.files?.length) loadModelFiles(fileInput.files);
      fileInput.value = "";
    }, { signal: controller.signal });
    const compareInput = document.querySelector("#viewer-compare-file");
    compareInput?.addEventListener("change", () => {
      if (compareInput.files?.length) loadComparisonFiles(compareInput.files);
      compareInput.value = "";
    }, { signal: controller.signal });
    const drop = document.querySelector("#viewer-drop");
    drop?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        fileInput?.click();
      }
    }, { signal: controller.signal });
    const scrub = document.querySelector("#viewer-scrub");
    scrub?.addEventListener("input", () => {
      if (!active?.action) return;
      const duration = active.action.getClip().duration || 1;
      active.action.time = (Number(scrub.value) / 1000) * duration;
      active.mixer.update(0);
      if (active.comparison?.action) {
        active.comparison.action.time = (Number(scrub.value) / 1000) * duration;
        active.comparison.mixer.update(0);
      }
      updateTimelinePlayhead();
    }, { signal: controller.signal });
    const speed = document.querySelector("#viewer-speed");
    speed?.addEventListener("change", () => {
      const value = Number(speed.value) || 1;
      if (active?.action) active.action.timeScale = value;
      if (active?.comparison?.action) active.comparison.action.timeScale = value;
    }, { signal: controller.signal });
    const turntableDialog = document.querySelector("#viewer-turntable");
    turntableDialog?.addEventListener("cancel", (event) => {
      if (active?.capturing) event.preventDefault();
    }, { signal: controller.signal });
    turntableDialog?.addEventListener("close", () => {
      if (!active?.capturing) setTurntableBusy(false);
    }, { signal: controller.signal });

    await listRecents();
    if (currentFiles?.length) {
      await loadModelFiles(currentFiles, currentName);
    }
  } catch (error) {
    console.error("[viewer] falha ao montar:", error);
    setStatus(t("Não consegui iniciar o visualizador 3D."), "error");
  }
}
