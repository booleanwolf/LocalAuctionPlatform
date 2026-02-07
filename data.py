import csv
import json

INPUT_CSV = "form_response.csv"
OUTPUT_JSON = "players.json"

# Tier → Base price mapping
TIER_PRICE = {
    "S": 20000,
    "A": 15000,
    "B": 10000,
    "C": 5000
}

players = []
player_id = 1

with open(INPUT_CSV, newline="", encoding="utf-8") as csvfile:
    reader = csv.DictReader(csvfile)

    for row in reader:
        # Skip captains
        if row.get("Captain", "").strip().upper() == "Y":
            continue

        tier = row.get("Tier", "").strip().upper()

        player = {
            "id": player_id,
            "name": row.get("Player Name") or None,
            "phone": row.get("Player Phone Number") or None,
            "email": row.get("Player Email") or None,
            "ign": row.get("Valorant IGN (Make sure tracker profile is public)") or None,
            "hscBatch": row.get("HSC Batch") or None,
            "trackerScore": int(row["Tracker Score"]) if row.get("Tracker Score", "").isdigit() else None,
            "peakRank": row.get("Peak Rank") or None,
            "currentRank": row.get("Current Rank") or None,
            "main": row.get("Main") or None,
            "tier": tier if tier else None,
            "basePrice": TIER_PRICE.get(tier)
        }

        players.append(player)
        player_id += 1

# Write to JSON file
with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
    json.dump({"players": players}, f, indent=2, ensure_ascii=False)

print(f"✅ Successfully processed {len(players)} players")
print(f"📁 Output saved to {OUTPUT_JSON}")
