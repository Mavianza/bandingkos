import csv
import io
import json
import os
from pathlib import Path
import unittest

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class BandingKosIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.driver = sync_playwright().start()
        cls.addClassCleanup(cls.driver.stop)
        cls.browser = cls.driver.chromium.launch(executable_path=os.getenv("BANDINGKOS_CHROMIUM"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context(offline=True, accept_downloads=True, viewport={"width": 1366, "height": 768})
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.errors = []
        self.external = []
        self.page.on("pageerror", lambda value: self.errors.append(str(value)))
        self.page.on("request", lambda value: self.external.append(value.url) if value.url.startswith(("http:", "https:")) else None)
        self.page.goto((ROOT / "BandingKos.html").as_uri())
        expect(self.page.locator("#status")).to_be_visible()

    def tearDown(self):
        self.assertEqual(self.errors, [])
        self.assertEqual(self.external, [])

    def shot(self, filename, full=False):
        directory = os.getenv("BANDINGKOS_SCREENSHOTS")
        if directory:
            self.page.screenshot(path=Path(directory) / filename, type="jpeg", quality=80, full_page=full, animations="disabled")

    def demo(self):
        self.page.get_by_role("button", name="Muat contoh", exact=True).click()
        expect(self.page.locator(".room")).to_have_count(4)

    def download(self, name, filename):
        with self.page.expect_download() as action:
            self.page.get_by_role("button", name=name, exact=True).click()
        self.assertEqual(action.value.suggested_filename, filename)
        return action.value.path().read_bytes()

    def test_demo_filter_exact_cash_and_reload(self):
        expect(self.page.locator("#empty")).to_contain_text("Belum ada kandidat")
        expect(self.page.get_by_role("button", name="Unduh CSV")).to_be_disabled()
        self.shot("awal.jpg")
        self.demo()
        self.shot("desktop.jpg", full=True)
        self.page.get_by_role("button", name="Cocok 1", exact=True).press("Enter")
        result = self.page.locator(".room")
        expect(result).to_have_count(1)
        expect(result).to_contain_text("Rp 700.000")
        expect(result).to_contain_text("Rp 850.000")
        self.page.get_by_role("button", name="Perlu konfirmasi 2").click()
        expect(result).to_have_count(2)
        expect(result.first).to_contain_text("Ketersediaan perlu dicek ulang")
        data = self.download("Unduh CSV", "bandingkos.csv")
        rows = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
        self.assertEqual([r["Hasil"] for r in rows], ["Cocok", "Perlu konfirmasi", "Perlu konfirmasi", "Di luar kriteria"])
        self.page.reload()
        expect(self.page.locator(".room")).to_have_count(4)
        self.assertEqual(self.download("Unduh CSV", "bandingkos.csv"), data)

    def test_invalid_import_and_edit_keep_last_report(self):
        self.demo()
        original = self.download("Unduh CSV", "bandingkos.csv")
        backup = self.download("Simpan JSON", "bandingkos.json")
        broken = json.loads(backup)
        broken["rooms"].append(broken["rooms"][0])
        with self.page.expect_file_chooser() as picker:
            self.page.get_by_role("button", name="Buka JSON").click()
        picker.value.set_files({"name": "invalid.json", "mimeType": "application/json", "buffer": json.dumps(broken).encode()})
        expect(self.page.locator("#status")).to_contain_text("ID kandidat ganda")
        self.page.evaluate("window.scrollTo(0, 0)")
        self.shot("validasi.jpg")
        self.assertEqual(self.download("Unduh CSV", "bandingkos.csv"), original)
        self.page.get_by_role("button", name="Ubah Rumah Sore", exact=True).click()
        self.page.locator("#fees").fill("45000")
        self.page.get_by_role("button", name="Simpan kandidat").click()
        expect(self.page.locator(".room[data-state=fit]")).to_have_count(2)
        self.page.once("dialog", lambda dlg: dlg.accept())
        self.page.locator("#file").set_input_files({"name": "cadangan.json", "mimeType": "application/json", "buffer": backup})
        expect(self.page.locator("#status")).to_have_text("Cadangan dibuka.")
        self.assertEqual(self.download("Unduh CSV", "bandingkos.csv"), original)

    def test_add_delete_and_mobile(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.page.get_by_role("button", name="Tambah kos").click()
        expect(self.page.locator("#name")).to_be_focused()
        self.page.locator("#name").fill("Contoh Satu")
        self.page.locator("#rent").fill("650000")
        self.page.locator("#fees").fill("0")
        self.page.locator("#deposit").fill("0")
        self.page.get_by_role("button", name="Simpan kandidat").click()
        expect(self.page.locator(".room[data-state=fit]")).to_have_count(1)
        self.page.locator("#cap").fill("600000")
        self.page.get_by_role("button", name="Terapkan kriteria").click()
        expect(self.page.locator(".room[data-state=fail]")).to_have_count(1)
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth === innerWidth"))
        self.page.locator("#rooms-title").evaluate("(node) => node.scrollIntoView({block:'start'})")
        self.shot("ponsel.jpg")
        self.page.set_viewport_size({"width": 320, "height": 740})
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth === innerWidth"))
        self.page.get_by_role("button", name="Ubah Contoh Satu", exact=True).click()
        self.page.once("dialog", lambda dlg: dlg.accept())
        self.page.get_by_role("button", name="Hapus kandidat").click()
        expect(self.page.locator("#empty")).to_be_visible()


if __name__ == "__main__":
    unittest.main(verbosity=2)
