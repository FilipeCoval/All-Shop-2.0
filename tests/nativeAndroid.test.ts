import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const capacitorConfig = read('capacitor.config.ts');
const androidBuild = read('android/app/build.gradle');
const androidManifest = read('android/app/src/main/AndroidManifest.xml');
const mainActivity = read('android/app/src/main/java/pt/allshop/app/MainActivity.java');
const updatePlugin = read('android/app/src/main/java/pt/allshop/app/AppUpdatePlugin.java');
const nativeRuntime = read('src/native/nativeRuntime.ts');
const updatePrompt = read('components/NativeUpdatePrompt.tsx');
const orderTutorial = read('components/OrderTutorial.tsx');
const installPrompt = read('components/InstallPrompt.tsx');
const appEntry = read('index.tsx');

assert.match(capacitorConfig, /appId:\s*'pt\.allshop\.app'/);
assert.match(capacitorConfig, /webDir:\s*'dist'/);
assert.doesNotMatch(capacitorConfig, /server:\s*\{[^}]*url:/s, 'a app publicada nunca deve carregar o site por server.url');
assert.match(capacitorConfig, /allowMixedContent:\s*false/);
assert.match(androidBuild, /applicationId "pt\.allshop\.app"/);
assert.match(androidBuild, /com\.google\.android\.play:app-update:2\.1\.0/);
assert.doesNotMatch(androidManifest, /REQUEST_INSTALL_PACKAGES/, 'a versão Play não instala APKs por fora');
assert.match(androidManifest, /android:usesCleartextTraffic="false"/);
assert.match(androidManifest, /android:autoVerify="true"/);
assert.match(mainActivity, /registerPlugin\(AppUpdatePlugin\.class\)/);
assert.match(updatePlugin, /AppUpdateType\.FLEXIBLE/);
assert.match(updatePlugin, /AppUpdateType\.IMMEDIATE/);
assert.match(updatePlugin, /completeUpdate\(\)/);
assert.match(nativeRuntime, /Capacitor\.isNativePlatform\(\)/);
assert.match(nativeRuntime, /appStateChange/);
assert.match(nativeRuntime, /allshop:native-resume/);
assert.match(updatePrompt, /Nova versão disponível/);
assert.match(updatePrompt, /priority >= 4/);
assert.match(orderTutorial, /allshop:pending-external-order/);
assert.match(orderTutorial, /allshop:native-resume/);
assert.match(installPrompt, /isNativeAllShopApp/);
assert.match(appEntry, /if \(!isNativeAllShopApp\) registerAllShopPwa\(\)/);

console.log('Android native shell regressions: OK');
