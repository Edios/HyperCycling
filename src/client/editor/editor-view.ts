export type EditorView = 'blocks' | 'table';

const KEY = 'hypercycling.editor.view';

/** The view used last on this device; Blocks the first time. */
export function readEditorView(): EditorView {
  try {
    return localStorage.getItem(KEY) === 'table' ? 'table' : 'blocks';
  } catch {
    return 'blocks';
  }
}

export function writeEditorView(view: EditorView): void {
  try {
    localStorage.setItem(KEY, view);
  } catch {
    // Storage unavailable: the choice lasts as long as the page.
  }
}
