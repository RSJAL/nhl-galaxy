"""
fetch_headshots.py — build name→headshot mapping via NHL web API rosters.
Iterates all 32 NHL team rosters for 2024-25 season, matches by name.
Run once; saves data/headshots.json.
"""

import json
import time
import requests
import pandas as pd
from difflib import get_close_matches

SEASON = "20242025"
TEAMS = [
    "ANA","BOS","BUF","CAR","CBJ","CGY","CHI","COL","DAL","DET",
    "EDM","FLA","LAK","MIN","MTL","NJD","NSH","NYI","NYR","OTT",
    "PHI","PIT","SEA","SJS","STL","TBL","TOR","UTA","VAN","VGK",
    "WPG","WSH",
]

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "Mozilla/5.0"})

def fetch_all_rosters():
    """Return dict: lowercase_name -> headshot_url for all NHL players."""
    roster_map = {}
    for team in TEAMS:
        url = f"https://api-web.nhle.com/v1/roster/{team}/{SEASON}"
        try:
            r = SESSION.get(url, timeout=10)
            r.raise_for_status()
            data = r.json()
        except Exception as e:
            print(f"  WARN {team}: {e}")
            continue

        for group in ("forwards", "defensemen", "goalies"):
            for p in data.get(group, []):
                first = p.get("firstName", {}).get("default", "")
                last  = p.get("lastName",  {}).get("default", "")
                name  = f"{first} {last}".strip()
                hs    = p.get("headshot", "")
                if name:
                    roster_map[name.lower()] = hs
        time.sleep(0.05)
        print(f"  {team}: {sum(len(data.get(g,[])) for g in ('forwards','defensemen','goalies'))} players")

    return roster_map

df = pd.read_csv("data/players_clustered.csv")
names = df["Name"].tolist()

print("Fetching all team rosters…")
roster = fetch_all_rosters()
print(f"\nRoster total: {len(roster)} players\n")

roster_keys = list(roster.keys())

headshots = {}
missing_names = []

for name in names:
    key = name.lower()
    if key in roster:
        headshots[name] = roster[key]
    else:
        # Fuzzy fallback
        close = get_close_matches(key, roster_keys, n=1, cutoff=0.85)
        if close:
            headshots[name] = roster[close[0]]
            print(f"  FUZZY  {name!r} -> {close[0]!r}")
        else:
            headshots[name] = ""
            missing_names.append(name)

with open("data/headshots.json", "w", encoding="utf-8") as f:
    json.dump(headshots, f, indent=2)

found   = sum(1 for v in headshots.values() if v)
missing = len(missing_names)
print(f"\nDone: {found} found, {missing} missing.")
if missing_names:
    print("Missing:")
    for n in missing_names:
        print(f"  {n}")
