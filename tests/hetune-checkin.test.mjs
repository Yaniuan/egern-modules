import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

test('hetune-checkin module YAML has unified metadata and script URLs pointing to Yaniuan/egern-modules', () => {
  const yamlPath = path.join(REPO_ROOT, 'modules/hetune-checkin/hetune-checkin.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/hetune-checkin/hetune-checkin.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*"?河图每日签到"?$/m);
  assert.match(yamlText, /^author:\s*"?Yaniuan"?$/m);
  assert.match(yamlText, /homepage:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules"?/m);
  assert.match(yamlText, /manual:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules\/blob\/main\/modules\/hetune-checkin\/README\.md"?/m);
  assert.match(yamlText, /hetune\.top/);
  assert.doesNotMatch(yamlText, /hetune-egern-checkin/);

  const scriptUrls = [...yamlText.matchAll(/script_url:\s*"?([^"\s]+)"?/g)].map((m) => m[1]);
  assert.equal(scriptUrls.length, 6);
  for (const url of scriptUrls) {
    assert.equal(
      url,
      'https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.js',
    );
  }

  for (const key of ['HETUNE_CAPTURE', 'HETUNE_CAPTURE_NOTIFY', 'HETUNE_CHECKIN_ENABLED', 'HETUNE_CHECKIN_NOTIFY']) {
    assert.match(yamlText, new RegExp(`^\\s+${key}:`, 'm'));
  }

  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
});
