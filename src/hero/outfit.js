// What Tiny puts on and takes off: glasses, the helmet (it presses his hair: shape key 'cap'), the hoodie's colour.
// wear(tiny, glassesScene, GLASSES) puts a thing on his head; its place is given in his rest pose. Call before any clip has played.
import * as THREE from 'three';
export const GLASSES = { s: [1.24, 1.24, 0.80], p: [0.0015, 0.786, 0.172] }   // shorter temples: they end behind the ears;
export const HELMET = { s: [1, 1, 1], p: [0, 0, 0] };   // the model is already set to his head
export function wear(tiny, thing, at) {
  const head = Object.values(tiny.B).find(b => b.name.replace(/[^a-z]/gi, '') === 'DEFhead'); tiny.root.updateMatrixWorld(true);
  const g = new THREE.Group(); g.add(thing); g.scale.set(...at.s); g.position.set(...at.p); g.applyMatrix4(tiny.root.matrixWorld); g.updateMatrixWorld(true); head.attach(g);
  g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g;
}
// hair under the helmet: 0 free … 1 pressed
export function pressHair(tiny, k) { tiny.root.traverse(o => { const i = o.morphTargetDictionary?.cap; if (i !== undefined) o.morphTargetInfluences[i] = k; }); }
// everything navy on him (hoodie, sneakers) into another hue, the folds' light and shade kept
export function dye(tiny, hex) {
  const to = new THREE.Color(hex), c = [to.r, to.g, to.b].map(v => Math.pow(v, 1 / 2.2));
  tiny.root.traverse(o => { if (!o.isSkinnedMesh || !o.material.map || !o.morphTargetDictionary) return;
    const im = o.material.map.image, k = document.createElement('canvas'); k.width = im.width; k.height = im.height; const x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
    // not the head: its dark eyes have bluish glints
    const h = document.createElement('canvas'); h.width = k.width; h.height = k.height; const y = h.getContext('2d', { willReadFrequently: true }), G = o.geometry, P = G.attributes.position, U = G.attributes.uv, I = G.index;
    G.computeBoundingBox(); const y0 = G.boundingBox.min.y, cut = y0 + (G.boundingBox.max.y - y0) * 0.63; y.fillStyle = y.strokeStyle = '#000'; y.lineWidth = 3; y.beginPath();
    for (let i = 0; i < I.count; i += 3) { const v = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; if (v.some(n => P.getY(n) < cut)) continue;
      v.forEach((n, j) => y[j ? 'lineTo' : 'moveTo']((U.getX(n) - Math.floor(U.getX(n))) * k.width, (U.getY(n) - Math.floor(U.getY(n))) * k.height)); y.closePath(); }
    y.fill(); y.stroke(); const head = y.getImageData(0, 0, k.width, k.height).data;
    const d = x.getImageData(0, 0, k.width, k.height), a = d.data;
    for (let i = 0; i < a.length; i += 4) { if (head[i + 3]) continue; const r = a[i], g = a[i + 1], b = a[i + 2], w = Math.min(1, Math.max(0, (b / Math.max(r, 1) - 1.12) / 0.2)); if (!w) continue;
      const l = (r * 0.3 + g * 0.59 + b * 0.11) / 62; for (let j = 0; j < 3; j++) a[i + j] += (Math.min(255, 255 * c[j] * Math.min(1.25, l)) - a[i + j]) * w; }
    x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(k), m = o.material.map; t.flipY = m.flipY; t.colorSpace = m.colorSpace; t.wrapS = m.wrapS; t.wrapT = m.wrapT; t.anisotropy = 8; o.material = o.material.clone(); o.material.map = t; });
}
