#!/usr/bin/env bash
# Télécharge les sources des 7 Bibles du domaine public vers data/sources/.
# Sources :
#   - getbible.net (API v2, JSON)          : darby, martin, web, asv  (Public Domain)
#   - eBible.org   (USFX, zip à dézipper)  : fraLSG, fra_fob, eng-kjv (PD · Redistributable)
# Aucune dépendance : curl + unzip (ou tar, fourni avec Windows 10+).
set -e
cd "$(dirname "$0")/.."
mkdir -p data/sources
cd data/sources

echo "== getbible.net (JSON) =="
for v in darby martin web asv; do
  echo "  $v"
  curl -s -L -m 180 -o "$v.json" "https://api.getbible.net/v2/$v.json"
done

echo "== eBible.org (USFX) =="
fetch_usfx () {  # $1 = identifiant eBible · $2 = dossier de sortie attendu par build-bibles.mjs
  echo "  $1 -> $2/"
  curl -s -L -m 180 -o "$1_usfx.zip" "https://ebible.org/Scriptures/$1_usfx.zip"
  mkdir -p "$2"
  unzip -o -q "$1_usfx.zip" -d "$2" 2>/dev/null || tar -xf "$1_usfx.zip" -C "$2"
}
fetch_usfx fraLSG  fraLSG
fetch_usfx fra_fob fra_fob
fetch_usfx eng-kjv ekjv

echo "OK -> sources dans data/sources/ . Étape suivante : node scripts/build-bibles.mjs"
