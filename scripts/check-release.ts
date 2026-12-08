import {execFileSync} from 'node:child_process';
import {readReleaseHistory} from '../src/release-history.ts';

const base = process.argv[2];
if (!base) throw new Error('Supply the base commit to compare against.');
const git = (...args: string[]) => execFileSync('git', args, {encoding: 'utf8'}).trimEnd();
const history = readReleaseHistory('releases');
const priorFiles = git('ls-tree', '-r', '--name-only', base, '--', 'releases');
if (!priorFiles) {
  if (history.at(-1)?.version !== '0.1.0' || history.at(-2)?.version !== '0.2.0') {
    throw new Error('The first release must include the 0.1.0 baseline and the 0.2.0 release.');
  }
} else {
  const previous = priorFiles.split('\n');
  const changes = git('diff', '--name-only', base, '--', ...previous);
  if (changes) throw new Error(`Published release notes changed:\n${changes}`);
  const olderFiles = history.slice(1).map(entry => `releases/${entry.version}.md`);
  if (previous.length !== olderFiles.length || olderFiles.some(file => !previous.includes(file))) {
    throw new Error('Add exactly one release file with a version higher than every published release.');
  }
}
console.log(history[0].version);
