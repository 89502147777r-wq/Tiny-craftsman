// The neighbour of the films: Tiny's twin with dark hair and a shirt of his own.
import * as THREE from 'three';
import { Tiny } from '../hero/tiny.js';
import { dye } from '../hero/outfit.js';
export function neighbour(gltf, shirt = '#b5382c') {
  const n = new Tiny(gltf); dye(n, shirt); n.root.scale.setScalar(1.42); // dark hair: everything ginger
    n.root.traverse((o) => { if (!o.isSkinnedMesh || !o.material.map) return; const im = o.material.map.image, k = document.createElement('canvas'); k.width = im.width; k.height = im.height; const x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, k.width, k.height), a = d.data; for (let i = 0; i < a.length; i += 4) { const r = a[i], g = a[i + 1], b = a[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = (mx - mn) / Math.max(mx, 1); if (r > g && g > b && s > 0.56 && r - g > 30 && g > r * 0.36) { const l = (r * 0.3 + g * 0.59 + b * 0.11) / 255, w = Math.min(1, (s - 0.56) / 0.1); a[i] += (150 * l - r) * w; a[i + 1] += (112 * l - g) * w; a[i + 2] += (88 * l - b) * w; } } x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(k), m = o.material.map; t.flipY = m.flipY; t.colorSpace = m.colorSpace; t.wrapS = m.wrapS; t.wrapT = m.wrapT; o.material = o.material.clone(); o.material.map = t; });
  return n;
}
