/* Entrada do bundle do visualizador 3D.
 * O bundle é gerado por scripts/build-viewer.cjs e fica em app/ui/vendor/.
 * Nada aqui busca CDN: three.js, o loader de .bbmodel e os addons do three
 * são empacotados localmente para manter o app offline e sob a CSP 'self'.
 */
import * as THREE from "three";
import { BBModelLoader } from "three-blockbench";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GIFEncoder, applyPalette, quantize } from "gifenc";

export { THREE, BBModelLoader, GLTFLoader, GLTFExporter, OrbitControls, GIFEncoder, applyPalette, quantize };
