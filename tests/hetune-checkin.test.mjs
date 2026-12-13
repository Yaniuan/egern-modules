import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

test('hetune-checkin module YAML points all scripts to Yaniuan/egern-modules', () => {
  const yamlPath = path.join(REPO_ROOT, 'modules/hetune-checkin/hetune-checkin.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/hetune-checkin/hetune-checkin.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*"?河图每日签到"?/m);
  assert.match(yamlText, /homepage:\s*"?https:\/\/github\.com\/Yaniuan\/egern-modules"?/m);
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

test('yjb-fund-widget module YAML points to Yaniuan/egern-modules and binds widget script', () => {
  const yamlPath = path.join(REPO_ROOT, 'modules/yjb-fund-widget/yjb-fund-widget.yaml');
  const jsPath = path.join(REPO_ROOT, 'modules/yjb-fund-widget/yjb-fund-widget.js');
  const yamlText = fs.readFileSync(yamlPath, 'utf8');
  const jsText = fs.readFileSync(jsPath, 'utf8');

  assert.match(yamlText, /^name:\s*养基宝基金持仓/m);
  assert.match(yamlText, /homepage:\s*https:\/\/github\.com\/Yaniuan\/egern-modules/m);
  assert.doesNotMatch(yamlText, /egern-yjb-widget/);
  assert.match(
    yamlText,
    /script_url:\s*https:\/\/raw\.githubusercontent\.com\/Yaniuan\/egern-modules\/main\/modules\/yjb-fund-widget\/yjb-fund-widget\.js(\?v=[^\s]+)?/,
  );

  const scriptName = yamlText.match(/scriptings:\s*\n\s*-\s*generic:\s*\n\s*name:\s*([^\n]+)/)?.[1]?.trim();
  const widgetScriptName = yamlText.match(/widgets:\s*\n\s*-\s*name:[^\n]+\n\s*script_name:\s*([^\n]+)/)?.[1]?.trim();
  assert.equal(scriptName, '养基宝持仓');
  assert.equal(widgetScriptName, scriptName);

  assert.doesNotMatch(jsText, /from\s+['"]node:/);
  assert.doesNotMatch(jsText, /require\s*\(/);
});
