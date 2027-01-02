import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'; import { stage } from '../kit.js';
const q = new URLSearchParams(location.search), { renderer, camera, cap } = stage(q), GL = new GLTFLoader(); GL.setMeshoptDecoder(MeshoptDecoder); const L = {};
await Promise.all(Object.entries({ dude: 'shorts/dude', dump: 'shorts/dumpster', bags: 'shorts/bags', tiny: 'hero/tiny', ual: 'hero/ual/ual2' }).map(async ([k, f]) => { L[k] = await GL.loadAsync(`assets/models/${f}.glb`); }));
if (q.get('clips')) (await import('./clips.js')).clips(q, renderer, camera, L); else await (await import('./show.js')).show(q, renderer, camera, cap, L);
