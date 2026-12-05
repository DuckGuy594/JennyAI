/* Funções puras do visualizador 3D.
 * Ficam separadas da UI para serem testadas sem WebGL nem DOM.
 */

export const VIEWER_FORMATS = Object.freeze(["bbmodel", "glb", "gltf"]);
export const VIEWER_MAX_TRIANGLES = 100_000;
export const VIEWER_MAX_BONES = 128;
export const VIEWER_MAX_TEXTURE = 2048;
export const VIEWER_MAX_CUBES = 2_000;
export const VIEWER_MAX_HEIGHT_BLOCKS = 32;
export const VIEWER_RULER_MAX_TICKS = 200;

export function formatTimelineTime(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value < 0) return "0.00 s";
  return `${value.toFixed(2)} s`;
}

export function collectKeyframes(clip, limit = 300) {
  const times = new Set();
  for (const track of Array.isArray(clip?.tracks) ? clip.tracks : []) {
    for (const time of track?.times ?? []) {
      const value = Number(time);
      if (Number.isFinite(value)) times.add(Math.max(0, value));
    }
  }
  return [...times]
    .sort((a, b) => a - b)
    .slice(0, Math.max(1, Number(limit) || 300));
}

/**
 * Converte uma lista plana de bones em uma árvore.
 * Bones sem pai (ou com pai ausente) viram raízes; ciclos não somem da lista.
 */
