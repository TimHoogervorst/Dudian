import {el} from './ui.js';

// Release files use paragraphs, second-level headings, and unordered lists.
function renderNotes(notes) {
  const fragment = document.createDocumentFragment();
  let list, paragraph;
  for (const raw of notes.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^[-*] /.test(line)) {
      if (!list) fragment.append(list = el('ul'));
      list.append(el('li', line.slice(2)));
      paragraph = undefined;
    } else {
      list = undefined;
      if (!line || line.startsWith('## ')) {
        paragraph = undefined;
        if (line) fragment.append(el('h3', line.slice(3)));
      } else if (paragraph) {
        paragraph.append(' ' + line);
      } else {
        fragment.append(paragraph = el('p', line));
      }
    }
  }
  return fragment;
}

export function setupReleaseDialog() {
  const dialog = document.querySelector('#beta-info');
  const notes = dialog.querySelector('#release-notes');
  const versions = dialog.querySelector('#release-version');
  let history;

  function showSelected() {
    const entry = history[versions.selectedIndex];
    notes.replaceChildren(renderNotes(entry.notes || 'No reader changes in this release.'));
    notes.scrollTop = 0;
  }

  versions.onchange = showSelected;
  document.querySelector('.beta-pill').onclick = async () => {
    dialog.showModal();
    if (!history) {
      notes.textContent = 'Loading release notes…';
      try {
        const response = await fetch('/release-history.json');
        if (!response.ok) throw new Error();
        history = await response.json();
        versions.replaceChildren(...history.map(entry => new Option(entry.version, entry.version)));
        versions.hidden = false;
      } catch {
        notes.textContent = 'Couldn’t load the release notes. Reopen this dialog to try again.';
        return;
      }
    }
    versions.selectedIndex = 0;
    showSelected();
  };
}
