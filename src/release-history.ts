import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

const releaseFile = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)\.md$/;
const versionOrder = new Intl.Collator('en', {numeric: true});

export function readReleaseHistory(directory: string) {
  const history = readdirSync(directory, {withFileTypes: true}).map(entry => {
    if (!entry.isFile() || !releaseFile.test(entry.name)) {
      throw new Error(`Expected a MAJOR.MINOR.PATCH.md release file, found ${entry.name}`);
    }
    const notes = readFileSync(join(directory, entry.name), 'utf8').trim();
    if (!notes) throw new Error(`Missing release notes in ${entry.name}`);
    return {version: entry.name.slice(0, -3), notes};
  });
  if (!history.length) throw new Error('Missing release notes');
  return history.sort((a, b) => versionOrder.compare(b.version, a.version));
}