export function buildBoneTree(bones = []) {
  const nodes = new Map();
  for (const raw of Array.isArray(bones) ? bones : []) {
    const id = String(raw?.id ?? raw?.uuid ?? "").trim();
    if (!id || nodes.has(id)) continue;
    nodes.set(id, {
      id,
      name: String(raw?.name ?? id),
      parentId: raw?.parentId ? String(raw.parentId) : null,
      children: []
    });
  }
  const roots = [];
  for (const node of nodes.values()) {
    const parent = node.parentId && node.parentId !== node.id ? nodes.get(node.parentId) : null;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const visited = new Set();
  const walk = (node) => {
    if (!node || visited.has(node.id)) return;
    visited.add(node.id);
    for (const child of node.children) walk(child);
  };
  for (const root of roots) walk(root);

  // Um ciclo sem raiz ficaria invisível; promove o primeiro nó e remove o pai.
  for (const node of nodes.values()) {
    if (visited.has(node.id)) continue;
    const parent = node.parentId ? nodes.get(node.parentId) : null;
    if (parent) parent.children = parent.children.filter((child) => child !== node);
    node.parentId = null;
    roots.push(node);
    walk(node);
  }

  return roots;
}

/**
 * Marcações de régua em unidades do modelo. O passo cresce quando o modelo
 * é grande demais para desenhar uma marca por unidade.
 */
export function rulerTicks(min, max, { step = 1, maxTicks = VIEWER_RULER_MAX_TICKS } = {}) {
  const low = Number(min);
  const high = Number(max);
  if (!Number.isFinite(low) || !Number.isFinite(high) || high < low) return [];
  const limit = Math.max(2, Number(maxTicks) || VIEWER_RULER_MAX_TICKS);
  let unit = Math.max(Number(step) || 1, 1e-6);
  const span = high - low;
  if (span / unit > limit) unit = span / limit;
  const start = Math.floor(low / unit) * unit;
  const end = Math.ceil(high / unit) * unit;
  const ticks = [];
  for (let index = 0; index <= limit + 1; index += 1) {
    const value = start + unit * index;
    if (value > end + unit * 0.5) break;
    const rounded = Math.round(value * 1e6) / 1e6;
    ticks.push({
      value: rounded,
      major: Math.abs(rounded % (unit * 4)) < unit * 1e-4
    });
  }
  return ticks;
}

export function turntableFrameCount(duration, fps = 12) {
  const seconds = Math.max(0.1, Number(duration) || 0);
  const rate = Math.max(1, Number(fps) || 12);
  return Math.min(600, Math.max(2, Math.round(seconds * rate)));
}

export function modelKind(name = "") {
  const lower = String(name).toLowerCase();
  if (lower.endsWith(".bbmodel")) return "bbmodel";
  if (lower.endsWith(".glb")) return "glb";
  if (lower.endsWith(".gltf")) return "gltf";
  return "";
}

export function baseName(name = "") {
  const file = String(name).split(/[\\/]/).pop() || "modelo";
  return file.replace(/\.(bbmodel|glb|gltf)$/i, "") || "modelo";
}

export function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function addCheck(checks, level, code, values = {}) {
  checks.push({ level, code, values });
}

/**
 * Checklist conservador para modelos do Minecraft/GeckoLib.
 * Não é um validador oficial: são heurísticas para evitar surpresas no jogo.
 */
export function validateModel({
  format = "",
  stats = {},
  animations = [],
  textures = [],
  loaderWarnings = []
} = {}) {
  const checks = [];
  const meshes = Number(stats.meshes) || 0;
  const triangles = Number(stats.triangles) || 0;
  const bones = Number(stats.bones) || 0;
  const cubes = Number(stats.cubes) || 0;
  const height = Number(stats.heightBlocks) || 0;

  if (meshes === 0) addCheck(checks, "error", "no_geometry");
  if (triangles > VIEWER_MAX_TRIANGLES) {
    addCheck(checks, "warn", "many_triangles", { count: triangles });
  }
  if (bones > VIEWER_MAX_BONES) {
    addCheck(checks, "warn", "many_bones", { count: bones });
  }
  if (cubes > VIEWER_MAX_CUBES) {
    addCheck(checks, "info", "many_cubes", { count: cubes });
  }

  const seen = new Set();
  const duplicates = new Set();
  const withSpaces = [];
  for (const raw of Array.isArray(animations) ? animations : []) {
    const name = String(raw ?? "").trim();
    if (!name) {
      addCheck(checks, "warn", "empty_animation_name");
      continue;
    }
    if (seen.has(name)) duplicates.add(name);
    seen.add(name);
    if (/\s/.test(name)) withSpaces.push(name);
  }
  if (duplicates.size) {
    addCheck(checks, "warn", "duplicate_animation_name", { names: [...duplicates].join(", ") });
  }
  if (withSpaces.length) {
    addCheck(checks, "info", "space_animation_name", { names: withSpaces.join(", ") });
  }

  const sizes = (Array.isArray(textures) ? textures : [])
    .map((texture) => ({
      width: Math.trunc(Number(texture?.width) || 0),
      height: Math.trunc(Number(texture?.height) || 0)
    }))
    .filter((texture) => texture.width > 0 && texture.height > 0);

  if (meshes > 0 && sizes.length === 0) {
    addCheck(checks, "warn", "no_textures");
  }
  for (const size of sizes) {
    if (size.width > VIEWER_MAX_TEXTURE || size.height > VIEWER_MAX_TEXTURE) {
      addCheck(checks, "warn", "large_texture", size);
    } else if (size.width !== size.height) {
      addCheck(checks, "info", "non_square_texture", size);
    }
  }

  if (format === "bbmodel" && height > VIEWER_MAX_HEIGHT_BLOCKS) {
    addCheck(checks, "info", "tall_model", { height });
  }

  const warnings = Array.isArray(loaderWarnings) ? loaderWarnings : [];
  for (const warning of warnings.slice(0, 5)) {
    const message = warning?.message || warning?.code || String(warning ?? "");
    if (message) addCheck(checks, "warn", "loader_warning", { message });
  }

  if (checks.length === 0) addCheck(checks, "ok", "ok");

  return {
    checks,
    errors: checks.filter((check) => check.level === "error").length,
    warnings: checks.filter((check) => check.level === "warn").length,
    infos: checks.filter((check) => check.level === "info").length
  };
}
