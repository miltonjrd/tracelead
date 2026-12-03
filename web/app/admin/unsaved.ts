// Whether the reading note on screen has a change that is not saved, and the two warnings about it: the
// app's own before it changes screen, and the browser's before it unloads the page.
let unsaved = false;

const warn = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  e.returnValue = '';
};

export function setUnsaved(next: boolean) {
  if (next === unsaved) return;
  unsaved = next;
  if (next) window.addEventListener('beforeunload', warn);
  else window.removeEventListener('beforeunload', warn);
}

/** True when there is nothing to lose, or whoever asked to leave confirms; then nothing warns again. */
export function mayLeave(): boolean {
  if (!unsaved) return true;
  if (!window.confirm('Sair sem salvar a ficha?')) return false;
  setUnsaved(false);
  return true;
}
