import * as THREE from 'three';
import { MODEL_SCALE, M_SAND } from '../config.js';
import { look } from './director.js';

// «Every 6-year-old's dream job» (the owner, 2026-12-08: a new format — English-speaking viewers, «sell the solution»: the childhood
// dream of sitting at an excavator's levers — the game puts you in the cab; 15–25 s, cinematic angles, yet seen to be the game: its
// sticks and buttons in every shot). The director's plan with the analyst's list: the hook from the cab — the hands on the sticks, the
// sea ahead, the teeth going into the marked pit, «POV: the job you wanted at 6»; the first scoop whole at its real pace (cab → low at the
// teeth → from the track up the boom → down on the body); the next three one phase each from a new angle, at ×1 (the owner: «сам
// процесс с разных ракурсов, а не ускоренный таймлапс»; no jumps of a growing pit — the rest of a cycle is cut, not sped); the fifth
// fills the truck, the loudest blow of the film; the last shot the cab again as the first (the loop). The machine is the game's: the
// film's driver writes the sticks (machineTool.autoExc), the drive step moves it, the driver's hands and the screen's knobs go with them.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
// the plot (mm; the sea toward −z): the machine facing the sea, the pit marked before it, the truck on its right (a quarter slew)
export const EXC = { x: 0, z: 3400, yaw: Math.PI / 2, pit: { x0: -2600, x1: 2600, z0: -5600, z1: -1400, depth: 1500 }, truck: { x: 4500, z: 4130, yaw: -Math.PI / 2 } };   // (the body's middle under the teeth tipped at a quarter slew: 3,3–3,5 m out; the cab away from the swing)

