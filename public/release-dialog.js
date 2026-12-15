import {api,el,ui,phoneLayout} from './ui.js';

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
  const button = document.querySelector('.beta-pill');
  const installedVersion = button.textContent.trim();
  const endpoint = '/api/release-dismissal';
  let history, loading, opened = false, dismissed = false;

  function showSelected() {
    const entry = history[versions.selectedIndex];
    notes.replaceChildren(renderNotes(entry.notes || 'No reader changes in this release.'));
    notes.scrollTop = 0;
  }

  versions.onchange = showSelected;
  async function openNotes() {
    opened = true;
    dialog.showModal();
    if (!history) {
      notes.textContent = 'Loading release notes…';
      try {
        loading ??= api('/release-history.json');
        history = await loading;
        versions.replaceChildren(...history.map(entry => el('option', entry.version)));
        versions.hidden = false;
      } catch {
        loading = undefined;
        notes.textContent = 'Couldn’t load the release notes. Reopen this dialog to try again.';
        return;
      }
    }
    versions.selectedIndex = 0;
    showSelected();
  }
  button.onclick = openNotes;
  dialog.onclose = async () => {
    if (dismissed) return;
    try {
      await api(endpoint, {version: installedVersion}, undefined, true);
      dismissed = true;
    } catch {
      ui.notice('Couldn’t save your dismissal. These notes may appear again.');
    }
  };
  if(globalThis.matchMedia?.(phoneLayout).matches)return Promise.resolve();
  return api(endpoint).then(status => {
    dismissed ||= status.dismissed;
    if (!opened && !dismissed && status.version === installedVersion) return openNotes();
  }).catch(error => window.reportBrowserError?.(error));
}
