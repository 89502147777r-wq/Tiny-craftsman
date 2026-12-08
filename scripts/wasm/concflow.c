// The fine pass of fresh concrete's flow (Terrain.concStep, src/world/terrain.js) for one tile, in WebAssembly — the same law, the same
// operations in the same order as the JS loop (doubles from the float arrays, stored back as floats), so the result is bit for bit the
// JS one (test 0c). Built by scripts/wasm/build.sh into src/world/concflow.wasm.js. No libc, no fast-math, no contraction.
#define EXPORT __attribute__((visibility("default")))
#define IMPORT(n) __attribute__((import_module("env"), import_name(n)))
typedef unsigned char u8;

// JS: a board's cell with concrete over its top — the overflow (rare): returns bit 1 moved, bit 2 ran over the boards
IMPORT("over") extern int js_over(int ix, int iz, int k);
// JS: a cell that had no concrete gets some — is it a spill (off the formwork onto the open ground)?
IMPORT("spill") extern int js_spill(int i, int src);   // (src: where it came from — run out of a spill, it is a spill too)
// JS: the concrete moved into another tile — wake it
IMPORT("wake") extern void js_wake(int tj);

static float *nat, *loose, *conc, *wall, *cTime, *cSm, *cY, *vib, *jolt, *cBase, *top;
static u8 *cSpill;
static int n, rx, rz, TS, tnx;
// per substep: the clock, when it sets, the yields, the constant part of the law per neighbour (fwd / bwd order as JS NB)
static double clock_, stiffT, tauVib, tauJolt, tau0, rgS, a3, third, overBoard, S;
static double kv[4], k0[4], idx[4], w[4];
static int nbx[4], nbz[4];

EXPORT void setup(int pnat, int ploose, int pconc, int pwall, int pcTime, int pcSm, int pcY, int pvib, int pjolt, int pcBase, int ptop, int pcSpill,
                  int n_, int rx_, int rz_, int TS_, int tnx_) {
  nat = (float*)pnat; loose = (float*)ploose; conc = (float*)pconc; wall = (float*)pwall; cTime = (float*)pcTime; cSm = (float*)pcSm;
  cY = (float*)pcY; vib = (float*)pvib; jolt = (float*)pjolt; cBase = (float*)pcBase; top = (float*)ptop; cSpill = (u8*)pcSpill;
  n = n_; rx = rx_; rz = rz_; TS = TS_; tnx = tnx_;
}
EXPORT void params(double clk, double stT, double tV, double tJ, double t0, double rg, double a3_, double th, double ob, double S_) {
  S = S_; clock_ = clk; stiffT = stT; tauVib = tV; tauJolt = tJ; tau0 = t0; rgS = rg; a3 = a3_; third = th; overBoard = ob;
}
EXPORT void nb(int k, int x, int z, double kv_, double k0_, double idx_, double w_) { nbx[k] = x; nbz[k] = z; kv[k] = kv_; k0[k] = k0_; idx[k] = idx_; w[k] = w_; }

static inline int truthy(float v) { return v != 0 && v == v; }   // (JS: 0 and NaN are false)

// one tile: x0…x1, z0…z1 (inclusive), forward or backward; returns bit 1 moved, bit 2 ran over the boards
EXPORT int tile(int t, int x0, int z0, int x1, int z1, int fwd) {
  int moved = 0;
  for (int zz = z0; zz <= z1; zz++) {
    const int iz = fwd ? zz : z1 - (zz - z0);
    for (int xx = x0; xx <= x1; xx++) {
      const int ix = fwd ? xx : x1 - (xx - x0);
      const int i = iz * n + ix;
      if (truthy(wall[i])) continue;
      for (int k = 0; k < 4; k++) {
        const int jx = ix + nbx[k], jz = iz + nbz[k];
        if (jx < 0 || jx > rx || jz < 0 || jz > rz) continue;
        const int j = jz * n + jx;
        if (truthy(wall[j])) {
          const double si = (double)nat[i] + (double)loose[i] + (double)conc[i] + (double)top[i];
          if (conc[i] > 0 && si > (double)wall[j] + overBoard && (double)cTime[i] >= stiffT) moved |= js_over(ix, iz, k);
          continue;
        }
        const double ci = conc[i], cj = conc[j];
        if (ci <= 0 && cj <= 0) continue;
        const double d = (double)nat[i] + (double)loose[i] + ci + (double)top[i] - (double)nat[j] - (double)loose[j] - cj - (double)top[j];
        const int src = d > 0 ? i : j, dst = d > 0 ? j : i;
        const double hs = (double)conc[src] - (double)cBase[src];
        if (hs <= 1e-6 || (double)cTime[src] < stiffT) continue;
        const double ad = d < 0 ? -d : d;
        const int vibr = (double)vib[src] > clock_ || (double)vib[dst] > clock_;
        const double base = vibr ? tauVib : ((double)jolt[src] > clock_ || (double)jolt[dst] > clock_) ? tauJolt : tau0;
        const double tb = hs * rgS * ad * idx[k];
        if (tb <= base) continue;
        const double age = clock_ - (double)cTime[src];
        const double tau = base * (age > 0 ? 1 + age * a3 : 1) * (1 + (double)cY[src]);
        if (tb <= tau) continue;
        const double hr = hs * S, r = tau / tb, F = hr * hr * hr * third * (1 - 1.5 * r + 0.5 * r * r * r);
        const double kk = F * (vibr ? kv[k] : k0[k]);
        double m = ad * kk / (1 + 2 * kk) * w[k];
        if (m > hs) m = hs;
        if (m < 2e-7) continue;
        const double ts = cTime[src], ss = cSm[src], ys = cY[src];
        conc[src] = (float)((double)conc[src] - m);
        const double c = conc[dst], tt = c + m;
        if (c > 0 && (double)cTime[dst] < stiffT) {
          cBase[dst] = (float)c; cTime[dst] = (float)ts; cSm[dst] = (float)(ss * 0.8); cY[dst] = (float)ys;
        } else {
          if (c <= 0) { cBase[dst] = 0; cSpill[dst] = (u8)js_spill(dst, src); cTime[dst] = (float)ts; cSm[dst] = (float)(ss * 0.8); cY[dst] = (float)ys; }
          else { const double it = 1 / tt; cTime[dst] = (float)(((double)cTime[dst] * c + ts * m) * it); cSm[dst] = (float)(((double)cSm[dst] * c + ss * 0.8 * m) * it); cY[dst] = (float)(((double)cY[dst] * c + ys * m) * it); }
        }
        conc[dst] = (float)tt;
        moved |= 1;
        const int tj = (jz / TS) * tnx + (jx / TS);
        if (tj != t) js_wake(tj);
      }
    }
  }
  return moved;
}
