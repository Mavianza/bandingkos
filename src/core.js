(function () {
  "use strict";
  const MAX_ROOMS = 60;
  const MAX_BYTES = 65536;
  const MAX_RUPIAH = 100000000;
  const FRESH_DAYS = 7;
  const TYPES = { putra: "Putra", campur: "Campur", putri: "Putri", unknown: "Belum diketahui" };
  const BATHS = { inside: "Dalam", shared: "Luar/berbagi", unknown: "Belum diketahui" };
  const AVAILABILITY = { ready: "Tersedia", full: "Penuh", unknown: "Belum diketahui" };
  const STATUS = { fit: "Cocok", pending: "Perlu konfirmasi", fail: "Di luar kriteria" };

  function expectObject(value, message) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(message);
    return value;
  }

  function text(value, name, max, required = false) {
    if (typeof value !== "string") throw new Error(name + " harus berupa teks.");
    const clean = value.trim();
    if (clean.length > max || (required && !clean) || /[\u0000-\u001f\u007f-\u009f]/u.test(clean)) {
      throw new Error(name + " harus satu baris, maksimal " + max + " karakter" + (required ? " dan wajib diisi." : "."));
    }
    return clean;
  }

  function money(value, label, min = 0) {
    if (!Number.isInteger(value) || value < min || value > MAX_RUPIAH) {
      throw new Error(label + " harus bilangan bulat antara " + min + " dan 100.000.000 rupiah.");
    }
    return value;
  }

  function parseMoney(value, label, min = 0, optional = false) {
    const clean = value.trim();
    if (!clean && optional) return null;
    return money(/^\d{1,9}$/u.test(clean) ? Number(clean) : NaN, label, min);
  }

  function dateStamp(value, label) {
    if (typeof value !== "string" || !/^(?:20\d{2}|2100)-\d{2}-\d{2}$/u.test(value)) {
      throw new Error(label + " harus tanggal valid antara tahun 2000 dan 2100.");
    }
    const stamp = Date.parse(value + "T00:00:00Z");
    if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== value) {
      throw new Error(label + " harus tanggal valid antara tahun 2000 dan 2100.");
    }
    return stamp;
  }

  function option(value, choices, label) {
    if (typeof value !== "string" || !Object.hasOwn(choices, value)) throw new Error(label + " tidak dikenal.");
    return value;
  }

  function normalizeCriteria(raw) {
    const c = expectObject(raw, "Kriteria tidak lengkap.");
    dateStamp(c.asOf, "Tanggal acuan");
    if (typeof c.bathRequired !== "boolean" || typeof c.readyRequired !== "boolean") {
      throw new Error("Pilihan syarat harus bernilai ya atau tidak.");
    }
    return {
      cap: money(c.cap, "Batas bulanan", 1), asOf: c.asOf,
      audience: option(c.audience, { any: "", putra: "", putri: "" }, "Tipe penghuni"),
      bathRequired: c.bathRequired, readyRequired: c.readyRequired,
    };
  }

  function normalizeRoom(raw) {
    const r = expectObject(raw, "Data kandidat tidak lengkap.");
    const id = text(r.id, "ID", 64, true);
    if (!/^[a-z0-9-]+$/u.test(id)) throw new Error("Format ID kandidat tidak valid.");
    if (r.checked !== "") dateStamp(r.checked, "Tanggal cek");
    return {
      id, name: text(r.name, "Nama kos", 48, true), area: text(r.area, "Area", 50),
      rent: r.rent === null ? null : money(r.rent, "Sewa", 1),
      fees: r.fees === null ? null : money(r.fees, "Tambahan bulanan"),
      deposit: r.deposit === null ? null : money(r.deposit, "Dana satu kali"),
      type: option(r.type, TYPES, "Tipe kos"), bath: option(r.bath, BATHS, "Kamar mandi"),
      availability: option(r.availability, AVAILABILITY, "Ketersediaan"), checked: r.checked,
      notes: text(r.notes, "Catatan", 160),
    };
  }

  function normalizePlan(raw) {
    const p = expectObject(raw, "Cadangan harus berisi rencana BandingKos.");
    if (p.version !== 1 || !Array.isArray(p.rooms) || p.rooms.length > MAX_ROOMS) {
      throw new Error("Cadangan harus berformat BandingKos versi 1 dengan maksimal 60 kandidat.");
    }
    const rooms = Array.from(p.rooms, normalizeRoom);
    if (new Set(rooms.map(x => x.id)).size !== rooms.length) throw new Error("Cadangan memiliki ID kandidat ganda.");
    return { version: 1, criteria: normalizeCriteria(p.criteria), rooms };
  }

  function decodePlan(value) {
    if (typeof value !== "string" || new TextEncoder().encode(value).length > MAX_BYTES) {
      throw new Error("Cadangan melebihi 64 KiB.");
    }
    let raw;
    try { raw = JSON.parse(value.replace(/^\uFEFF/u, "")); }
    catch { throw new Error("Cadangan bukan JSON yang valid."); }
    return normalizePlan(raw);
  }

  function inspect(room, criteria) {
    const lower = (room.rent ?? 0) + (room.fees ?? 0);
    const monthly = room.rent === null || room.fees === null ? null : lower;
    const initial = monthly === null || room.deposit === null ? null : monthly + room.deposit;
    const failures = [];
    const missing = [];
    if (lower > criteria.cap) failures.push("Biaya bulanan yang diketahui melewati batas.");
    else {
      if (room.rent === null) missing.push("Sewa bulanan belum diketahui.");
      if (room.fees === null) missing.push("Tambahan bulanan belum diketahui.");
    }
    if (criteria.audience !== "any") {
      if (room.type === "unknown") missing.push("Tipe penghuni perlu dikonfirmasi.");
      else if (room.type !== criteria.audience && room.type !== "campur") failures.push("Tipe penghuni tidak sesuai.");
    }
    if (criteria.bathRequired) {
      if (room.bath === "unknown") missing.push("Posisi kamar mandi perlu dikonfirmasi.");
      else if (room.bath !== "inside") failures.push("Kamar mandi berada di luar atau berbagi.");
    }
    if (criteria.readyRequired) {
      const age = room.checked ?
        (dateStamp(criteria.asOf, "Tanggal acuan") - dateStamp(room.checked, "Tanggal cek")) / 86400000 : null;
      if (room.availability === "unknown") missing.push("Ketersediaan belum diketahui.");
      else if (age === null || age < 0 || age > FRESH_DAYS) missing.push("Ketersediaan perlu dicek ulang.");
      else if (room.availability === "full") failures.push("Catatan ketersediaan terbaru menyatakan penuh.");
    }
    return { room, monthly, initial, lower, failures, missing, state: failures.length ? "fail" : missing.length ? "pending" : "fit" };
  }

  function review(plan) {
    const rank = { fit: 0, pending: 1, fail: 2 };
    return plan.rooms.map(room => inspect(room, plan.criteria)).sort((a, b) =>
      rank[a.state] - rank[b.state] ||
      (a.monthly ?? Infinity) - (b.monthly ?? Infinity) ||
      a.lower - b.lower ||
      (a.room.id < b.room.id ? -1 : a.room.id === b.room.id ? 0 : 1)
    );
  }

  function toCsv(plan) {
    const quote = value => {
      const raw = String(value ?? "");
      const safe = /^[=+\-@＝＋－＠]/u.test(raw) ? "'" + raw : raw;
      return '"' + safe.replace(/"/g, '""') + '"';
    };
    const headers = ["Nama", "Area", "Sewa (Rp)", "Tambahan (Rp)", "Biaya bulanan (Rp)",
      "Dana satu kali (Rp)", "Dana awal (Rp)", "Tipe", "Kamar mandi", "Ketersediaan",
      "Tanggal cek", "Tanggal acuan", "Hasil", "Alasan", "Catatan"];
    const rows = review(plan).map(({room, monthly, initial, state, failures, missing}) => [
      room.name, room.area, room.rent, room.fees, monthly, room.deposit, initial,
      TYPES[room.type], BATHS[room.bath], AVAILABILITY[room.availability], room.checked,
      plan.criteria.asOf, STATUS[state], [...failures, ...missing].join(" "), room.notes,
    ]);
    return [headers, ...rows].map(row => row.map(quote).join(",")).join("\r\n") + "\r\n";
  }

  const api = { MAX_ROOMS, MAX_BYTES, FRESH_DAYS, TYPES, BATHS, AVAILABILITY, STATUS,
    parseMoney, normalizeCriteria, normalizeRoom, normalizePlan, decodePlan, inspect, review, toCsv };
  if (typeof module === "object") module.exports = api;
  else globalThis.KosCore = api;
})();
