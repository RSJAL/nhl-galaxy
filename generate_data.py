"""
generate_data.py — precompute PCA coords + neighbours and write data/players.json
Run once whenever players_clustered.csv changes.
"""

import json
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler
from sklearn.decomposition import PCA
from sklearn.neighbors import NearestNeighbors

CLUSTER_FEATURES = [
    "G_60", "A_60", "SOG_60", "BLK_60", "HIT_60",
    "PP_PTS_60", "ES_TOI_GP", "PP_TOI_GP", "SH_TOI_GP",
    "PIM_GP", "Fights", "xGF_pct_5v5", "ixG_60_5v5",
]

DISPLAY_STATS = [
    ("G/60",       "G_60",        ".2f"),
    ("A/60",       "A_60",        ".2f"),
    ("SOG/60",     "SOG_60",      ".2f"),
    ("xGF%",       "xGF_pct_5v5", ".1f"),
    ("Blocks/60",  "BLK_60",      ".2f"),
    ("Hits/60",    "HIT_60",      ".2f"),
    ("Fights",     "Fights",      ".0f"),
    ("SH TOI/GP",  "SH_TOI_GP",  ".1f"),
    ("PP TOI/GP",  "PP_TOI_GP",  ".1f"),
    ("ES TOI/GP",  "ES_TOI_GP",  ".1f"),
]

N_NEIGHBOURS = 4
N_COMPONENTS = 2

df = pd.read_csv("data/players_clustered.csv").reset_index(drop=True)

with open("data/headshots.json", encoding="utf-8") as f:
    headshots = json.load(f)

with open("data/player_ids.json", encoding="utf-8") as f:
    player_ids = json.load(f)
df["Strat_Label"] = df["Group"] + " " + df["Auto_Label"]

X = StandardScaler().fit_transform(df[CLUSTER_FEATURES].values)
coords = PCA(n_components=N_COMPONENTS, random_state=42).fit_transform(X)

nn = NearestNeighbors(metric="euclidean", n_neighbors=N_NEIGHBOURS + 1).fit(coords)
_, indices = nn.kneighbors(coords)

scale = 40.0 / np.abs(coords).max()
coords_scaled = coords * scale

players = []
for i, row in df.iterrows():
    neighbours = [int(j) for j in indices[i] if j != i][:N_NEIGHBOURS]
    stats = {label: round(float(row[col]), int(fmt[-2]) if fmt[-2].isdigit() else 0)
             for label, col, fmt in DISPLAY_STATS
             if col in row.index and pd.notna(row[col])}
    players.append({
        "id":         i,
        "name":       row["Name"],
        "pos":        row.get("Pos", ""),
        "group":      row["Group"],
        "nation":     row["Nationality"] if pd.notna(row.get("Nationality")) else "",
        "strat":      row["Strat_Label"],
        "x":          round(float(coords_scaled[i, 0]), 4),
        "y":          round(float(coords_scaled[i, 1]), 4),
        "neighbours": neighbours,
        "stats":      stats,
        "headshot":   headshots.get(row["Name"], ""),
        "profile":    f"https://www.nhl.com/player/{player_ids[row['Name']]}" if row["Name"] in player_ids else "",
    })

stat_ranges = {}
for label, col, fmt in DISPLAY_STATS:
    if col in df.columns:
        vals = df[col].dropna()
        stat_ranges[label] = {
            "min": round(float(vals.quantile(0.05)), 3),
            "max": round(float(vals.quantile(0.95)), 3),
        }

out = {"players": players, "stat_ranges": stat_ranges}
with open("data/players.json", "w", encoding="utf-8") as f:
    json.dump(out, f, separators=(",", ":"))

print(f"Written {len(players)} players to data/players.json")
