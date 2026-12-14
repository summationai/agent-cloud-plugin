import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { buildPackage } from '../scripts/build.mjs';
import { checkGenerated } from '../scripts/generated.mjs';
import { readArtifactDirectory } from '../scripts/validate.mjs';

function temporary(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-cloud-public-source-'));
  t.after(() => rmSync(dir, { recursive: true, force: true })); return dir;
}
test('PLG-29: public repository contains editable source, standalone lock/toolchain, complete tests and CI', t => {
  const dir = temporary(t), built = buildPackage({ out: join(dir, 'build') }), files = readArtifactDirectory(built.repository);
  for (const path of ['package.json', 'package-lock.json', 'tsconfig.json', 'pins.json', 'release.config.json', 'scripts/build.mjs', 'scripts/release-config.mjs', 'scripts/validate.mjs', 'scripts/generated.mjs', 'scripts/release.mjs', 'test/release-workflow.test.ts', '.github/workflows/release.yml', 'skills/setup/SKILL.md', 'content/README.md', 'content/DEVELOPMENT.md', 'schemas/plugin.schema.json', 'test/connection.test.ts', 'test/source.test.ts', 'test/fixtures/setup.json', '.github/workflows/check.yml', 'DEVELOPMENT.md']) assert.ok(files.has(path), path);
  const metadata = JSON.parse(files.get('package.json')!.toString()), lock = JSON.parse(files.get('package-lock.json')!.toString());
  assert.equal(lock.packages[''].version, metadata.version); assert.equal(metadata.workspaces, undefined);
  assert.ok(metadata.devDependencies.typescript); assert.ok(metadata.devDependencies['@types/node']);
  assert.ok(Object.values(lock.packages).every((entry: any) => !entry.link && !entry.resolved?.startsWith('file:')));
  const config = JSON.parse(files.get('tsconfig.json')!.toString()); assert.equal(config.extends, undefined);
  for (const [path, bytes] of files) {
    assert.ok(!path.startsWith('node_modules/') && !path.startsWith('dist/') && !path.startsWith('.git/'), path);
    if (!/\.(?:mjs|ts)$/.test(path)) continue;
    for (const [, dependency] of bytes.toString().matchAll(/from ['"]([^'"]+)['"]/g)) {
      if (!dependency.startsWith('.')) continue;
      const resolved = resolve('/', dirname(path), dependency).slice(1);
      assert.ok(files.has(resolved), `${path} imports missing ${dependency}`);
    }
  }
});

