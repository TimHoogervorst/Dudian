import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

const releaseFile = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)\.md$/;
const versionOrder = new Intl.Collator('en', {numeric: true});

// Older files put reader notes before their first section (such as Upgrading).
function readerNotes(markdown: string) {
  const lines: string[] = [];
  let visible = true;
  for (const line of markdown.split(/\r?\n/)) {
    const section = /^##\s+(.+?)\s*$/.exec(line);
    if (section) {
      visible = section[1] === 'Reader';
      if (visible) lines.push('');
    } else if (visible) {
      lines.push(line);
    }
  }
  return lines.join('\n').trim().replace(/\n{3,}/g, '\n\n');
}

export function readReleaseHistory(directory: string) {
  const history = readdirSync(directory, {withFileTypes: true}).map(entry => {
    if (!entry.isFile() || !releaseFile.test(entry.name)) {
      throw new Error(`Expected a MAJOR.MINOR.PATCH.md release file, found ${entry.name}`);
    }
    const notes = readFileSync(join(directory, entry.name), 'utf8').trim();
    if (!notes) throw new Error(`Missing release notes in ${entry.name}`);
    return {version: entry.name.slice(0, -3), notes: readerNotes(notes)};
  });
  if (!history.length) throw new Error('Missing release notes');
  return history.sort((a, b) => versionOrder.compare(b.version, a.version));
}
