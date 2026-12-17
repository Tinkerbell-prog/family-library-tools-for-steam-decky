# Build the release zip that Decky Loader installs:
#   out/family-library-tools-for-steam.zip
#     family-library-tools-for-steam/
#       plugin.json, package.json, main.py, dist/index.js(.map), LICENSE, README.md,
#       THIRD_PARTY_NOTICES.md, licenses/decky-api-LGPL-2.1.txt
# Run `pnpm build` first (`pnpm package` does both).
import os
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER = "family-library-tools-for-steam"
OUT = os.path.join(ROOT, "out", FOLDER + ".zip")
FILES = {
    "plugin.json": "plugin.json",
    "package.json": "package.json",
    "main.py": "main.py",
    "dist/index.js": "dist/index.js",
    "dist/index.js.map": "dist/index.js.map",
    "LICENSE": "LICENSE",
    "README.md": "README.md",
    "THIRD_PARTY_NOTICES.md": "THIRD_PARTY_NOTICES.md",
    "licenses/decky-api-LGPL-2.1.txt": "node_modules/@decky/api/LICENSE",
}
# A fixed date, so the same files always give the same zip.
STAMP = (2026, 1, 1, 0, 0, 0)


def main():
    missing = [src for src in FILES.values() if not os.path.isfile(os.path.join(ROOT, src))]
    if missing:
        sys.exit("Missing: " + ", ".join(missing) + " (run pnpm build first)")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        for name, src in FILES.items():
            info = zipfile.ZipInfo(f"{FOLDER}/{name}", STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            with open(os.path.join(ROOT, src), "rb") as f:
                z.writestr(info, f.read())
    print(f"Wrote {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
