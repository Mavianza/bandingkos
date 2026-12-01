"use strict";

const { createApp, ref, computed, nextTick } = Vue;
const core = globalThis.KosCore;
const STORE = "bandingkos.plan.v1";
const rupiahFormat = new Intl.NumberFormat("id-ID");
const rupiah = amount => "Rp " + rupiahFormat.format(amount);

function today() {
  const day = new Date();
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(value => String(value).padStart(2,"0")).join("-");
}

function criteriaForEditor(criteria) {
  return { ...criteria, cap: String(criteria.cap) };
}

function example() {
  const base = { type: "campur", bath: "inside", availability: "ready", checked: "2026-12-01",
    fees: 0, deposit: 0, notes: "" };
  return { version: 1, criteria: { cap: 750000, asOf: "2026-12-02", audience: "putra", bathRequired: true, readyRequired: true }, rooms: [
    { ...base, id: "a", name: "Pondok Pagi", area: "Contoh · dekat kampus", rent: 650000, fees: 50000,
      deposit: 150000, notes: "Simulasi tambahan bulanan Rp50.000." },
    { ...base, id: "b", name: "Rumah Sore", area: "Contoh · gang tenang", rent: 620000, fees: null, deposit: null },
    { ...base, id: "c", name: "Paviliun Langit", area: "Contoh · dekat halte", rent: 780000, fees: null, deposit: 100000 },
    { ...base, id: "d", name: "Kamar Halaman", area: "Contoh · area pasar", rent: 600000, checked: "2026-11-22" },
  ] };
}

