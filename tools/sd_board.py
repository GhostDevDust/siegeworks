"""The board's painted ground and the fortress pieces, by the local Stable Diffusion (ComfyUI, DreamShaper 8).

  python tools/sd_board.py              everything missing -> art/board/<name>.jpg and art/cards/<fort piece>.jpg
  python tools/sd_board.py bb fs        just these (re-paints them)
  python tools/sd_board.py bb --seed 7  a different roll

Start ComfyUI first (see the stable-diffusion memory). The game falls back to plain colours without these.
"""
import sys, time, zlib
from pathlib import Path
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent))
import sd_cards as sd

ROOT = Path(__file__).resolve().parent.parent
BOARD = ROOT / "art" / "board"; BOARD.mkdir(parents=True, exist_ok=True)
MAP = ("top-down view, painted fantasy strategy game map texture, flat ground seen from directly above, no horizon, "
       "no buildings, no people, evenly lit, highly detailed, ")
# name: (prompt, width, height, crop to (w, h) or None, where it goes)
JOBS = {
    "field": (MAP + "a muddy battlefield road with trampled grass, puddles, stones and scattered arrows", 768, 256, (768, 154), BOARD),
    "bb": (MAP + "an ancient greek courtyard floor, cracked white marble and sandstone tiles, bronze inlays, red banners fallen on the stones", 768, 448, None, BOARD),
    "fs": (MAP + "alien hive ground, purple organic biomass with glowing teal veins and small spore pods, slimy", 768, 448, None, BOARD),
    "mc": (MAP + "a dark steel factory floor, riveted metal deck plates, orange hazard stripes, oil stains and grates", 768, 448, None, BOARD),
    "moat": (MAP + "dark green castle moat water with ripples and lily pads", 512, 512, None, BOARD),
    "f_palisade": ("fantasy game icon, a wooden palisade wall of sharpened logs, " + sd.STYLE["w"], 512, 512, None, sd.OUT),
    "f_wall": ("fantasy game icon, a thick stone castle wall segment with battlements, " + sd.STYLE["w"], 512, 512, None, sd.OUT),
    "f_tower": ("fantasy game icon, a tall stone watchtower with an archer on top, " + sd.STYLE["w"], 512, 512, None, sd.OUT),
    "f_gate": ("fantasy game icon, a castle gatehouse with a raised iron portcullis, " + sd.STYLE["w"], 512, 512, None, sd.OUT),
    "f_oil": ("fantasy game icon, a big iron cauldron of boiling oil on top of a castle wall, steam and fire, " + sd.STYLE["w"], 512, 512, None, sd.OUT),
    "f_banner": ("fantasy game icon, a tall red war banner on a pole planted in the ground, flapping in the wind, " + sd.STYLE["w"], 512, 512, None, sd.OUT),
    "f_nest": ("fantasy game icon, a wooden catapult on a round stone platform, " + sd.STYLE["w"], 512, 512, None, sd.OUT),
    "f_spikes": ("fantasy game icon, a hidden pit trap full of sharp wooden spikes, " + sd.STYLE["w"], 512, 512, None, sd.OUT),
    "f_snare": ("fantasy game icon, a rope snare trap hidden in leaves on the ground, " + sd.STYLE["w"], 512, 512, None, sd.OUT),
}

def run(name, seed):
    prompt, w, h, crop, out = JOBS[name]
    wf = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "DreamShaper_8_pruned.safetensors"}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["1", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": sd.NEG + ", perspective, horizon, sky, building, person", "clip": ["1", 1]}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
        "6": {"class_type": "VAELoader", "inputs": {"vae_name": "vae-ft-mse-840000-ema-pruned.safetensors"}},
        "7": {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["5", 0],
              "seed": seed, "steps": 24, "cfg": 7.0, "sampler_name": "dpmpp_2m", "scheduler": "karras", "denoise": 1.0}},
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["7", 0], "vae": ["6", 0]}},
        "9": {"class_type": "SaveImage", "inputs": {"images": ["8", 0], "filename_prefix": "siegeworks-board"}},
    }
    pid = sd.post("/prompt", {"prompt": wf})["prompt_id"]
    import json, urllib.request
    while True:
        time.sleep(2)
        hist = json.loads(urllib.request.urlopen(f"{sd.API}/history/{pid}").read())
        if pid in hist:
            st = hist[pid].get("status", {})
            if st.get("status_str") == "error": raise RuntimeError(json.dumps(st)[:600])
            o = hist[pid]["outputs"]["9"]["images"][0]
            data = urllib.request.urlopen(f"{sd.API}/view?filename={o['filename']}&subfolder={o['subfolder']}&type=output").read()
            raw = sd.RAW / f"{name}-{seed}.png"; raw.write_bytes(data)
            im = Image.open(raw).convert("RGB")
            if crop:
                cw, ch = crop; x, y = (im.width - cw) // 2, (im.height - ch) // 2
                im = im.crop((x, y, x + cw, y + ch))
            if out == sd.OUT: im = im.resize((384, 384), Image.LANCZOS)
            im.save(out / f"{name}.jpg", quality=84)
            return

if __name__ == "__main__":
    args = sys.argv[1:]
    seed = None
    if "--seed" in args: i = args.index("--seed"); seed = int(args[i + 1]); del args[i:i + 2]
    todo = args or [n for n, j in JOBS.items() if not (j[4] / f"{n}.jpg").exists()]
    sd.wait_for_comfy()
    for k, name in enumerate(todo):
        s = seed if seed is not None else zlib.crc32(name.encode()) % 100000
        t = time.time(); run(name, s); print(f"[{k + 1}/{len(todo)}] {name} seed {s} ({time.time() - t:.0f}s)", flush=True)
