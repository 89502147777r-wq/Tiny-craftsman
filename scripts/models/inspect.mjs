import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { getBounds } from '@gltf-transform/functions';
import sharp from 'sharp';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f), root = doc.getRoot(), scene = root.listScenes()[0], b = getBounds(scene);
  let tris = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const i = p.getIndices(); tris += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3; }
  const tex = []; for (const t of root.listTextures()) { const m = await sharp(Buffer.from(t.getImage())).metadata().catch(() => ({})); tex.push(`${m.width}`); }
  const size = b.max.map((v, i) => +(v - b.min[i]).toFixed(3));
  console.log(f.split('/').pop(), '| size', size.join('×'), '| min', b.min.map((v) => +v.toFixed(2)).join(','), '| tris', Math.round(tris), '| meshes', root.listMeshes().length, '| mats', root.listMaterials().length, '| tex', tex.length, tex.slice(0, 8).join(' '));
}