export function* excFilm(d, app) {
  const V = THREE.Vector3, O = app.objects, T = app.terrain, mt = app.machineTool, st = app.settings;
  Object.assign(st, { dayHour: 17.2 }); app.sky.setHour(17.2);   // (low warm sun over the sea)
  d.lock = true; d.hand = 0.25;
  st.propsSeeded = true; for (const r of O.all('siteprop')) O.remove(r.id);
  for (const [kind, x, z, yaw] of [['toilet', -9800, 9600, 0.5], ['pallet', -7600, 10400, 0.1]]) O.add({ type: 'siteprop', kind, x: +MM(x).toFixed(5), z: +MM(z).toFixed(5), yaw });
  const say = (m) => { (d.notes = d.notes || []).push([+d.t.toFixed(1), m]); };
  const E = mt.exc, TR = mt.truck;
  mt.setView('cab'); mt.lookYaw = 0; mt.lookPitch = 0.08;
  // (each scoop the next strip: the house's swing it digs at — across the pit, the truck at a quarter slew)
  const DIGS = [0, -0.2, 0.2, -0.38, 0.38, 0, -0.2];
  const DUMPS = [0.2, -0.18, 0.02, -0.08, 0.12];   // (spread along the body: the bucket now held still while it opens — one heap each; on one another they ran over the sides)   // (and tipped along the body, front to back — one heap in one place ran over its sides)
  mt.autoExc = { swing: Math.PI / 2, dig: DIGS[0], dump: -Math.PI / 2, lift: 3000, dumpH: 1900, reach: 3500, drag: 0.65 };   // (reach 3500, not 4000: held still while it opens now — at 4000 the second bucketful ran over the far side; measured: over the sides 0,4 % of a body in five)   // (dumpH: the teeth 0,4–0,5 m over the body's sides when it opens; reach: out over the body's middle; drag: a 2 s stroke — the realist)   // (lift: the teeth over the ground while swung to the truck and tipped — clear of its sides)
  d.machine(true); d.logo();
  // (the phase of the cycle the driver is in, and the scoops tipped)
  const ph = () => mt._ad?.ph;
  let scoops = 0;
  mt.autoExc.onPhase = (p) => { const q = E.teethWorld(new V()); say(`ph ${p} teeth→machine ${(Math.hypot(q.x - E.x, q.z - E.z) / S / 1000).toFixed(2)} m, depth ${((T.heightAt(q.x, q.z) - q.y) / S / 1000).toFixed(2)} m, load ${(mt.digG?.load ?? 0).toFixed(4)}`);
    if (p === 'swing') { mt.autoExc.dig = DIGS[Math.min(DIGS.length - 1, scoops + 1)]; mt.autoExc.dump = -Math.PI / 2 + DUMPS[scoops % DUMPS.length]; mt.autoExc.slow = scoops === 3; }   // (the fourth let out slowly: a stream, the other way of tipping — the realist)
    // (the blow's sound is the truck's own, when the sand lands — here it came ~1,5 s early, as the bucket was only lowered: the realist)
    if (p === 'dump') scoops++;
    if (p === 'back') say('truck ' + TR.load.toFixed(3)); };
  // (the rest of a cycle cut — run on, not drawn, to the phase the next shot opens on: a 30th at a time, not the director's half-seconds)
  const skipTo = (f) => { for (let n = 0; n < 900 && !f(); n++) app.simulate(1 / 30, 1 / 30); };
  // (the soil fresh under the bucket: run up to the teeth going in before the first frame — the hook opens on the action)
  skipTo(() => ph() === 'lower');
  say('ready ' + ph());
  // ---- the words: the hook's line, the scoop counter (the stake: an empty body to fill in 5) ----------------------------
  const ask = document.createElement('div'); ask.className = 'f-ask2'; ask.textContent = 'POV: the job you wanted at 6'; d.el.appendChild(ask);
  const cnt = document.createElement('div'); cnt.className = 'f-scoop'; d.el.appendChild(cnt);
  const shown = () => Math.min(5, scoops + (['reach', 'lower', 'drag', 'curl', 'swing'].includes(ph()) ? 1 : 0));
  cnt.style.opacity = 0; d.each(() => { cnt.style.opacity = d.t > 0.6 ? 1 : 0; cnt.innerHTML = `<small>SCOOP</small>${Math.max(1, shown())}/5`; return false; });
  const toTeeth = () => E.teethWorld(new V());
  d.toolAt = toTeeth;   // (check-film: the bucket's teeth — the tool — on screen)
  const bodyC = () => { TR.root.updateMatrixWorld(true); return TR.bodyBox.getCenter(new V()).applyMatrix4(TR.root.matrixWorld); };
  // a tripod shot: the eye stands (from a point relative to what is followed when cut), the aim pans after it
  let shotId = 0;
  const tripod = (eyeOf, aimOf) => {
    const id = ++shotId; const eye = eyeOf(); const aim = aimOf().clone(); d.cut(look(eye, aim), { drift: 0, push: 0.004, hand: 0.2 });
    d.each(() => { if (id !== shotId || d.gameCam) return true; aim.lerp(aimOf(), 1 - Math.exp(-d.dt * 3)); if (d.shot) d.shot.goal = d.shot.from = d._full(look(eye, aim), d.shot.goal); return false; });
  };
  const outside = () => { if (mt.view === 'cab') { d.press('view'); mt.view = 'free'; mt._cabInside?.(false); } };
  const cab = (yaw = 0) => { if (mt.view !== 'cab') { d.press('view'); mt.setView('cab'); } mt.lookYaw = yaw; mt.lookPitch = 0.08; ++shotId; d.gameView(); };
  // the house's frame: f — where the boom points, r — its right
  const hf = () => { const y = E.yaw + E.swing; return [new V(Math.cos(y), 0, -Math.sin(y)), new V(Math.sin(y), 0, Math.cos(y))]; };
  const g0 = T.heightAt(E.x, E.z);
  const teethOver = () => E.teethWorld(new V()).y, over0 = teethOver();   // (the teeth's height as on the first frame — not over the pit's bottom: deeper by then)
  // ---- 1 · the hook and the first scoop whole, ×1 -------------------------------------------------------------------------
  const nearTruck = () => ph() === 'swing' && E.swingGoal < mt.autoExc.dump + 0.75;
  cab(0);
  yield d.sec(1.3);
  // low at the teeth, from the side ahead: the soil coming up into the bucket
  outside();
  { const p = toTeeth(), [f, r] = hf(); tripod(() => p.clone().addScaledVector(f, MM(700)).addScaledVector(r, MM(-2900)).setY(g0 + MM(1150)), toTeeth); }   // (from the pit's side, over its edge: the teeth in the cut, not behind the rim)
  yield d.sec(0.7); ask.remove();
  yield d.until(() => ph() === 'curl' || ph() === 'swing');
  yield d.sec(0.35);
  // from the track's front up the boom, the sky behind: it curls and lifts, crumbs off the lip
  { const [f, r] = hf(); tripod(() => new V(E.x, g0, E.z).addScaledVector(f, MM(2200)).addScaledVector(r, MM(1900)).setY(g0 + MM(400)), () => E.mouthWorld(new V())); }   // (the other side from the shot before: up the boom against the sky)
  yield d.until(nearTruck);
  // down on the body, close: the bucket comes over it, opens, the soil falls in
  { const b = bodyC(); tripod(() => b.clone().add(new V(MM(-1800), MM(4200), MM(2600))), () => { const m = E.mouthWorld(new V()); return m.lerp(bodyC(), 0.45); }); }
  yield d.until(() => ph() === 'back');
  yield d.sec(0.3);
  // ---- 2 · the teeth of the second, ×1 (the rest of its cycle cut) -------------------------------------------------------
  skipTo(() => ph() === 'lower');
  { const p = toTeeth(), [f, r] = hf(); tripod(() => p.clone().addScaledVector(f, MM(1100)).addScaledVector(r, MM(1900)).setY(g0 + MM(300)), toTeeth); }
  yield d.until(() => ph() === 'curl');
  yield d.sec(0.2);
  // ---- 3 · the slew of the third, from the cab: the sea slides away, the truck comes round ------------------------------
  skipTo(() => ph() === 'reach'); skipTo(() => ph() === 'curl');   // (the third's: the second tipped off screen)
  cab(-0.35);
  yield d.until(() => ph() === 'dump');
  yield d.sec(0.4);
  // ---- 4 · the fourth tipped, low at the body's side: the heap over the board ------------------------------------------
  skipTo(() => ph() === 'reach'); skipTo(() => ph() === 'dump');
  { const b = bodyC(); outside(); tripod(() => b.clone().add(new V(MM(3300), MM(250), MM(-900))), () => E.mouthWorld(new V()).lerp(bodyC(), 0.6)); }
  yield d.until(() => ph() === 'back');
  yield d.sec(0.2);
  // ---- 5 · the fifth: the body full, close and loud ----------------------------------------------------------------------
  skipTo(() => ph() === 'reach'); skipTo(() => ph() === 'dump');
  { const b = bodyC(); tripod(() => b.clone().add(new V(MM(2400), MM(1500), MM(2800))), () => E.mouthWorld(new V()).lerp(bodyC(), 0.7)); }
  yield d.until(() => ph() === 'back');
  d.shake(0.004, 0.3);
  yield d.sec(0.6);
  cnt.remove();   // (the counter gone before the seam: «1/5» on one side, «5/5» on the other — the analyst)
  // ---- the loop: the cab, swung back to the sea, to the teeth going in as on the first frame ----------------------------
  cab(0);
  yield d.until(() => ph() === 'lower' && teethOver() <= over0 + MM(50));   // (the teeth as high over the ground as on the first frame: the seam)
  say('scoops ' + scoops + ' truck ' + TR.load.toFixed(3));
}
// (all set up before the film's first frame: the models fetched, the driver in the cab — loaded at its turn it was a still opening)
excFilm.prepare = async (app) => {
  const O = app.objects, T = app.terrain, mt = app.machineTool, P = EXC.pit;
  // the marked pit (the pegs and the cord: the start of a house, not a hole anywhere)
  O.add({ type: 'outline', kind: 'rect', x0: MM(P.x0), z0: MM(P.z0), x1: MM(P.x1), z1: MM(P.z1), depth: +(P.depth / MODEL_SCALE).toFixed(2) });
  // the machines: the excavator to the pit, the truck by its side
  O.add({ type: 'vehicle', kind: 'excavator', x: MM(EXC.x), z: MM(EXC.z), yaw: EXC.yaw, swing: 0, boom: 0, stick: 0, curl: 0, load: 0 });
  O.add({ type: 'vehicle', kind: 'truck', x: MM(EXC.truck.x), z: MM(EXC.truck.z), yaw: EXC.truck.yaw, load: 0 });
  await Promise.all([mt.ensure(), mt.ensureExc(), mt.ensureTruck()]);
  const E = mt.exc, TR = mt.truck;
  if (mt.loader) mt.loader.root.visible = false;   // (no loader in this one)
  T.natMat = M_SAND;   // (a beach: what the bucket takes out of its ground is sand — dug as soil it read as red loam: the realist)
  E.place(T, MM(EXC.x), MM(EXC.z), EXC.yaw); for (const k of ['swing', 'boom', 'stick', 'curl']) E[k] = E[k + 'Goal'] = 0; E.update(0);
  TR.place(T, MM(EXC.truck.x), MM(EXC.truck.z), EXC.truck.yaw); TR.root.visible = true; TR.load = 0;
  app.setTool('machine');
  mt.enter('excavator');
  for (let n = 0; n < 200 && !mt.driving; n++) await new Promise((r) => setTimeout(r, 25));
  if (mt.loader) mt.loader.root.visible = false;
  // (the cab and its driver fetched now — the first frames were the old «seat» view till they came)
  mt.setView('cab'); mt._cabInside(true);
  for (let n = 0; n < 400 && !mt.cab?.man; n++) await new Promise((r) => setTimeout(r, 25));
};
excFilm.seconds = 24;
excFilm.place = 'beach';
excFilm.sounds = ['excavator', 'hydraulic', 'soil_dump', 'thud', 'creak', 'tap', 'screed', 'soil_pour', 'sand_pour', 'metal_hit', 'gravel_pour'];
