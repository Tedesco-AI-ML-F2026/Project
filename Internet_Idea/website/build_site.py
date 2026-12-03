# Turns the CSVs in output/ into website/data.js for the website.
# Run from the Internet_Idea folder after 02 + 03:   python website/build_site.py
# Then open website/index.html (double-click works, no server needed).

import json
import os
import sys

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "output")
if len(sys.argv) > 1:
    OUT = sys.argv[1]

# names for the 10 clusters from the Dec 2 run (02, K = 10). If you rerun 02 and the
# clusters change, check output/cluster_words.csv and rename these.
CLUSTER_NAMES = {
    0: "Everything else",
    1: "Types of people",
    2: "Music scenes",
    3: "Music genres",
    4: "Games / fantasy / tech",
    5: "Art movements",
    6: "Academia",
    7: "Horror / film",
    8: "Y2K / MTV / coastal",
    9: "Frutiger / flat design",
}
if os.environ.get("AUTO_NAMES"):
    CLUSTER_NAMES = {}

# headline numbers from the report (04)
STATS = {
    "map": {"model": 0.242, "base": 0.01, "label": "wiki-linked neighbours found", "unit": "share of top 5"},
    "era": {"model": 0.42, "base": 0.20, "label": "era guessed right", "unit": "accuracy"},
    "decade": {"model": 20.7, "base": 28.3, "label": "decade error", "unit": "years off"},
    "palette": {"model": 70.2, "base": 70.6, "label": "palette error", "unit": "RGB distance"},
}

# same color dictionary as 03, to rebuild the real palettes
color_rgb = {
    "red": [220, 20, 60], "crimson": [160, 20, 40], "maroon": [128, 0, 0], "burgundy": [128, 0, 32],
    "pink": [255, 150, 190], "rose": [230, 110, 140], "magenta": [255, 0, 255], "fuchsia": [255, 0, 200],
    "orange": [255, 140, 0], "peach": [255, 200, 165], "coral": [255, 127, 80], "rust": [183, 65, 14],
    "yellow": [255, 220, 0], "gold": [212, 175, 55], "golden": [212, 175, 55], "mustard": [205, 165, 30],
    "green": [40, 160, 60], "lime": [150, 230, 50], "mint": [170, 240, 200], "sage": [160, 180, 140],
    "olive": [110, 120, 40], "emerald": [0, 155, 90],
    "blue": [40, 90, 220], "navy": [0, 0, 110], "cyan": [0, 220, 230], "aqua": [0, 220, 230],
    "teal": [0, 128, 128], "turquoise": [64, 224, 208], "indigo": [75, 0, 130],
    "purple": [130, 50, 170], "violet": [150, 80, 220], "lavender": [200, 180, 240], "lilac": [200, 160, 220], "mauve": [190, 140, 170],
    "brown": [110, 70, 40], "tan": [210, 180, 140], "beige": [225, 210, 180], "cream": [250, 240, 215], "ivory": [255, 255, 240],
    "khaki": [195, 176, 145], "bronze": [205, 127, 50], "copper": [184, 115, 51],
    "black": [15, 15, 15], "white": [250, 250, 250], "grey": [128, 128, 128], "gray": [128, 128, 128],
    "silver": [192, 192, 192], "charcoal": [54, 69, 79],
    "hotpink": [255, 105, 180], "earth": [140, 110, 80], "earthy": [140, 110, 80],
    "neutral": [200, 190, 175], "metallic": [170, 170, 180],
}
lighter = ["pastel", "light", "pale", "soft", "baby"]
darker = ["dark", "deep"]


def real_palette(colors_text):
    found = []
    for tag in colors_text.lower().replace("hot pink", "hotpink").split(","):
        mode = ""
        for w in tag.replace("-", " ").replace("/", " ").split():
            w = w.strip(".;:()'\"")
            if w.endswith("s") and (w[:-1] in color_rgb or w[:-1] in lighter):
                w = w[:-1]
            if w in lighter:
                mode = "light"
            elif w in darker:
                mode = "dark"
            elif w in color_rgb:
                r, g, b = color_rgb[w]
                if mode == "light":
                    r, g, b = (r + 255) / 2, (g + 255) / 2, (b + 255) / 2
                elif mode == "dark":
                    r, g, b = r * 0.6, g * 0.6, b * 0.6
                found.append([round(r), round(g), round(b)])
    if len(found) < 3:
        return None
    first3 = sorted(found[:3], key=lambda c: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2])
    return first3


def to_hex(rgb):
    return "%02x%02x%02x" % (int(rgb[0]), int(rgb[1]), int(rgb[2]))


