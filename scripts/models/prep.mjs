// prep: real size, on the ground, textures webp, meshopt — node prep.mjs <in.glb> <out.glb> <scale> <texPx> <join:0|1> [center:1]
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, weld, prune, textureCompress, meshopt, getBounds, resample } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer'; import sharp from 'sharp';
const [inp, out, sc, px, j, ctr = '1'] = process.argv.slice(2);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inp), scene = doc.getRoot().listScenes()[0], s = +sc;
const top = doc.createNode('prep'); for (const n of scene.listChildren()) { scene.removeChild(n); top.addChild(n); } scene.addChild(top);
top.setScale([s, s, s]); const b = getBounds(scene);
top.setTranslation(ctr === '1' ? [-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2] : [0, -b.min[1], 0]);
await doc.transform(dedup(), flatten(), ...(j === '1' ? [join()] : []), weld(), resample(), prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+px, +px] }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc); const b2 = getBounds(doc.getRoot().listScenes()[0]);
console.log(out.split('/').pop(), 'size', b2.max.map((v, i) => (v - b2.min[i]).toFixed(3)).join('×'));
