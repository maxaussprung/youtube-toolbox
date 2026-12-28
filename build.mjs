// node build.mjs  ->  dist/chrome, dist/firefox (+ .zip of each)
import { cpSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));

const icons = { 16: 'icons/16.png', 48: 'icons/48.png', 128: 'icons/128.png' };
const base = {
  manifest_version: 3,
  name: 'Toolbox for YouTube',
  version: '1.1.0',
  description: 'Swipe to rate your watch history, and rediscover random old videos from your subscriptions.',
  icons,
  action: { default_title: 'Open the YouTube toolbox', default_icon: icons },
  permissions: ['storage'],
  host_permissions: ['https://www.youtube.com/*'],
  content_scripts: [{ matches: ['https://www.youtube.com/*'], js: ['youtube.js', 'style.js', 'ui.js', 'store.js', 'rate.js', 'random.js', 'settings.js', 'app.js'], run_at: 'document_idle' }],
};
const targets = {
  chrome: { ...base, minimum_chrome_version: '111', background: { service_worker: 'background.js' } },
  firefox: {
    ...base,
    background: { scripts: ['background.js'] },
    browser_specific_settings: { gecko: {
      id: 'watch-swipe@extension.local', strict_min_version: '142.0',
      data_collection_permissions: { required: ['none'] },
    } },
  },
};
rmSync('dist', { recursive: true, force: true });
for (const [name, manifest] of Object.entries(targets)) {
  mkdirSync(`dist/${name}`, { recursive: true });
  cpSync('src', `dist/${name}`, { recursive: true });
  writeFileSync(`dist/${name}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
  execFileSync('zip', ['-qr', `../watch-swipe-${name}.zip`, '.'], { cwd: `dist/${name}` });
}
console.log('Built dist/chrome and dist/firefox');
