// A probe of Booking hotel pages (task 12, step 1). A plain headless Chromium of Playwright:
// no stealth, no user agent or language override, no proxy, no clicks, no dates. One page per
// hotel, a pause between hotels; a "not a robot" check stops the whole run.
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const night = process.argv[2] ?? '1';
const out = `/work/night-${night}`;
await mkdir(out, { recursive: true });
const hotels = JSON.parse(await readFile('/work/hotels.json', 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];

// The life of a photo address: fetch what an earlier run saved, by a plain request.
const lives = [];
for (const dir of (await readdir('/work')).filter((d) => d.startsWith('night-') && d !== `night-${night}`)) {
  try {
    const before = JSON.parse(await readFile(`/work/${dir}/result.json`, 'utf8'));
    for (const row of before.rows.filter((r) => r.photo).slice(0, 3)) {
      const res = await fetch(row.photo);
      lives.push({ from: dir, status: res.status, type: res.headers.get('content-type'), bytes: (await res.arrayBuffer()).byteLength });
    }
  } catch (e) { lives.push({ from: dir, error: String(e).slice(0, 100) }); }
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
let stopped = null;
for (const [i, hotel] of hotels.entries()) {
  const url = i % 5 === 4 ? `${hotel.url}?lang=ru` : hotel.url.replace(/\.html$/, '.ru.html');
  const page = await context.newPage();
  const row = { name: hotel.name, cc: hotel.cc, asked: url.includes('?lang') ? 'lang=ru' : '.ru.html' };
  const started = Date.now();
  try {
    const first = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    row.firstStatus = first?.status() ?? null;
    let html = '';
    for (let t = 0; t < 12; t++) {
      html = await page.content();
      if (/RoomData:|hprt-table|property-description|hp_hotel_name/.test(html)) break;
      await sleep(5000);
    }
    row.seconds = Math.round((Date.now() - started) / 100) / 10;
    row.finalUrl = page.url().split('?')[0];
    row.title = (await page.title()).slice(0, 90);
    row.lang = await page.evaluate(() => document.documentElement.lang);
    row.bytes = html.length;
    row.hotelPage = /RoomData:|hprt-table|hp_hotel_name|property-description/.test(html);
    row.robotCheck = !row.hotelPage && /captcha|not a robot|не робот|verify you are human|challenge/i.test(html);
    row.roomDataBlocks = new Set(html.match(/RoomData:\d+/g) ?? []).size;
    row.hasPropertyGallery = /PropertyGallery/.test(html);
    const photos = new Set(html.match(/https:\/\/cf\.bstatic\.com\/xdata\/images\/hotel\/max\d+x?\d*\/\d+\.jpg\?k=[a-f0-9]+/g) ?? []);
    row.photoAddresses = photos.size;
    row.photoIds = new Set([...photos].map((p) => p.match(/\/(\d+)\.jpg/)[1])).size;
    row.photo = [...photos][0] ?? null;
    row.tableRooms = await page.locator('table tr [data-room-id], a.hprt-roomtype-link, [data-testid="room-name"]').count().catch(() => 0);
    await writeFile(`${out}/${String(i + 1).padStart(2, '0')}-${hotel.cc}.html.gz`, gzipSync(html));
  } catch (e) {
    row.error = String(e).slice(0, 160);
  }
  await page.close();
  rows.push(row);
  console.log(JSON.stringify(row));
  if (row.robotCheck) { stopped = `robot check at hotel ${i + 1}`; break; }
  if (i < hotels.length - 1) await sleep(25_000);
}
await browser.close();
await writeFile(`${out}/result.json`, JSON.stringify({ night, at: new Date().toISOString(), stopped, lives, rows }, null, 1));
console.log('DONE', stopped ?? 'all', JSON.stringify(lives));