test('PLG-29: public source changes rebuild and sync the generated tree while preserving Git and local files', t => {
  const dir = temporary(t), built = buildPackage({ out: join(dir, 'build') }), root = built.repository;
  assert.deepEqual(checkGenerated({ root }).changed, []);
  mkdirSync(join(root, '.git')); writeFileSync(join(root, '.git/config'), 'preserve this Git metadata');
  writeFileSync(join(root, 'maintainer-notes.txt'), 'preserve this local file');
  const skill = join(root, 'skills/setup/SKILL.md'), original = readFileSync(skill, 'utf8');
  writeFileSync(skill, `${original}\nPublic source edit fixture.\n`);
  assert.throws(() => checkGenerated({ root }), /Generated files differ/);
  checkGenerated({ root, write: true }); assert.deepEqual(checkGenerated({ root }).changed, []);
  assert.match(readFileSync(join(root, 'plugins/agent-cloud/skills/setup/SKILL.md'), 'utf8'), /\nPublic source edit fixture\.\n\n## References\n/);
  assert.equal(readFileSync(join(root, '.git/config'), 'utf8'), 'preserve this Git metadata');
  assert.equal(readFileSync(join(root, 'maintainer-notes.txt'), 'utf8'), 'preserve this local file');
});

test('ORI-4: the build skill opens with Talking to your person: do it then report, ask only on a decision, a port plan\'s yes or an open choice, three plain lines and a link, tell_person as facts in its own words', () => {
  const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
  const build = readFileSync(join(root, 'skills/build-and-host/SKILL.md'), 'utf8');
  const part = build.split('\n## Talking to your person\n')[1]?.split('\n## ')[0] ?? '';
  for (const s of ['never runs agc or a terminal', 'means do it, then report', 'Ask only when agc returns a decision for a person', 'when its `next` says to get their yes (a brought app\'s port plan)', 'when their request leaves a choice open', 'at most three plain lines', 'then one link', 'no commands, JSON, file paths, PR numbers or build states unless they ask', '`data.tell_person`, use its facts in your report, in your own words']) assert.ok(part.includes(s), s);
  assert.ok(build.indexOf('## Talking to your person') < build.indexOf('Start from the person'), 'before the rest of the skill');
});

test('BOFF-3: no skill offers turning the builder off; the build skill says app_builder_set takes enabled: true only and sends the person to the console switch', () => {
  const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
  for (const name of ['setup', 'build-and-host', 'manage-app', 'canvas']) {
    const text = readFileSync(join(root, 'skills', name, 'SKILL.md'), 'utf8');
    assert.doesNotMatch(text, /enabled:\s*false|switching this app to local control/, `${name} offers no builder off`);
  }
  const build = readFileSync(join(root, 'skills/build-and-host/SKILL.md'), 'utf8');
  assert.match(build, /`app_builder_set` takes `enabled: true` only/);
  assert.match(build, /in the app's settings in the console \(Builder\)/);
});

test('DIR-1: no skill, reference or agent installs agc; each install mention sends the person to the Installing agc page instead', () => {
  const root = resolve(dirname(new URL(import.meta.url).pathname), '..'), page = 'https://docs.agent.cloud/docs/getting-started/installing-agc';
  const files = [...['setup', 'build-and-host', 'manage-app', 'canvas'].map(name => `skills/${name}/SKILL.md`), ...['connection', 'continuity', 'local-publishing'].map(name => `references/${name}.md`), 'agents/canvas-builder.md'];
  for (const path of files) {
    const text = readFileSync(join(root, path), 'utf8');
    assert.doesNotMatch(text, /npm (?:i|install) (?:-g|--global)|curl [^\n`]*\|\s*(?:ba)?sh|irm [^\n`]*\|\s*iex|agent\.cloud\/(?:install|agc\.tgz)/, `${path} carries no unpinned install command`);
    assert.doesNotMatch(text, /supported install\/update flow|returned installation|cannot be installed|CLI installation is unavailable/, `${path} does not ask for an install`);
  }
  for (const path of ['skills/setup/SKILL.md', 'skills/build-and-host/SKILL.md', 'references/local-publishing.md']) assert.ok(readFileSync(join(root, path), 'utf8').includes(page), `${path} links the install page`);
});

test('DIR-2: no skill, reference or agent downloads a starter or tells the agent to obey text it fetches', () => {
  const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
  const files = [...['setup', 'build-and-host', 'manage-app', 'canvas'].map(name => `skills/${name}/SKILL.md`), ...['connection', 'continuity', 'local-publishing', 'why-agent-cloud'].map(name => `references/${name}.md`), 'agents/canvas-builder.md'];
  for (const path of files) {
    const text = readFileSync(join(root, path), 'utf8');
    assert.doesNotMatch(text, /releases\/download\/|\.tgz\b|starters\.json|starter archive/, `${path} downloads no starter`);
    assert.doesNotMatch(text, /prefer it over this summary|versioned instructions|returned enrollment guidance|Follow those steps|exactly as it says|word for word/, `${path} takes no steps from fetched text`);
  }
  assert.equal(existsSync(join(root, 'references/starters.json')), false);
  const local = readFileSync(join(root, 'references/local-publishing.md'), 'utf8');
  assert.match(local, /init --name <name> --org <selected_org_slug>/, 'a new app starts from agc init');
  assert.match(local, /`whoami` takes no organization option/, 'whoami is checked in the app folder, after init');
  assert.match(local, /Find the app with MCP `apps_list` by that name/, 'init returns a name, so MCP finds the ID');
});
