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
  const older = dialog.querySelector('#older-release');
  const newer = dialog.querySelector('#newer-release');
  let history, index;

  function show(position) {
    index = position;
    const entry = history[index];
    notes.replaceChildren(el('h2', 'What’s new in Dudian ' + entry.version), renderNotes(entry.notes));
    older.hidden = index === history.length - 1;
    newer.hidden = index === 0;
    if (older.hidden && document.activeElement === older) newer.focus();
    if (newer.hidden && document.activeElement === newer) older.focus();
  }

  older.onclick = () => show(index + 1);
  newer.onclick = () => show(index - 1);
  document.querySelector('.beta-pill').onclick = async () => {
    dialog.showModal();
    if (!history) {
      notes.textContent = 'Loading release notes…';
      try {
        const response = await fetch('/release-history.json');
        if (!response.ok) throw new Error();
        history = await response.json();
      } catch {
        notes.textContent = 'Couldn’t load the release notes. Reopen this dialog to try again.';
        return;
      }
    }
    show(0);
  };
}
