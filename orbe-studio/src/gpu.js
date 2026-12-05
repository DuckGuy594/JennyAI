import { execFile } from "node:child_process";

/**
 * Detecção local de GPU e VRAM.
 *
 * Não envia nada para fora e não depende de pacote nativo. No Windows, tenta
 * o nvidia-smi (quando instalado) e depois o registro de drivers; no macOS usa
 * o system_profiler. O resultado fica em cache para não abrir um processo a
 * cada visita à Biblioteca.
 */
export const GPU_CACHE_MS = 10 * 60 * 1000;

const EMPTY_GPU = Object.freeze({
  name: "",
  vendor: "",
  vramMb: 0,
  source: "",
  devices: []
});

let cache = { at: 0, value: null };
let pending = null;

function run(file, args, timeout = 4000) {
  return new Promise((resolve) => {
    execFile(file, args, {
      timeout,
      windowsHide: true,
      maxBuffer: 1024 * 1024
    }, (error, stdout) => {
      resolve(error ? "" : String(stdout ?? ""));
    });
  });
}

function vendorFor(name) {
  const text = String(name ?? "");
  if (/nvidia|geforce|quadro|tesla/i.test(text)) return "NVIDIA";
  if (/amd|radeon|firepro/i.test(text)) return "AMD";
  if (/intel|arc|iris|uhd/i.test(text)) return "Intel";
  return "";
}

function pickBest(devices) {
  const list = (Array.isArray(devices) ? devices : [devices])
    .map((device) => ({
      name: String(device?.name ?? "").trim().slice(0, 160),
      vramMb: Math.max(0, Math.round(Number(device?.vramMb) || 0))
    }))
    .filter((device) => device.name && device.vramMb > 0)
    .sort((a, b) => b.vramMb - a.vramMb);
  if (!list.length) return null;
  return {
    name: list[0].name,
    vendor: vendorFor(list[0].name),
    vramMb: list[0].vramMb,
    source: "detected",
    devices: list
  };
}

async function detectNvidia() {
  const output = await run("nvidia-smi", [
    "--query-gpu=name,memory.total",
    "--format=csv,noheader,nounits"
  ]);
  if (!output.trim()) return null;
  const devices = [];
  for (const line of output.split(/\r?\n/)) {
    const [name, memory] = line.split(",").map((part) => part.trim());
    const vramMb = Number(memory);
    if (name && Number.isFinite(vramMb) && vramMb > 0) devices.push({ name, vramMb });
  }
  return pickBest(devices);
}

async function detectWindowsRegistry() {
  const script = [
    "$ErrorActionPreference='SilentlyContinue';",
    "$list=@();",
    "Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}' |",
    "ForEach-Object { $p=Get-ItemProperty $_.PSPath;",
    "if ($p.DriverDesc -and $p.'HardwareInformation.qwMemorySize') {",
    "$list += [pscustomobject]@{ name=[string]$p.DriverDesc; bytes=[int64]$p.'HardwareInformation.qwMemorySize' } } };",
    "if ($list.Count -eq 0) {",
    "Get-CimInstance Win32_VideoController | ForEach-Object {",
    "if ($_.Name -and $_.AdapterRAM) { $list += [pscustomobject]@{ name=[string]$_.Name; bytes=[int64]$_.AdapterRAM } } } };",
    "$list | ConvertTo-Json -Compress"
  ].join(" ");
  const output = await run("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-Command",
    script
  ], 6000);
  if (!output.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(output);
  } catch {
    return null;
  }
  const devices = (Array.isArray(parsed) ? parsed : [parsed]).map((device) => ({
    name: device?.name,
    vramMb: (Number(device?.bytes) || 0) / (1024 * 1024)
  }));
  const best = pickBest(devices);
  return best ? { ...best, source: "windows-registry" } : null;
}

async function detectMac() {
  const output = await run("system_profiler", ["SPDisplaysDataType", "-json"], 8000);
  if (!output.trim()) return null;
  try {
    const parsed = JSON.parse(output);
    const entries = parsed?.SPDisplaysDataType ?? [];
    const devices = [];
    for (const entry of entries) {
      const name = entry?.sppci_model || entry?._name || "";
      const vramText = String(entry?.spdisplays_vram ?? entry?.spdisplays_vram_shared ?? "");
      const match = vramText.match(/([\d.]+)\s*(GB|MB)/i);
      const vramMb = match
        ? Number(match[1]) * (/gb/i.test(match[2]) ? 1024 : 1)
        : 0;
      if (name && vramMb > 0) devices.push({ name, vramMb });
    }
    const best = pickBest(devices);
    return best ? { ...best, source: "system_profiler" } : null;
  } catch {
    return null;
  }
}

export async function detectGpu() {
  try {
    const nvidia = await detectNvidia();
    if (nvidia) return { ...nvidia, source: "nvidia-smi" };
    if (process.platform === "win32") {
      const windows = await detectWindowsRegistry();
      if (windows) return windows;
    }
    if (process.platform === "darwin") {
      const mac = await detectMac();
      if (mac) return mac;
    }
  } catch {
    // Detecção é opcional; a recomendação cai para a RAM.
  }
  return { ...EMPTY_GPU };
}

export function cachedGpuInfo() {
  return cache.value;
}

export async function refreshGpuInfo({ force = false } = {}) {
  if (!force && cache.value && Date.now() - cache.at < GPU_CACHE_MS) return cache.value;
  if (pending) return pending;
  pending = detectGpu()
    .then((value) => {
      cache = { at: Date.now(), value };
      return value;
    })
    .catch(() => {
      cache = { at: Date.now(), value: { ...EMPTY_GPU } };
      return cache.value;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

export function clearGpuCache() {
  cache = { at: 0, value: null };
  pending = null;
}