def clean(v):
    if pd.isna(v):
        return ""
    return str(v).strip()


map_df = pd.read_csv(os.path.join(OUT, "aesthetics_map.csv"))
dec_df = pd.read_csv(os.path.join(OUT, "predicted_decades.csv"))
pal_df = pd.read_csv(os.path.join(OUT, "predicted_palettes.csv"))
nb_df = pd.read_csv(os.path.join(OUT, "aesthetics_neighbours.csv"))
link_df = pd.read_csv(os.path.join(OUT, "aesthetics_links.csv"))
cw_df = pd.read_csv(os.path.join(OUT, "cluster_words.csv"))

pred = dict(zip(dec_df["title"], dec_df["predicted_decade"]))

# from notebook 05 (optional): filled decades / palettes, wiki intro + image
wiki = {}
wpath = os.path.join(OUT, "wiki_enriched.csv")
if os.path.exists(wpath):
    for _, r in pd.read_csv(wpath).iterrows():
        wiki[r["title"]] = r
    print("using", wpath)


def era_of(d):
    if d is None:
        return "unknown"
    if d < 1990:
        return "pre-internet"
    if d < 2000:
        return "Old Web"
    if d < 2010:
        return "Web 2.0"
    if d < 2020:
        return "Tumblr"
    return "TikTok"

gen = {}
for _, r in pal_df.iterrows():
    gen[r["title"]] = [[r["c1_r"], r["c1_g"], r["c1_b"]], [r["c2_r"], r["c2_g"], r["c2_b"]], [r["c3_r"], r["c3_g"], r["c3_b"]]]

titles = list(map_df["title"])
index = {t: i for i, t in enumerate(titles)}

nodes = []
n_real = 0
for _, r in map_df.iterrows():
    t = r["title"]
    w = wiki.get(t)
    pal = real_palette(clean(r["colours"]))
    src = "r"
    if pal is None and w is not None and clean(w["palette_rgb"]) and str(w["palette_source"]).startswith("live"):
        v = [int(x) for x in str(w["palette_rgb"]).split(",")]
        pal = [v[0:3], v[3:6], v[6:9]]
        src = "w"
    if pal is None:
        pal = gen.get(t, [[200, 200, 200]] * 3)
        src = "g"
    else:
        n_real += 1
    decade = None if pd.isna(r["decade"]) else int(r["decade"])
    era = clean(r["era"]) or "unknown"
    dsrc = ""
    if decade is None and w is not None and not pd.isna(w["decade_filled"]):
        decade = int(w["decade_filled"])
        era = era_of(decade)
        dsrc = "w"
    p = pred.get(t)
    p = None if p is None or pd.isna(p) else int(p)
    nodes.append([
        t, era, decade, p, int(r["cluster"]),
        round(float(r["map_x"]), 2), round(float(r["map_y"]), 2), int(r["n_links"]),
        clean(r["motifs"]), clean(r["colours"]), clean(r["values"]), clean(r["overview"]),
        "".join(to_hex(c) for c in pal), src,
        (clean(w["intro_short"]) if w is not None and len(clean(w["intro_short"])) > 3 else ""),
        clean(w["image_url"]) if w is not None else "",
        clean(w["image_page"]) if w is not None else "",
        dsrc,
        1 if (w is not None and str(w["internet_category"]) == "True") else 0,
    ])

links = []
for a, b in zip(link_df["a"], link_df["b"]):
    if a in index and b in index:
        links.append([index[a], index[b]])

nbrs = []
for t, n, rank, d, linked in zip(nb_df["title"], nb_df["neighbour"], nb_df["rank"], nb_df["distance"], nb_df["linked"]):
    if t in index and n in index:
        nbrs.append([index[t], index[n], int(rank), round(float(d), 3), 1 if str(linked) == "True" else 0])

clusters = []
for _, r in cw_df.iterrows():
    c = int(r["cluster"])
    words = clean(r["words"]).split(", ")
    clusters.append({"id": c, "size": int(r["size"]), "words": words,
                     "name": CLUSTER_NAMES.get(c, " / ".join(words[:2]))})

data = {"nodes": nodes, "links": links, "nbrs": nbrs, "clusters": clusters, "stats": STATS}
if os.environ.get("SAMPLE"):
    data["sample"] = True
with open(os.path.join(HERE, "data.js"), "w") as f:
    f.write("window.AES = ")
    json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";\n")

print(len(nodes), "aesthetics |", len(links), "wiki links |", len(nbrs), "neighbours |", n_real, "real palettes")
print("wrote", os.path.join(HERE, "data.js"))
