"""Card art for Siegeworks, painted by the local Stable Diffusion (ComfyUI API, DreamShaper 8, txt2img).

  python tools/sd_cards.py                  every card that has no art yet  -> art/cards/<id>.jpg (+ art/raw/<id>-<seed>.png)
  python tools/sd_cards.py bb_harpy fs_pod  just these (re-paints them)
  python tools/sd_cards.py bb_harpy --seed 77   a different roll for one card
  python tools/sd_cards.py --sheet          contact sheet of everything in art/cards -> art/raw/sheet.jpg

Start ComfyUI first (see the stable-diffusion memory): venv\\Scripts\\python.exe main.py --lowvram --port 8188
The game falls back to its drawn icons for any card without a picture, so art is optional.
"""
import json, sys, time, zlib, urllib.request
from pathlib import Path
from PIL import Image, ImageDraw

API = "http://127.0.0.1:8188"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "art" / "cards"; RAW = ROOT / "art" / "raw"
for d in (OUT, RAW): d.mkdir(parents=True, exist_ok=True)

LEAD = "fantasy trading card illustration, single subject, centered composition, "
STYLE = {
    "bb": "ancient greek mythology, bronze and crimson, marble, torchlight, epic fantasy oil painting, dramatic rim lighting, highly detailed, masterpiece",
    "fs": "alien science fiction, bioluminescent teal and violet glow, dark cosmic background, otherworldly, digital painting, dramatic lighting, highly detailed, masterpiece",
    "mc": "dieselpunk, riveted gunmetal steel, hazard orange stripes, smoke and sparks, industrial, digital painting, dramatic lighting, highly detailed, masterpiece",
    "w": "medieval siege engineering, oak timber and black iron, warm torchlight, smoky battlefield, digital painting, highly detailed, masterpiece",
}
NEG = ("text, letters, words, watermark, signature, logo, frame, border, card frame, blurry, lowres, jpeg artifacts, "
       "deformed, extra limbs, extra heads, bad anatomy, cropped, out of frame, ugly, nsfw, nude, photo, 3d render")

