import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readReleaseHistory} from '../src/release-history.ts';

test('reader history includes the introduction and reader changes across release formats', t => {
  const directory = mkdtempSync(join(tmpdir(), 'dudian-reader-notes-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  writeFileSync(join(directory, '0.2.0.md'), '- Guest reading\n\n## Upgrading\n\nPull the images.');
  writeFileSync(join(directory, '0.3.0.md'), [
    'Share feedback while reading.', '', '## Admin center', '- Review feedback.',
    '', '## Reader', '', '- Rate a story.', '', '## Backend API', '- New endpoint.'
  ].join('\r\n'));
  writeFileSync(join(directory, '0.3.1.md'), 'A maintenance update.\n\n## Backend API\n\n- Updated dependencies.');
  assert.deepEqual(readReleaseHistory(directory), [
    {version: '0.3.1', notes: 'A maintenance update.'},
    {version: '0.3.0', notes: 'Share feedback while reading.\n\n- Rate a story.'},
    {version: '0.2.0', notes: '- Guest reading'}
  ]);
});

test('release promotions preserve published notes and add one strictly newer version', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'dudian-release-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const run = (command: string, args: string[]) =>
    execFileSync(command, args, {cwd, encoding: 'utf8', stdio: 'pipe'}).trim();
  const git = (...args: string[]) => run('git', args);
  const script = fileURLToPath(new URL('../scripts/check-release.ts', import.meta.url));
  const validate = () => run(process.execPath, ['--experimental-strip-types', script, 'HEAD']);
  const write = (version: string, notes: string) => writeFileSync(join(cwd, 'releases', version + '.md'), notes);
  const commit = () => git('-c', 'user.email=test@example.com', '-c', 'user.name=Test',
    '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-m', 'test baseline');

  git('init');
  commit();
  mkdirSync(join(cwd, 'releases'));
  write('0.1.0', 'Baseline');
  assert.throws(validate, /first release/);
  write('0.2.0', 'First numbered images');
  assert.equal(validate(), '0.2.0');
  write('0.3.0', 'Feedback and story statistics');
  assert.equal(validate(), '0.3.0');
  rmSync(join(cwd, 'releases', '0.3.0.md'));
  git('add', 'releases');
  commit();
  assert.throws(validate, /exactly one/);
  write('0.1.1', 'Out of order');
  assert.throws(validate, /exactly one/);
  rmSync(join(cwd, 'releases', '0.1.1.md'));
  write('0.10.0', ' ');
  assert.throws(validate, /Missing release notes/);
  write('0.10.0', 'Feature release');
  assert.equal(validate(), '0.10.0');
  write('0.10.1', 'Extra release');
  assert.throws(validate, /exactly one/);
  rmSync(join(cwd, 'releases', '0.10.1.md'));
  write('0.1.0', 'Rewritten baseline');
  assert.throws(validate, /Published release notes changed/);
});