function download(text, name, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

createApp({
  setup() {
    let version = 0;
    let initial = { version: 1, criteria: { cap: 750000, asOf: today(), audience: "any", bathRequired: false, readyRequired: false }, rooms: [] };
    const message = ref("Tambahkan kos atau muat contoh untuk memulai.");
    const storage = ref("Perubahan disimpan di browser. Simpan JSON untuk cadangan.");
    try {
      const saved = localStorage.getItem(STORE);
      if (saved) {
        initial = core.decodePlan(saved);
        message.value = "Daftar kandidat terakhir dimuat.";
      }
    } catch {
      storage.value = "Penyimpanan browser belum dapat dibuka. Cadangan JSON tetap bisa dipakai.";
    }
    const plan = ref(initial);
    const criteriaDraft = ref(criteriaForEditor(initial.criteria));
    const roomDraft = ref({});
    const dialog = ref(null);
    const editing = ref(null);
    const roomError = ref("");
    const filter = ref("all");
    const importing = ref(false);
    const isError = ref(false);
    const filters = [
      { key: "all", label: "Semua" }, { key: "fit", label: "Cocok" },
      { key: "pending", label: "Perlu konfirmasi" }, { key: "fail", label: "Di luar kriteria" },
    ];
    const outcomes = computed(() => core.review(plan.value));
    const counts = computed(() => {
      const totals = { all: outcomes.value.length, fit: 0, pending: 0, fail: 0 };
      for (const entry of outcomes.value) totals[entry.state]++;
      return totals;
    });
    const visible = computed(() => filter.value === "all" ? outcomes.value : outcomes.value.filter(x => x.state === filter.value));

    function report(text, error = false) {
      message.value = text;
      isError.value = error;
    }

    function commit(next, text, reset = false) {
      plan.value = core.normalizePlan(next);
      version++;
      if (reset) {
        criteriaDraft.value = criteriaForEditor(plan.value.criteria);
        filter.value = "all";
      }
      try {
        localStorage.setItem(STORE, JSON.stringify(plan.value));
        storage.value = "Daftar tersimpan di browser. Simpan JSON untuk memindahkannya.";
      } catch {
        storage.value = "Penyimpanan browser tidak tersedia. Cadangkan dengan Simpan JSON.";
      }
      report(text);
    }

    function applyCriteria() {
      try {
        const draft = criteriaDraft.value;
        const criteria = core.normalizeCriteria({ ...draft, cap: core.parseMoney(draft.cap, "Batas bulanan", 1) });
        commit({ ...plan.value, criteria }, "Kriteria diterapkan.");
      } catch (error) { report(error.message, true); }
    }

    function loadExample() {
      if (plan.value.rooms.length && !confirm("Ganti daftar kandidat dengan contoh fiktif?")) return;
      commit(example(), "Contoh fiktif dimuat. Tanggal cek diambil dari data contoh.", true);
    }

    async function openRoom(room) {
      if (!room && plan.value.rooms.length >= core.MAX_ROOMS) {
        report("Daftar sudah memuat 60 kandidat.", true);
        return;
      }
      editing.value = room?.id ?? null;
      roomError.value = "";
      roomDraft.value = room ? {
        ...room, rent: String(room.rent ?? ""), fees: String(room.fees ?? ""), deposit: String(room.deposit ?? ""),
      } : { id: "", name: "", area: "", rent: "", fees: "", deposit: "", type: "unknown",
        bath: "unknown", availability: "unknown", checked: "", notes: "" };
      await nextTick();
      dialog.value.showModal();
    }

    function saveRoom() {
      try {
        const draft = roomDraft.value;
        const room = core.normalizeRoom({
          ...draft, id: editing.value ?? crypto.randomUUID(),
          rent: core.parseMoney(draft.rent, "Sewa", 1, true),
          fees: core.parseMoney(draft.fees, "Tambahan bulanan", 0, true),
          deposit: core.parseMoney(draft.deposit, "Dana satu kali", 0, true),
        });
        const rooms = editing.value ? plan.value.rooms.map(x => x.id === editing.value ? room : x) : [...plan.value.rooms, room];
        commit({ ...plan.value, rooms }, "Kandidat disimpan.");
        filter.value = "all";
        dialog.value.close();
      } catch (error) { roomError.value = error.message; }
    }

    function removeRoom() {
      if (!editing.value || !confirm("Hapus kandidat dari daftar?")) return;
      commit({ ...plan.value, rooms: plan.value.rooms.filter(x => x.id !== editing.value) }, "Kandidat dihapus.");
      dialog.value.close();
    }

    async function importJson(event) {
      const input = event.currentTarget;
      const file = input.files[0];
      input.value = "";
      if (!file || importing.value) return;
      importing.value = true;
      const readingVersion = version;
      report("Memeriksa cadangan…");
      try {
        if (file.size > core.MAX_BYTES) throw new Error("Cadangan melebihi 64 KiB.");
        const incoming = core.decodePlan(await file.text());
        if (version !== readingVersion) throw new Error("Daftar berubah saat berkas dibaca. Pilih ulang cadangan.");
        if (plan.value.rooms.length && !confirm("Ganti daftar dan kriteria dengan isi cadangan?")) {
          report("Impor dibatalkan. Daftar masih tersedia."); return;
        }
        const wasEditing = dialog.value.open;
        commit(incoming, "Cadangan dibuka.", true);
        if (wasEditing) dialog.value.close();
      } catch (error) {
        report(error.message + " Daftar masih tersedia.", true);
      } finally { importing.value = false; }
    }

    function exportCsv() { download("\uFEFF" + core.toCsv(plan.value), "bandingkos.csv", "text/csv;charset=utf-8"); }
    function exportJson() { download(JSON.stringify(plan.value, null, 2) + "\n", "bandingkos.json", "application/json"); }
    return { plan, criteriaDraft, roomDraft, dialog, editing, roomError, filter, importing, isError, message,
      storage, filters, counts, visible, rupiah, applyCriteria, loadExample, openRoom, saveRoom, removeRoom, importJson,
      exportCsv, exportJson, statusLabels: core.STATUS, types: core.TYPES, baths: core.BATHS, availability: core.AVAILABILITY };
  },
}).mount("#app");
