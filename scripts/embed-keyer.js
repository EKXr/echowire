import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const modules = [
  ...['config', 'settings', 'codec', 'adaptive', 'timing', 'player', 'keyer']
    .map(name => `src/lib/morse/${name}.js`),
  'src/lib/copy.js',
  'src/lib/output/bus.js',
  ...['layout', 'settings', 'scanner', 'composer'].map(name => `src/lib/scan/${name}.js`),
  ...['blocklist', 'filter', 'nickname', 'seeds', 'store', 'post'].map(name => `src/lib/wire/${name}.js`),
  'src/ui/scan-page.js',
  'src/ui/wire-page.js',
  'src/ui/keyer-page.js',
];
const start = '<!-- BEGIN EMBEDDED KEYER -->';
const end = '<!-- END EMBEDDED KEYER -->';
const embeddedBlock = /<!-- BEGIN EMBEDDED KEYER -->[\s\S]*?<!-- END EMBEDDED KEYER -->/;

export function buildIndexHtml(sourceHtml, readModule) {
  if (!embeddedBlock.test(sourceHtml)) throw new Error('Missing embedded keyer markers in index.html');
  const script = modules.map(path => {
    const source = readModule(path).replace(/^import .*;\n/gm, '').replace(/^export /gm, '').trim();
    return `// ${path}\n${source}`;
  }).join('\n\n');
  const embedded = `${start}\n  <script type="module">\n${script}\n  </script>\n  ${end}`;
  return sourceHtml.replace(embeddedBlock, () => embedded);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  writeFileSync(new URL('index.html', root), buildIndexHtml(read('index.html'), read));
}
