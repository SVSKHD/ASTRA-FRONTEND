#!/usr/bin/env bash
# Build the Fitness 3D assets: Blender (bpy) → glTF, then quantization and content hashes.
#   BPY=/path/to/venv/bin/python tools/fitness3d/build.sh [out=public/fitness3d/v1]
# Needs Python 3.13 with `pip install bpy==5.3.1`, and Node (npx fetches @gltf-transform/cli).
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT="${1:-public/fitness3d/v1}"
BPY="${BPY:-python3}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
"$BPY" tools/fitness3d/build.py "$TMP" | grep -vE "^(ERROR (Draco|MeshOptimizer)|INFO|$)" || true
rm -rf "$OUT" && mkdir -p "$OUT/clips" "$OUT/equipment"
# (Python 3 with Pillow for the stills; STILLS=0 skips them)
# Smaller files without a decoder: KHR_mesh_quantization is read natively by three.js (meshopt
# or Draco would need WebAssembly, which the site's CSP, script-src 'self', does not allow).
# Clips first drop keyframes that a straight line between their neighbours already gives.
GT="npx -y @gltf-transform/cli@4.5.1"
for f in $(cd "$TMP" && find . -name '*.glb' | sed 's#^\./##'); do
  case "$f" in
    clips/*) $GT resample "$TMP/$f" "$TMP/$f.r.glb" >/dev/null && $GT quantize "$TMP/$f.r.glb" "$OUT/$f" >/dev/null ;;
    *) $GT quantize "$TMP/$f" "$OUT/$f" >/dev/null ;;
  esac
done
# stills: the fallback when WebGL is unavailable (start and hardest point of each movement)
if [ "${STILLS:-1}" = 1 ]; then
  "$BPY" tools/fitness3d/build.py "$TMP/stills" --stills >/dev/null
  mkdir -p "$OUT/stills"
  python3 - "$TMP/stills" "$OUT/stills" <<'PY'
import glob, os, sys
from PIL import Image  # pip install pillow (with WebP)
src, dst = sys.argv[1:3]
for f in sorted(glob.glob(os.path.join(src, ".*-0.png"))):
    cid = os.path.basename(f)[1:-6]
    a, b = Image.open(f), Image.open(os.path.join(src, f".{cid}-1.png"))
    out = Image.new("RGBA", (a.width * 2, a.height), (0, 0, 0, 0))
    out.paste(a, (0, 0))
    out.paste(b, (a.width, 0))
    out.save(os.path.join(dst, f"{cid}.webp"), quality=80, method=6)
PY
fi
python3 - "$TMP/manifest.json" "$OUT" <<'PY'
import hashlib, json, os, sys
m = json.load(open(sys.argv[1]))
out = sys.argv[2]
h = lambda p: hashlib.sha256(open(os.path.join(out, p), "rb").read()).hexdigest()[:16]
m["hash"] = {"figure": h("figure.glb")}
for cid, c in m["clips"].items():
    c["hash"] = h(f"clips/{cid}.glb")  # a review applies to these exact bytes
for e in m["equipment"]:
    m["hash"][e] = h(f"equipment/{e}.glb")
json.dump(m, open(os.path.join(out, "manifest.json"), "w"), indent=1)
PY
ls -l "$OUT" "$OUT/clips" "$OUT/equipment" "$OUT/stills" 2>/dev/null | awk '/glb|json/ {s+=$5} END {printf "%d files, %.0f KB\n", NR, s/1024}'
