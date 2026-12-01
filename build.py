"""Merakit aplikasi Vue lokal menjadi satu HTML siap dibuka."""
from pathlib import Path
import sys

root = Path(__file__).resolve().parent
source = root / "src"
library = root / "node_modules/vue/dist/vue.global.prod.js"
template = (source / "page.html").read_text(encoding="utf-8")
css = (source / "style.css").read_text(encoding="utf-8")
scripts = [library, source / "core.js", source / "app.js"]
inline = "\n".join(
    "<script>\n" + script.read_text(encoding="utf-8").replace("</script", "<\\/script") + "\n</script>"
    for script in scripts
)
html = template.replace("<!-- STYLES -->", "<style>\n" + css + "\n</style>").replace("<!-- SCRIPTS -->", inline)
output = root / "BandingKos.html"
if "--check" in sys.argv:
    if output.read_bytes() != html.encode("utf-8"):
        raise SystemExit("BandingKos.html berbeda dari sumber. Jalankan python build.py.")
    print("HTML sama dengan hasil build dari sumber.")
else:
    output.write_bytes(html.encode("utf-8"))
    print("BandingKos.html siap dibuka.")
