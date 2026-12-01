const assert = require("node:assert/strict");
const test = require("node:test");
const core = require("../src/core.js");

const criteria = { cap: 750000, audience: "putra", bathRequired: true, readyRequired: true, asOf: "2026-12-02" };
const room = { id: "satu", name: "Kamar Satu", area: "Contoh", rent: 650000, fees: 50000, deposit: 200000,
  type: "campur", bath: "inside", availability: "ready", checked: "2026-12-01", notes: "" };
const inspect = (changes, filters = {}) => core.inspect({ ...room, ...changes }, { ...criteria, ...filters });

test("anggaran bulanan dan dana bulan pertama dihitung terpisah", () => {
  const result = inspect({ fees: 100000 });
  assert.equal(result.monthly, 750000);
  assert.equal(result.initial, 950000);
  assert.equal(result.state, "fit");
  assert.equal(inspect({ deposit: null }).initial, null);
  assert.equal(inspect({ deposit: null }).state, "fit");
});

test("nominal kosong belum memenuhi syarat, nol diketahui, subtotal yang sudah berlebih gagal", () => {
  const incomplete = inspect({ fees: null });
  assert.equal(incomplete.lower, 650000);
  assert.equal(incomplete.monthly, null);
  assert.equal(incomplete.initial, null);
  assert.equal(incomplete.state, "pending");
  assert.equal(inspect({ fees: 0 }).state, "fit");
  assert.equal(inspect({ rent: 780000, fees: null }).state, "fail");
  assert.equal(inspect({ rent: null, fees: 780000 }).state, "fail");
});

test("catatan tersedia tujuh hari diterima, kedaluwarsa atau masa depan harus dikonfirmasi", () => {
  assert.equal(inspect({ checked: "2026-11-25" }).state, "fit");
  for (const checked of ["2026-11-24", "", "2026-12-03"]) {
    assert.equal(inspect({ checked }).state, "pending");
  }
  assert.equal(inspect({ availability: "full" }).state, "fail");
  assert.equal(inspect({ availability: "full", checked: "2026-11-24" }).state, "pending");
  assert.equal(inspect({ availability: "unknown" }).state, "pending");
  assert.equal(inspect({ availability: "full" }, { readyRequired: false }).state, "fit");
});

test("kegagalan syarat yang diketahui lebih tegas daripada informasi yang hilang", () => {
  const result = inspect({ bath: "shared", fees: null, type: "unknown" });
  assert.equal(result.state, "fail");
  assert.equal(result.failures.length, 1);
  assert.equal(result.missing.length, 2);
  assert.equal(inspect({ bath: "unknown" }).state, "pending");
  assert.equal(inspect({ type: "putri" }).state, "fail");
  assert.equal(inspect({ type: "putra" }).state, "fit");
});

test("tolak tanggal palsu, nominal longgar, jenis salah, dan ID ganda", () => {
  for (const value of ["-1", "7.000", "1e3", "1,5", "100000001", "   "]) {
    assert.throws(() => core.parseMoney(value, "Sewa", 1));
  }
  assert.equal(core.parseMoney("", "Tambahan", 0, true), null);
  assert.equal(core.parseMoney("0", "Tambahan", 0, true), 0);
  assert.throws(() => core.normalizeRoom({ ...room, checked: "2026-02-30" }), /tanggal valid/);
  assert.throws(() => core.normalizeRoom({ ...room, type: "constructor" }), /Tipe kos/);
  assert.throws(() => core.decodePlan(JSON.stringify({ version: 1, criteria, rooms: [room, room] })), /ID kandidat ganda/);
  assert.throws(() => core.decodePlan("é".repeat(33000)), /64 KiB/);
});

test("JSON dan CSV deterministik, status diurutkan, tanda kutip ditangani", () => {
  const plan = core.normalizePlan({ version: 1, criteria, rooms: [
    { ...room, id: "z", fees: null },
    { ...room, id: "d", bath: "shared" },
    { ...room, id: "c" },
    { ...room, id: "b", name: '=Kos "Contoh"' },
  ] });
  const reloaded = core.decodePlan(JSON.stringify(plan));
  assert.deepEqual(reloaded, plan);
  assert.deepEqual(core.review(plan).map(x => x.room.id), ["b", "c", "z", "d"]);
  assert.equal(core.toCsv(plan), core.toCsv(reloaded));
  assert.ok(core.toCsv(plan).includes('"' + "'=Kos " + '""Contoh"""'));
});