ART = {
    # Bloodbath
    "bb_raider": "a spartan warrior charging with a spear and a round bronze shield, red crested corinthian helmet, crimson cloak",
    "bb_harpy": "a harpy monster diving from a stormy sky, huge dark eagle wings spread wide, sharp talons, wild hair, greek myth creature",
    "bb_centaur": "a greek cavalry rider on a rearing warhorse with a long lance, bronze armor, crimson cloak",
    "bb_minotaur": "a huge minotaur with a bull head and great curved horns holding a double headed axe, muscular, roaring",
    "bb_hoplite": "a greek hoplite soldier standing firm behind a large round bronze shield with a spear, crested helmet",
    "bb_archer": "a greek archer on top of a marble wall drawing a bronze bow, crested helmet, arrows",
    "bb_zeus": "zeus king of the gods with a white beard holding a crackling lightning bolt, storm clouds, glowing eyes",
    "bb_ares": "ares god of war with a blazing red aura, bronze helmet, sword raised, battlefield on fire",
    "bb_aegis": "a golden round shield with a gorgon face emblem glowing with divine light, floating, sacred",
    "bb_offering": "a bronze ritual chalice overflowing with blood on a stone altar, candles, dark temple",
    "bb_trojan": "a giant wooden trojan horse on big wheels in front of city walls",
    "bb_greekfire": "a bronze siphon on a wooden mount spraying a long jet of greek fire, roaring flames",
    "leader_bb": "portrait of a battle scarred greek champion warlord with a crimson cloak and a golden laurel wreath, bronze armor",
    # Farsiders
    "fs_skitter": "a small alien insect creature with many thin legs and glowing eyes, skittering, glossy chitin",
    "fs_stalker": "a tall shadowy alien stalker with a translucent void body, glowing violet eyes, long claws",
    "fs_ripper": "an alien bio drone with spinning bone blades hovering in the air, glowing core",
    "fs_lancer": "an alien warrior aiming a gravity lance that fires a swirling violet energy beam",
    "fs_brood": "a bloated alien brood mother queen with glowing egg sacs, insectoid, hatching young",
    "fs_spore": "an alien fungal turret pod spitting glowing green spores, organic tower",
    "fs_barrier": "a shimmering hexagonal psionic energy barrier wall, glowing violet membrane",
    "fs_node": "a pulsing alien hive crystal structure with organic tendrils, glowing teal",
    "fs_hijack": "an alien parasite with tentacles gripping a soldier's helmet, glowing mind control rays",
    "fs_abduct": "a flying saucer abducting a warrior in a bright tractor beam at night",
    "fs_blink": "a swirling teleportation portal tearing open space, violet and teal energy",
    "fs_mutagen": "a glass vial of glowing green alien mutagen liquid, bubbling, held in a clawed hand",
    "fs_pod": "a glowing organic alien egg pod vehicle standing on insect legs, pulsing teal veins, biomechanical shell",
    "fs_lance": "an alien plasma cannon firing a long beam of violet plasma",
    "fs_legs": "long spidery alien legs made of chitin and sinew, walking machine",
    "leader_fs": "a giant alien overmind brain floating in the void with many glowing eyes and tendrils, cosmic horror",
    # Mech
    "mc_rivet": "a riveted steel robot soldier with a rifle, armored dieselpunk trooper, glowing visor",
    "mc_drone": "a small flying scout drone with propellers and a single camera eye",
    "mc_rocket": "a heavy robot trooper firing a rocket launcher from its shoulder, smoke trail",
    "mc_jugg": "a colossal armored war robot juggernaut with huge fists and smoke stacks, stomping forward",
    "mc_gatling": "a heavy gatling gun turret on a steel bunker, spinning barrels, muzzle flash",
    "mc_tesla": "a tesla coil pylon crackling with electric arcs, steel tower, lightning",
    "mc_wall": "a massive riveted steel bunker wall fortification with hazard stripes and gun slits, no people, front view",
    "mc_repair": "a small repair robot with wrench arms welding with bright sparks",
    "mc_overclock": "a pressure gauge with the needle in the red zone, overheated glowing pipes, steam bursting",
    "mc_emp": "a blue electromagnetic pulse shockwave ring expanding over machines, electric",
    "mc_foreman": "a robot foreman wearing a yellow hard hat holding blueprints, factory",
    "mc_chassis": "an empty steel war machine chassis frame on a factory floor, rivets, unfinished vehicle",
    "mc_treads": "heavy steel tank treads, caterpillar tracks, mud",
    "mc_rockets": "a rocket pod launcher with a rack of missiles firing, smoke",
    "mc_reactor": "a glowing orange reactor core inside steel housing, heat glow, pipes",
    "leader_mc": "portrait of a sleek commander robot with a single glowing red eye and a long steel cape",
    # Workshop (any faction)
    "w_frame": "an unfinished wooden siege engine frame, timber beams and iron bolts",
    "w_wheels": "a pair of big wooden spoked wheels with iron rims on an axle",
    "w_catapult": "a medieval wooden trebuchet siege engine with a long throwing arm, standing alone on a hill, no people, side view",
    "w_ram": "a medieval battering ram, a huge tree trunk with an iron ram head hanging on chains from a wooden roofed frame on wheels",
    "w_ballista": "a giant wooden crossbow siege weapon on a wheeled wooden mount loaded with a long iron bolt, no people, side view",
    "w_plating": "riveted iron armor plates, heavy metal shield panels",
    # Round two: Kings, the Hivemind, the Colossus, and cards to unlock
    "fs_synapse": "a pulsing alien brain-like hive node on a fleshy stalk, glowing teal veins, psychic energy, hivemind",
    "mc_legs": "two giant armored robot legs, a walking machine, huge mechanical legs, super robot part, front view",
    "mc_hull": "a giant robot chest module with a glowing reactor core in the middle, armored, super robot part",
    "mc_drill": "a giant robot arm with a huge spinning drill for a hand, armored, super robot part",
    "mc_cannon": "a giant robot arm with a long heavy cannon barrel for a hand, armored, super robot part",
    "mc_colossus": "a towering giant super robot built from armored machines, a drill arm and a cannon arm, glowing reactor chest, heroic pose over city ruins",
    "bb_myrmidon": "a scarred greek veteran warrior with a bronze helmet and a bloodied sword, battle hardened",
    "bb_pegasus": "a greek knight riding a white winged horse through the clouds holding a spear",
    "bb_cyclops": "a giant one-eyed cyclops hurling a boulder, greek myth monster",
    "bb_medusa": "medusa the gorgon with live snakes for hair and glowing eyes, greek myth",
    "bb_sandals": "golden winged sandals glowing with divine light, feathered wings, artifact on a marble pedestal",
    "bb_shieldwall": "a wall of overlapping bronze round shields and long spears, phalanx formation seen from the front",
    "bb_amazon": "an amazon warrior woman archer with a bronze bow, greek myth, armored",
    "bb_oracle": "the oracle of delphi, a veiled priestess over a smoking bronze tripod, visions in the smoke",
    "fs_swarm": "a swarm of small alien insect creatures pouring out of a glowing hive, many legs",
    "fs_ravager": "a winged psionic alien ravager with glowing violet eyes and bone blades, flying",
    "fs_stasis": "a sphere of frozen time, an alien stasis field trapping soldiers in teal light",
    "fs_spitter": "an alien creature spitting glowing green acid from its jaws, insectoid",
    "fs_leech": "an alien neural leech parasite with tendrils and a glowing mouth",
    "fs_mothership": "a colossal alien mothership hovering over a burning city, glowing violet lights",
    "fs_tyrant": "a huge alien hive tyrant monster with bone scythe arms and an armored carapace, towering",
    "mc_battery": "a missile battery launcher firing a salvo of rockets from a steel bunker",
    "mc_shieldgen": "a shield generator tower projecting a blue energy dome, steel machinery",
    "mc_thrusters": "giant robot jet thrusters blasting blue flame, rocket boosters",
    "mc_hardplate": "thick armor plates being welded onto a giant robot, bright sparks",
    "mc_nanorepair": "a swarm of glowing nanobots repairing a damaged robot arm, blue light",
    "mc_battledrone": "a small armed combat drone with twin guns hovering, dieselpunk",
    "mc_siegewalker": "a four legged siege walker machine with an artillery cannon on its back",
    "w_balloon": "a hot air balloon lifting a wooden siege platform, ropes and sandbags",
    "w_bombcart": "a wooden cart loaded with gunpowder barrels and a burning fuse, no people",
    "w_trebuchet": "a huge medieval trebuchet with a counterweight, no people, side view",
}

