// Everything placed on the plot besides soil: outlines, formwork runs, rebar,
// mesh panels, machines. Plain JSON records keyed by id. While a journal
// action is open, the store remembers each touched record's previous state,
// so the action can be undone/redone and replayed in Blender.
const clone = (r) => (r == null ? null : JSON.parse(JSON.stringify(r)));

export class ObjectStore {
  constructor() {
    this.map = new Map();
    this.nextId = 1;
    this.tx = null;
    this.listeners = new Set();
    // (records of an older kind read as today's on their way in — core/upgrade.js, set by the app)
    this.upgrade = (r) => r;
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emit(id, rec) { this.ver = (this.ver || 0) + 1; this._byType = null; for (const fn of this.listeners) fn(id, rec); }

  get(id) { return this.map.get(id) || null; }
  // (by type, kept till the store changes: the machines ask it for every point of a bucket — it went through every brick each time,
  // 17 % of a digging step; a copy each call, callers may sort it)
  all(type) {
    if (!type) return [...this.map.values()];
    let c = (this._byType ||= new Map()).get(type);
    if (!c) { c = []; for (const r of this.map.values()) if (r.type === type) c.push(r); this._byType.set(type, c); }
    return c.slice();
  }

  add(rec) {
    rec = this.upgrade(clone(rec));
    if (!rec.id) rec.id = this.nextId++;
    else this.nextId = Math.max(this.nextId, rec.id + 1);
    this._track(rec.id);
    this.map.set(rec.id, rec);
    this._emit(rec.id, rec);
    return rec;
  }

  update(id, patch) {
    const cur = this.map.get(id);
    if (!cur) return null;
    this._track(id);
    const rec = { ...cur, ...clone(patch), id };
    this.map.set(id, rec);
    this._emit(id, rec);
    return rec;
  }

  remove(id) {
    if (!this.map.has(id)) return;
    this._track(id);
    this.map.delete(id);
    this._emit(id, null);
  }

  _track(id) {
    if (this.tx && !this.tx.has(id)) this.tx.set(id, clone(this.map.get(id) || null));
  }

  begin() { this.tx = new Map(); }

  // close the transaction → list of { id, before, after } that really changed
  end() {
    const tx = this.tx;
    this.tx = null;
    if (!tx) return null;
    const ops = [];
    for (const [id, before] of tx) {
      const after = clone(this.map.get(id) || null);
      if (JSON.stringify(before) !== JSON.stringify(after)) ops.push({ id, before, after });
    }
    return ops.length ? ops : null;
  }

  // roll back an open transaction
  revert() {
    const tx = this.tx;
    this.tx = null;
    if (!tx) return;
    for (const [id, before] of tx) this._put(id, before);
  }

  apply(ops, forward) {
    for (const o of ops) this._put(o.id, clone(forward ? o.after : o.before));
  }

  _put(id, rec) {
    if (rec) rec = this.upgrade(rec);
    if (rec) this.map.set(id, rec); else this.map.delete(id);
    this._emit(id, rec);
  }

  toJSON() { return { nextId: this.nextId, items: [...this.map.values()] }; }

  load(data) {
    const ids = [...this.map.keys()];
    this.map.clear(); this._byType = null;
    for (const id of ids) this._emit(id, null);
    this.nextId = data?.nextId || 1;
    for (const r0 of data?.items || []) { const r = this.upgrade(r0); this.map.set(r.id, r); this._emit(r.id, r); this.nextId = Math.max(this.nextId, r.id + 1); }
  }
}
