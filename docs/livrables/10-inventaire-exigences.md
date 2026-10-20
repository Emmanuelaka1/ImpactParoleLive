# Inventaire des identifiants d'exigences

**Date :** 2026-10-19  
**Action :** ACT-112  
**Source :** [cahier des charges](../cahier_des_charges_ImpactParoleLive.md), version 2.0-alpha.5.

## Correction du doublon médias

| Énoncé | Identifiant avant correction | Identifiant conservé ou attribué |
|---|---|---|
| §9.2 — Import, aperçu et projection des médias | REQ-MED-019 | REQ-MED-019 |
| §9.3 — Écrans rapides | REQ-MED-019 | REQ-MED-022, auparavant libre |

Les références historiques ACT-044 et la passation décrivent l'import/aperçu :
elles conservent `REQ-MED-019`. La correspondance est inscrite en §9.3 ; la matrice
§34 et la passation étendent la plage médias à 001–022. Aucun comportement ni
critère d'acceptation n'est modifié par cette renumérotation.

## Résultat vérifié

Avant correction : **344 définitions, 343 identifiants uniques**, un seul doublon
(`REQ-MED-019`, deux définitions). Après correction : **344 définitions et 344
identifiants uniques**, sans doublon ni lacune dans les plages ci-dessous.

| Préfixe | Plage | Définitions uniques |
|---|---|---:|
| REQ-BIB | 001–042 | 42 |
| REQ-AUD | 001–022 | 22 |
| REQ-TTS | 001–010 | 10 |
| REQ-SONG | 001–022 | 22 |
| REQ-MED | 001–022 | 22 |
| REQ-IMG | 001–047 | 47 |
| REQ-TIME | 001–031 | 31 |
| REQ-POLL | 001–067 | 67 |
| REQ-I18N | 001–005 | 5 |
| REQ-SVC | 001–009 | 9 |
| REQ-DISP | 001–006 | 6 |
| REQ-SCR | 001–005 | 5 |
| REQ-REC | 001–043 | 43 |
| REQ-NFR-PERF | 001–009 | 9 |
| REQ-NFR-RGPD | 001–004 | 4 |
| **Total** | **331 fonctionnels + 13 NFR** | **344** |

Ce comptage porte sur les énoncés identifiés, pas sur les fonctions implémentées
ou validées. Il ne clôture pas la recette terrain ni la matrice détaillée
exigence-par-exigence proposée dans ACT-016. Les bilans historiques ne sont pas
réécrits avec ce nouveau total.

## Méthode reproductible

Depuis la racine du dépôt, sous PowerShell :

```powershell
$specText = Get-Content -Raw docs/cahier_des_charges_ImpactParoleLive.md
$pattern = '(?m)^\s*(?:(?:-|\d+\.)\s+)?\*\*(REQ-[A-Z0-9-]+-\d{3})\*\*\s*[—:]|^\|\s*(REQ-NFR-PERF-\d{3})\s*\||^-\s*(REQ-NFR-RGPD-\d{3})\s*:'
$ids = [regex]::Matches($specText, $pattern) | ForEach-Object {
  $_.Groups | Select-Object -Skip 1 | Where-Object Success | ForEach-Object Value
}
$groups = $ids | Group-Object { $_ -replace '-\d{3}$', '' } | Sort-Object Name
$groups | Select-Object Name, Count
[pscustomobject]@{
  Definitions = $ids.Count
  Uniques = ($ids | Sort-Object -Unique).Count
  Doublons = @($ids | Group-Object | Where-Object Count -gt 1).Count
}
$groups | ForEach-Object {
  $prefix = $_.Name
  $maximum = ($_.Group | ForEach-Object { [int]($_ -replace '^.*-', '') } | Measure-Object -Maximum).Maximum
  1..$maximum | ForEach-Object {
    $expected = '{0}-{1:D3}' -f $prefix, $_
    if ($expected -notin $ids) { "Manquant : $expected" }
  }
}
```

Le motif retient uniquement les définitions en tête de paragraphe/liste et les
deux formes NFR du cahier (table de performance et liste RGPD). Il exclut les
renvois, exemples, tableaux de synthèse et historiques qui répètent les identifiants.
Le résultat attendu est `Definitions = 344`, `Uniques = 344`, `Doublons = 0`, puis
aucune ligne `Manquant`. Si le format des énoncés change, adapter l'extraction et
vérifier les lignes concernées avant de publier un nouveau total.
