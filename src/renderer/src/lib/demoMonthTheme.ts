/**
 * Thème du mois de démonstration (mode navigateur, Paramètres › Identité de l'église, goldens) :
 * typographie « Oint et consacré au Seigneur » sur fond turquoise, plus large que haute (1,4:1).
 * Data URL SVG, lisible sans fichier ni réseau.
 */
export const MONTH_THEME_DEMO_SRC = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1000" viewBox="0 0 1400 1000">'
  + '<defs><linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22b8b0"/><stop offset="1" stop-color="#0b7480"/></linearGradient></defs>'
  + '<rect width="1400" height="1000" fill="url(#t)"/>'
  + '<circle cx="1190" cy="170" r="270" fill="#ffffff" opacity=".08"/><circle cx="160" cy="900" r="220" fill="#ffffff" opacity=".06"/>'
  + '<text x="700" y="215" text-anchor="middle" font-family="Georgia, serif" font-size="54" letter-spacing="16" fill="#dffaf6">THÈME DU MOIS</text>'
  + '<rect x="610" y="250" width="180" height="6" rx="3" fill="#ffe08a"/>'
  + '<text x="700" y="470" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="200" fill="#ffffff">OINT</text>'
  + '<text x="700" y="590" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="96" fill="#ffe08a">et</text>'
  + '<text x="700" y="770" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="150" fill="#ffffff">CONSACRÉ</text>'
  + '<text x="700" y="885" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="80" fill="#dffaf6">au Seigneur</text>'
  + '</svg>'
)}`