def post(path, data):
    req = urllib.request.Request(API + path, data=json.dumps(data).encode(), headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())

def wait_for_comfy(limit=240):
    t = time.time()
    while time.time() - t < limit:
        try:
            urllib.request.urlopen(API + "/system_stats", timeout=3).read(); return
        except Exception:
            time.sleep(3)
    raise SystemExit("ComfyUI isn't answering on " + API)

def paint(card, seed):
    faction = card.split("_")[0] if not card.startswith("leader_") else card.split("_")[1]
    prompt = LEAD + ART[card] + ", " + STYLE[faction]
    wf = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "DreamShaper_8_pruned.safetensors"}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["1", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": NEG, "clip": ["1", 1]}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": 512, "height": 512, "batch_size": 1}},
        "6": {"class_type": "VAELoader", "inputs": {"vae_name": "vae-ft-mse-840000-ema-pruned.safetensors"}},
        "7": {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["5", 0],
              "seed": seed, "steps": 24, "cfg": 7.0, "sampler_name": "dpmpp_2m", "scheduler": "karras", "denoise": 1.0}},
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["7", 0], "vae": ["6", 0]}},
        "9": {"class_type": "SaveImage", "inputs": {"images": ["8", 0], "filename_prefix": "siegeworks"}},
    }
    pid = post("/prompt", {"prompt": wf})["prompt_id"]
    while True:
        time.sleep(2)
        hist = json.loads(urllib.request.urlopen(f"{API}/history/{pid}").read())
        if pid in hist:
            st = hist[pid].get("status", {})
            if st.get("status_str") == "error": raise RuntimeError(json.dumps(st)[:600])
            o = hist[pid]["outputs"]["9"]["images"][0]
            data = urllib.request.urlopen(f"{API}/view?filename={o['filename']}&subfolder={o['subfolder']}&type=output").read()
            raw = RAW / f"{card}-{seed}.png"; raw.write_bytes(data)
            Image.open(raw).convert("RGB").resize((384, 384), Image.LANCZOS).save(OUT / f"{card}.jpg", quality=84)
            return

def sheet():
    files = sorted(OUT.glob("*.jpg")); n = len(files); cols = 8; size = 160
    im = Image.new("RGB", (cols * size, ((n + cols - 1) // cols) * (size + 18)), (20, 20, 24)); d = ImageDraw.Draw(im)
    for i, f in enumerate(files):
        x, y = (i % cols) * size, (i // cols) * (size + 18)
        im.paste(Image.open(f).resize((size - 4, size - 4)), (x + 2, y + 2)); d.text((x + 4, y + size - 1), f.stem, fill=(230, 230, 230))
    im.save(RAW / "sheet.jpg", quality=85); print(RAW / "sheet.jpg")

if __name__ == "__main__":
    args = sys.argv[1:]
    if "--sheet" in args: sheet(); raise SystemExit
    seed = None
    if "--seed" in args: i = args.index("--seed"); seed = int(args[i + 1]); del args[i:i + 2]
    todo = args or [c for c in ART if not (OUT / f"{c}.jpg").exists()]
    wait_for_comfy()
    for k, card in enumerate(todo):
        s = seed if seed is not None else zlib.crc32(card.encode()) % 100000
        t = time.time(); paint(card, s); print(f"[{k + 1}/{len(todo)}] {card} seed {s} ({time.time() - t:.0f}s)", flush=True)
    sheet()
