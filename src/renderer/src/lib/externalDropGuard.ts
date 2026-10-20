/**
 * Garde global de la console contre le dépôt de fichiers venus de l'Explorateur hors des
 * zones prévues : sans lui, Chromium naviguerait vers file:///… et remplacerait la console
 * (minuteurs live compris). Le main bloque aussi cette navigation (will-navigate) ; ici, le
 * curseur indique simplement « dépôt impossible ». Les zones internes (chants, déroulé)
 * appellent preventDefault elles-mêmes et gardent la main.
 */
export function installExternalDropGuard(target: Window = window): () => void {
  const carriesFiles = (event: DragEvent): boolean => Array.from(event.dataTransfer?.types ?? []).includes('Files')
  const onDragOver = (event: DragEvent): void => {
    if (event.defaultPrevented || !carriesFiles(event)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
  }
  const onDrop = (event: DragEvent): void => {
    if (carriesFiles(event)) event.preventDefault()
  }
  target.addEventListener('dragover', onDragOver)
  target.addEventListener('drop', onDrop)
  return () => {
    target.removeEventListener('dragover', onDragOver)
    target.removeEventListener('drop', onDrop)
  }
}
