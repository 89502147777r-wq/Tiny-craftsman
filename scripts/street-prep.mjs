// The street's houses, cars, lamps (src/world/street.js): a Sketchfab model → a light copy: colour maps only, one-colour materials into the vertices,
// in metres, its floor at 0, its front to +z. node street-prep.mjs <src.glb> <dst.glb> <scale> <yaw°> <drop regexp | -> <simplify ratio> [roof r,g,b]  (ERR — the simplifier's error)
// needs: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds, prune, dedup, flatten, join, weld, simplify, meshopt, palette, textureCompress, metalRough, transformMesh, clearNodeTransform, unpartition, dequantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp';
const [, , src, dst, scale, yawDeg, dropRe, ratio = '1'] = process.argv; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src), r = doc.getRoot(), sc = r.listScenes()[0], drop = dropRe && dropRe !== '-' ? new RegExp(dropRe, 'i') : null;
for (const a of r.listAnimations()) a.dispose();
await doc.transform(dequantize(), metalRough());   // (spec-gloss materials: their colour kept)
for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { const mt = p.getMaterial(); if (p.getMode() !== 4 || drop?.test(mt?.getName() || '')) { m.removePrimitive(p); continue; } for (const s of p.listSemantics()) if (/^(TANGENT|TEXCOORD_[1-9]|COLOR_)/.test(s)) p.setAttribute(s, null); }
// (only the colour: far neighbours — no normal, no metal-rough maps; glass opaque and dark: nothing behind it)
for (const m of r.listMaterials()) { m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setMetallicFactor(0).setRoughnessFactor(0.85); for (const e of m.listExtensions()) m.setExtension(e.extensionName, null);
  if (/glass/i.test(m.getName())) { m.setBaseColorTexture(null).setBaseColorFactor([0.05, 0.06, 0.07, 1]).setRoughnessFactor(0.08).setAlphaMode('OPAQUE'); } else if (m.getAlphaMode() === 'BLEND') m.setAlphaMode('MASK').setAlphaCutoff(0.4); }
await doc.transform(prune(), dedup({ propertyTypes: ['Texture', 'Material'] }), flatten());
// (a mesh used by several nodes: its own copy each — their places are baked in)
for (const n of r.listNodes()) { const m = n.getMesh(); if (!m) continue; const c = doc.createMesh(m.getName()); for (const p of m.listPrimitives()) { const q = p.clone(); for (const k of p.listSemantics()) q.setAttribute(k, p.getAttribute(k).clone()); if (p.getIndices()) q.setIndices(p.getIndices().clone()); c.addPrimitive(q); } n.setMesh(c); }
const y = yawDeg * Math.PI / 180, s = +scale, root = doc.createNode('house'), kids = sc.listChildren(); for (const k of kids) { sc.removeChild(k); root.addChild(k); } sc.addChild(root);
root.setScale([s, s, s]).setRotation([0, Math.sin(y / 2), 0, Math.cos(y / 2)]);
let b = getBounds(sc); root.setTranslation([-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2]);
await doc.transform(flatten()); for (const n of r.listNodes()) clearNodeTransform(n);
// (one colour — no texture, or a texture of one colour: into the vertices, all such in one material; two of them, the glass apart)
{ const roofGrey = process.argv[8] ? process.argv[8].split(',').map(Number) : null, solid = doc.createMaterial('solid').setMetallicFactor(0).setRoughnessFactor(0.85).setDoubleSided(true), lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), info = new Map();
  for (const m of r.listMaterials()) { if (m === solid || /glass/i.test(m.getName())) continue; const t = m.getBaseColorTexture(); let c = m.getBaseColorFactor().slice(0, 3); if (t) { const st = await sharp(t.getImage()).toColourspace('srgb').stats(); if (Math.max(...st.channels.slice(0, 3).map((q) => q.stdev)) > 1.5) continue; c = c.map((v, i) => v * lin(st.channels[Math.min(i, st.channels.length - 1)].mean / 255)); } info.set(m, c); }
  const buf = r.listBuffers()[0];
  for (const n of r.listNodes()) for (const p of n.getMesh()?.listPrimitives() || []) { const c = info.get(p.getMaterial()); if (!c) continue; if (!p.getAttribute('NORMAL')) continue; const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), a = new Float32Array(P.getCount() * 3);
    for (let i = 0; i < P.getCount(); i++) { const y = P.getElement(i, [])[1], ny = N.getElement(i, [])[1]; a.set(roofGrey && Math.abs(ny) > 0.5 && y > 2.2 ? roofGrey : c, i * 3); } p.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(a).setBuffer(buf)).setAttribute('TEXCOORD_0', null).setMaterial(solid); } }
await doc.transform(join({ keepNamed: false }), weld(), ...(+ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio: +ratio, error: +(process.env.ERR || 0.0015) })] : []), prune({ keepAttributes: false }), dedup({ propertyTypes: ['Texture', 'Material'] }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80 }), unpartition());
b = getBounds(sc); let t = 0; for (const m of r.listMeshes()) for (const p of m.listPrimitives()) t += p.getIndices().getCount() / 3;
console.log(dst.split('/').pop(), b.max.map((v, i) => (v - b.min[i]).toFixed(2)).join(' × '), 'm', Math.round(t), 'tris', r.listMaterials().length, 'mat', r.listTextures().length, 'tex');
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' })); await io.write(dst, doc);
