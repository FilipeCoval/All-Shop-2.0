import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

const rootUrl = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, rootUrl), 'utf8');
const readPngSize = (path: string) => {
  const contents = readFileSync(new URL(path, rootUrl));
  assert.equal(contents.subarray(1, 4).toString('ascii'), 'PNG', `${path} deve ser PNG.`);
  return { width: contents.readUInt32BE(16), height: contents.readUInt32BE(20) };
};

const expectedAssets: Record<string, { width: number; height: number }> = {
  'public/brand/all-shop-logo.png': { width: 1774, height: 887 },
  'public/brand/all-shop-logo-dark.png': { width: 1774, height: 887 },
  'public/brand/all-shop-icon-192.png': { width: 192, height: 192 },
  'public/brand/all-shop-icon-512.png': { width: 512, height: 512 },
  'public/brand/all-shop-icon-maskable-512.png': { width: 512, height: 512 },
  'public/brand/all-shop-apple-touch-icon-180.png': { width: 180, height: 180 },
  'public/brand/all-shop-favicon-48.png': { width: 48, height: 48 },
  'public/brand/all-shop-favicon-32.png': { width: 32, height: 32 },
  'public/brand/all-shop-badge-96.png': { width: 96, height: 96 },
  'public/brand/all-shop-share-1200x630.png': { width: 1200, height: 630 },
};

for (const [path, dimensions] of Object.entries(expectedAssets)) {
  assert.equal(existsSync(new URL(path, rootUrl)), true, `${path} deve existir.`);
  assert.ok(statSync(new URL(path, rootUrl)).size > 500, `${path} não pode estar vazio.`);
  assert.deepEqual(readPngSize(path), dimensions, `${path} tem dimensões inesperadas.`);

  const adminPath = path.replace('public/brand/', 'admin-app/public/brand/');
  assert.equal(existsSync(new URL(adminPath, rootUrl)), true, `${adminPath} deve existir.`);
  assert.deepEqual(readPngSize(adminPath), dimensions, `${adminPath} tem dimensões inesperadas.`);
}

const storeManifest = JSON.parse(read('public/manifest.webmanifest')) as { icons: Array<{ src: string; sizes: string; purpose: string }> };
const adminManifest = JSON.parse(read('public/admin.webmanifest')) as { icons: Array<{ src: string; sizes: string; purpose: string }> };
const standaloneAdminManifest = JSON.parse(read('admin-app/public/manifest.webmanifest')) as { icons: Array<{ src: string; sizes: string; purpose: string }> };

for (const manifest of [storeManifest, adminManifest, standaloneAdminManifest]) {
  assert.ok(manifest.icons.some((icon) => icon.src === '/brand/all-shop-icon-192.png' && icon.sizes === '192x192'));
  assert.ok(manifest.icons.some((icon) => icon.src === '/brand/all-shop-icon-512.png' && icon.sizes === '512x512'));
  assert.ok(manifest.icons.some((icon) => icon.src === '/brand/all-shop-icon-maskable-512.png' && icon.purpose === 'maskable'));
}

const identitySources = [
  'constants.ts',
  'index.html',
  'admin.html',
  'admin-app/index.html',
  'api/og.ts',
  'api/send-push.ts',
  'components/Header.tsx',
  'components/MobileMenu.tsx',
  'App.tsx',
  'services/server/order-telegram.ts',
  'services/server/preorder-telegram.ts',
  'services/server/admin-push.ts',
  'src/components/BrandLogo.tsx',
  'src/features/admin/AdminDashboard.tsx',
  'src/features/admin/AdminPushControls.tsx',
  'src/server/adminRoutes/marketing.ts',
  'src/server/adminRoutes/misc.ts',
  'src/server/adminRoutes/orders.ts',
].map(read).join('\n');

assert.doesNotMatch(identitySources, /nSiZKBf|i\.imgur\.com/);
assert.match(read('constants.ts'), /LOGO_DARK_URL/);
assert.match(read('constants.ts'), /LOGO_SHARE_URL/);
assert.match(read('constants.ts'), /LOGO_URL = "\/brand\/all-shop-logo\.png"/);
assert.match(read('components/Header.tsx'), /isDarkMode \? LOGO_DARK_URL : LOGO_URL/);
assert.match(read('src/features/admin/AdminDashboard.tsx'), /src=\{LOGO_DARK_URL\}/);
assert.match(read('src/features/admin/AdminDashboard.tsx'), /src=\{LOGO_ICON_URL\}/);
assert.match(read('services/server/order-telegram.ts'), /sendPhoto/);
assert.match(read('services/server/preorder-telegram.ts'), /sendOperationsTelegramMessage/);
for (const clientFile of ['constants.ts', 'App.tsx', 'components/Dashboard.tsx']) {
  assert.doesNotMatch(read(clientFile), /TELEGRAM_BOT_TOKEN|TELEGRAM_CHAT_ID|api\.telegram\.org\/bot|notifyNewOrder|server\/order-telegram/);
}
assert.match(read('index.html'), /all-shop-share-1200x630\.png/);
assert.match(read('index.html'), /all-shop-favicon-32\.png\?v=2/);
assert.match(read('admin.html'), /all-shop-favicon-48\.png\?v=2/);
assert.match(read('scripts/build-brand-assets.ps1'), /New-BrandFavicon 32 0/);

console.log('Brand identity regressions: OK');
