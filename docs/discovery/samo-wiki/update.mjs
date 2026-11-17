#!/usr/bin/env node
// Скачивает публичную документацию SAMO Online API (dokuwiki.samo.ru) в папку pages/.
// Запуск из любой папки:  node docs/discovery/samo-wiki/update.mjs
// Начинает со страницы onlinest:api и идёт по всем ссылкам внутри onlinest:api:* и onlinest:token.
// Страницы сохраняются как есть (исходник DokuWiki, `&do=export_raw`), по одному файлу на страницу.
// После запуска `git diff docs/discovery/samo-wiki/pages` показывает, что изменилось в документации.

import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://dokuwiki.samo.ru/doku.php';
const ROOT = 'onlinest:api';
const EXTRA = ['onlinest:token'];
const HERE = dirname(fileURLToPath(import.meta.url));
const PAGES = join(HERE, 'pages');
const PAUSE_MS = 150;

const inScope = (id) => id === ROOT || id.startsWith(`${ROOT}:`) || EXTRA.includes(id);

// Имя страницы DokuWiki: нижний регистр, пробелы и прочее — в «_».
const cleanId = (id) =>
  id
    .toLowerCase()
    .split(':')
    .map((part) => part.trim().replace(/[\s/]+/g, '_'))
    .filter((part) => part !== '')
    .join(':');

// Ссылка `[[цель|текст]]` → полное имя страницы или null (внешняя ссылка, якорь, interwiki).
function resolveLink(target, fromId) {
  let link = target.split('|')[0].split('#')[0].split('?')[0].trim();
  if (link === '' || /^[a-z]+:\/\//i.test(link) || link.includes('>') || link.includes('@')) return null;
  const ns = fromId.split(':').slice(0, -1);
  if (link.startsWith('..')) {
    link = [...ns.slice(0, -1), link.replace(/^\.\.:?/, '')].join(':');
  } else if (link.startsWith('.')) {
    link = [...ns, link.replace(/^\.:?/, '')].join(':');
  } else if (link.startsWith(':')) {
    link = link.slice(1);
  } else if (!link.includes(':')) {
    link = [...ns, link].join(':');
  }
  return cleanId(link);
}

// Примеры токенов из документации в копию не попадают: значения заменяются на {TOKEN}.
const hideTokens = (text) =>
  text
    .replace(/(oauth_token=)[0-9A-Za-z]{12,}/g, '$1{TOKEN}')
    .replace(/("(?:refresh_)?token":\s*")[0-9a-f]{32}(")/g, '$1{TOKEN}$2')
    .replace(/(<(?:refresh_)?token>)[0-9a-f]{32}(<)/g, '$1{TOKEN}$2');

const fileOf = (id) => {
  if (id === ROOT) return 'index.txt';
  const rest = id.startsWith(`${ROOT}:`) ? id.slice(ROOT.length + 1) : id.replace(/^onlinest:/, '_');
  return `${rest.split(':').join('/')}.txt`;
};

async function fetchRaw(id) {
  const url = `${BASE}?id=${encodeURIComponent(id)}&do=export_raw`;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (docs mirror)' } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      // На ссылку без страницы вики отвечает 200 и HTML «Эта страница ещё не существует».
      if (/^\s*<!DOCTYPE html/i.test(text)) return null;
      return text;
    } catch (err) {
      if (attempt >= 4) throw new Error(`${id}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

async function listFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full)));
    else out.push(full);
  }
  return out;
}

const queue = [ROOT, ...EXTRA];
const seen = new Set(queue);
const saved = [];
const missing = [];

while (queue.length > 0) {
  const id = queue.shift();
  const text = await fetchRaw(id);
  if (text === null || text.trim() === '') {
    missing.push(id);
  } else {
    const file = fileOf(id);
    await mkdir(dirname(join(PAGES, file)), { recursive: true });
    await writeFile(join(PAGES, file), hideTokens(text.replace(/\r\n/g, '\n')));
    saved.push({ id, file, bytes: Buffer.byteLength(text) });
    for (const match of text.matchAll(/\[\[([^\]]+)\]\]/g)) {
      const next = resolveLink(match[1], id);
      if (next && inScope(next) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  if (process.stdout.isTTY) {
    process.stdout.write(`\r${saved.length} сохранено, ${missing.length} пустых, в очереди ${queue.length}   `);
  }
  await new Promise((r) => setTimeout(r, PAUSE_MS));
}

// Файлы страниц, которых в документации больше нет.
const keep = new Set(saved.map((p) => join(PAGES, p.file)));
const removed = [];
for (const file of await listFiles(PAGES)) {
  if (!keep.has(file)) {
    await rm(file);
    removed.push(relative(PAGES, file));
  }
}

saved.sort((a, b) => a.file.localeCompare(b.file));
const total = saved.reduce((sum, p) => sum + p.bytes, 0);
const manifest = [
  '# Копия документации SAMO Online API',
  '',
  `Скачано: ${new Date().toISOString().slice(0, 10)}`,
  `Источник: ${BASE}?id=${ROOT} и все страницы по ссылкам внутри \`${ROOT}:*\`, плюс ${EXTRA.map((e) => `\`${e}\``).join(', ')}`,
  `Страниц: ${saved.length}, всего ${(total / 1024).toFixed(0)} КБ`,
  '',
  'Файл составляет `update.mjs`, руками не править.',
  '',
  '| Файл в `pages/` | Страница | Байт |',
  '|---|---|---|',
  ...saved.map((p) => `| \`${p.file}\` | \`${p.id}\` | ${p.bytes} |`),
  '',
  `## Ссылки на страницы, которых нет или которые пусты (${missing.length})`,
  '',
  ...(missing.length > 0 ? missing.sort().map((id) => `- \`${id}\``) : ['Нет.']),
  '',
].join('\n');
await writeFile(join(HERE, 'MANIFEST.md'), manifest);

console.log(`\nГотово: ${saved.length} страниц, ${(total / 1024).toFixed(0)} КБ.`);
if (missing.length > 0) console.log(`Пустых или отсутствующих: ${missing.length} (список в MANIFEST.md).`);
if (removed.length > 0) console.log(`Удалено файлов исчезнувших страниц: ${removed.length}: ${removed.join(', ')}`);
