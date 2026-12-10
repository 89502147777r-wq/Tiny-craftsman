// «$10,000 vs $1,000,000» — the house and the villa as two films of one timetable (the owner, 2026-12-10: «two separate videos, I join
// them in CapCut», both 1080 × 960, top / bottom). Each film runs the same seconds: its stage's work in its slot, its bills at their
// seconds; the words between the halves (the junction) are the owner's own, in CapCut — JUNCTION is the list for him.
// docs/ideas/house-vs-villa.md (the projects, the receipts), docs/ideas/house-vs-villa-plan.md (the plan, the owner's decisions).

// the stages' slots, s from the film's start (the hook — the finished house, 0,5 s — is cut from the end and put first by the recorder)
export const SLOTS = {
  mark: [0.5, 3.0], dig: [3.0, 8.5], base: [8.5, 11.5], form: [11.5, 13.5], cage: [13.5, 15.5], pour: [15.5, 18.5], cure1: [18.5, 19.5],
  dpc: [19.5, 21.5], walls: [21.5, 27.5], belt: [27.5, 30.5], cure2: [30.5, 31.5], up: [31.5, 35.0], roof: [35.0, 40.5],
  windows: [40.5, 43.5], facade: [43.5, 46.5], bills: [46.5, 53.0],
};
export const LENGTH = 53.0;   // (then the hook's half second, put first)
export const SIZE = [1080, 960];

// the receipts: [s, usd, label] — each line comes up under the counter at its second
export const HOUSE = {
  budget: 10000,
  bills: [
    [0.6, 0, 'Family land'], [10.2, 312, 'Digging & gravel'],
    [13.3, 403, 'Boards'], [15.3, 170, 'Rebar'], [18.3, 1014, 'Concrete'],
    [21.3, 48, 'Waterproofing'], [27.0, 980, 'Aerated blocks'], [31.3, 346, 'Lintels & ring beam'],
    [40.0, 1858, 'Roof'], [43.0, 1375, 'Windows & door'], [45.8, 1866, 'Wood cladding'], [46.3, 297, 'Blind area'],
    [47.6, 689, 'Delivery'], [48.8, 606, 'Tool rental'],
  ],
  verdict: [49.6, '+$36 LEFT', 'ok'],
};
export const VILLA = {
  budget: 1000000,
  hidden: 'Beachfront plot',   // (shown «$ ???» from the start, revealed at the end — the owner's choice 1)
  bills: [
    [0.6, 34860, 'Architect & permits'], [2.4, 2940, 'Setting out'], [6.2, 9486, 'Excavation & trucks'],
    [10.6, 7164, 'Sand & gravel base'], [11.4, 3472, 'Lean concrete'],
    [13.3, 1240, 'Boards'], [15.3, 18950, 'Rebar'], [18.3, 17725, 'Concrete'],
    [21.3, 1987, 'Waterproofing'], [27.3, 16248, 'Walls & columns'], [31.5, 35829, 'Floor slab'],
    [34.0, 8964, 'Walls, floor 2'], [34.8, 3452, 'Concrete stairs'], [39.4, 27318, 'Roof slab'], [40.3, 35870, 'Flat roof & drains'],
    [43.3, 49960, 'Glazing'], [45.6, 21137, 'Facade, slats & fascia'], [46.0, 8320, 'Glass railing'], [46.4, 1492, 'Blind area'],
    [47.6, 124318, 'Crew & machines'], [48.8, 122157, 'Finishing & furniture'],
    [50.0, 448750, 'Beachfront plot', 'reveal'],
  ],
  verdict: [51.6, '−$1,639 OVER BUDGET', 'over'],
};
// the days on each film's clock, by the stage it is at (the foreman: the house ~42 days, the villa ~210)
export const DAYS = {
  house: { mark: 1, dig: 1, base: 3, form: 4, cage: 5, pour: 6, cure1: 6, dpc: 14, walls: 15, belt: 21, cure2: 21, up: 29, roof: 32, windows: 36, facade: 38, bills: 42 },
  villa: { mark: 1, dig: 4, base: 13, form: 22, cage: 26, pour: 32, cure1: 32, dpc: 42, walls: 43, belt: 71, cure2: 78, up: 93, roof: 116, windows: 166, facade: 181, bills: 210 },
};
// the words between the halves — for the owner's CapCut (s, text)
export const JUNCTION = [
  [0, 2.5, '$10K vs $1M'], [0.3, 2.5, 'WHO GOES OVER BUDGET?'],
  [12.0, 14.5, '$57,922 FOR A HOLE IN THE SAND'], [29.0, 31.5, '$114,072 AND NO ROOF YET'], [40.6, 43.0, '$225,505 STILL NO WINDOWS'],
  [47.0, 49.5, 'THEN THE BILLS CAME'],
];
export const slot = (k) => SLOTS[k];
