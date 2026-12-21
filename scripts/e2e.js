// Browser-Test (Playwright): Kontopflicht, Lesen, Service Worker offline, CSP, Überlauf.
// Playwright ist keine Projektabhängigkeit. Aufruf, wenn Playwright installiert ist:
//   npm run test:e2e
// Optional: AXE=/pfad/zu/axe.min.js für eine Barrierefreiheitsprüfung, SCREENS=/ordner für Bildschirmfotos.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let chromium;
try { ({ chromium } = require('playwright')); } catch {
  console.log('Playwright ist nicht installiert – Browser-Test übersprungen.');
  process.exit(0);
}

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quraning-e2e-'));
const { server } = require('../server');
const SCREENS = process.env.SCREENS;
const AXE = process.env.AXE && fs.readFileSync(process.env.AXE, 'utf8');

async function main() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const basis = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const ergebnisse = [];
  const schritt = async (name, f) => { await f(); ergebnisse.push(name); console.log('✓ ' + name); };

  for (const breite of [360, 390, 768, 1280]) {
    const ctx = await browser.newContext({ viewport: { width: breite, height: breite < 700 ? 800 : 900 }, serviceWorkers: 'allow', bypassCSP: !!AXE });
    const page = await ctx.newPage();
    const konsole = [];
    // Abgelehnte Anfragen (401 nach Abmelden, 503 offline) sind erwartet; gewertet werden Skript- und CSP-Fehler.
    page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) konsole.push(m.text()); });
    page.on('pageerror', (e) => konsole.push(String(e)));
    const foto = async (name) => SCREENS && page.screenshot({ path: path.join(SCREENS, `${breite}-${name}.png`) });
    const ueberlauf = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const nurErste = breite === 360;

    await schritt(`${breite}px: ohne Konto nur Anmeldung, keine Navigation`, async () => {
      await page.goto(basis + '/#/quran/1');
      await page.waitForSelector('#email');
      assert.equal(await page.locator('#verse .vers-ar').count(), 0, 'kein Quran-Text ohne Anmeldung');
      assert.equal(await page.locator('#nav a').count(), 0);
      await foto('anmelden');
    });

    await schritt(`${breite}px: Registrieren und Startseite`, async () => {
      await page.goto(basis + '/#/registrieren');
      await page.fill('#name', 'Test ' + breite);
      await page.fill('#email', `e2e${breite}@test.at`);
      await page.fill('#pw', 'geheim123');
      await page.click('button.gross');
      await page.waitForFunction(() => location.hash === '' || location.hash === '#/');
      await page.waitForSelector('#nav a', { state: 'attached' });
      await page.waitForSelector('.haupt-karte');
      // Untere Leiste für Schüler: Start, Termine, Quran, Player, Mehr – Start ist markiert
      const leiste = await page.$$eval('#unten a', (as) => as.map((a) => [a.textContent.trim(), a.getAttribute('aria-current')]));
      assert.deepEqual(leiste.map((x) => x[0]), ['Start', 'Termine', 'Quran', 'Player', 'Mehr']);
      assert.equal(leiste[0][1], 'page');
      assert.ok(await page.locator('.ramadan').count(), 'Ramadan-Countdown auf der Startseite');
      await page.waitForSelector('#dua:not([hidden])');
      assert.equal(await ueberlauf(), 0, 'Startseite ohne seitlichen Überlauf');
      await foto('start');
    });

    if (nurErste) {
      await schritt('Nach Abmelden und Anmelden geht es zur ursprünglich aufgerufenen Seite', async () => {
        await page.evaluate(() => fetch('/api/abmelden', { method: 'POST' }));
        await page.goto(basis + '/#/quran/112');
        await page.reload();
        await page.waitForSelector('#email');
        await page.fill('#email', `e2e${breite}@test.at`);
        await page.fill('#pw', 'geheim123');
        await page.click('button.gross');
        await page.waitForFunction(() => location.hash === '#/quran/112' && document.querySelectorAll('#verse .vers-ar').length >= 4);
      });
    }

    await schritt(`${breite}px: Sure lesen (Al-Baqara)`, async () => {
      await page.goto(basis + '/#/quran/2');
      await page.waitForFunction(() => document.querySelectorAll('#verse .vers-ar').length > 100, null, { timeout: 15000 });
      await foto('sure2');
      // Offenes Tanwīn wird für die Schrift in Unicode-Standardzeichen angezeigt (2:2 هُدٗى → U+08F0)
      const tanwin = await page.evaluate(() => {
        const t = [...document.querySelectorAll('#verse .vers-ar')].map((e) => e.textContent).join('');
        return { alt: /[\u0656\u0657\u065E]/.test(t), neu: /[\u08F0-\u08F2]/.test(t), v2: document.querySelector('#v2 .vers-ar').textContent };
      });
      assert.equal(tanwin.alt, false, 'keine KFGQPC-Tanwīn-Zeichen in der Anzeige');
      assert.ok(tanwin.neu && tanwin.v2.includes('\u08F0'), 'offenes Tanwīn als U+08F0–U+08F2');
      assert.equal(await ueberlauf(), 0, 'Sure-Seite ohne seitlichen Überlauf');
    });

    if (nurErste) {
      await schritt('Vers-Menü: öffnen, Lesezeichen setzen, mit Escape schließen; Optionen ausklappen', async () => {
        await page.goto(basis + '/#/quran/112');
        await page.waitForSelector('#v1 .punkte');
        await page.click('#v1 .punkte');
        assert.equal(await page.getAttribute('#v1 .punkte', 'aria-expanded'), 'true');
        await page.click('#v1 .menue [data-akt="lesezeichen"]');
        await page.waitForFunction(() => document.querySelector('#v1').classList.contains('lz'));
        await page.waitForFunction(() => document.querySelector('#v1 .menue').hidden);
        await page.click('#v2 .punkte');
        await page.keyboard.press('Escape');
        assert.equal(await page.getAttribute('#v2 .punkte', 'aria-expanded'), 'false');
        assert.ok(await page.locator('#lese-optionen').isHidden());
        await page.click('#optionen-knopf');
        assert.ok(await page.locator('#lese-optionen').isVisible());
        await page.goto(basis + '/#/lesezeichen');
        await page.waitForFunction(() => /112:1/.test(document.querySelector('#app').innerText));
      });

      await schritt('Konto: Profil, dieses Gerät, Kalender-Link, Datenexport', async () => {
        await page.goto(basis + '/#/konto');
        await page.waitForSelector('.profil');
        const text = await page.locator('#app').innerText();
        assert.match(text, /Dieses Gerät/);
        assert.match(text, /Daten herunterladen/);
        assert.equal(await page.getAttribute('#unten a[href="#/mehr"]', 'aria-current'), 'page', 'Konto gehört zu „Mehr“');
        assert.equal(await ueberlauf(), 0);
        await foto('konto');
      });

      await schritt('Wiederholen: leer, nach „gelernt“ fällig, Bewertung verschiebt den Abschnitt', async () => {
        await page.goto(basis + '/#/wiederholen');
        await page.waitForSelector('.leer-karte');
        await page.evaluate(() => api('/api/daten/gelernt', { method: 'PUT', body: { wert: { 112: [1, 2, 3, 4] } } }));
        await page.reload();
        await page.waitForSelector('.w-karte');
        assert.equal(await page.locator('.w-karte').count(), 1);
        assert.equal(await ueberlauf(), 0, 'Wiederholen ohne seitlichen Überlauf');
        await foto('wiederholen');
        await page.click('.w-knopf.sicher');
        await page.waitForSelector('.leer-karte.fertig');
        assert.match(await page.locator('#app').innerText(), /Demnächst[\s\S]*Al-Ikhlas/i);
        await page.goto(basis + '/#/');
        await page.waitForSelector('.wiederholen-zeile');
        assert.match(await page.locator('.wiederholen-zeile').innerText(), /Für heute alles wiederholt/);
      });
    }

    if (AXE) {
      await schritt(`${breite}px: axe ohne schwere Verstöße auf Start und Sure`, async () => {
        for (const ziel of ['/#/', '/#/quran/1']) {
          await page.goto(basis + ziel);
          await page.waitForTimeout(800);
          await page.addScriptTag({ content: AXE });
          const r = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }));
          const schwer = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
          for (const v of r.violations) console.log(`  axe ${ziel}: ${v.id} (${v.impact}, ${v.nodes.length}×)`);
          assert.equal(schwer.length, 0, `${ziel}: ${schwer.map((v) => v.id).join(', ')}`);
        }
      });
    }

    if (nurErste) {
      await schritt('Offline: App-Hülle und gelesene Sure aus dem Cache, ungeladene Sure mit klarer Meldung', async () => {
        await page.goto(basis + '/#/quran/1');
        await page.evaluate(() => navigator.serviceWorker.ready);
        await page.reload();
        await page.waitForFunction(() => !!navigator.serviceWorker.controller);
        await page.goto(basis + '/#/quran/1');
        await page.waitForTimeout(1000);
        await ctx.setOffline(true);
        await page.reload();
        await page.waitForFunction(() => document.querySelectorAll('#verse .vers-ar').length >= 7, null, { timeout: 10000 });
        await foto('offline-sure1');
        assert.ok(await page.evaluate(() => !!localStorage.getItem('offline-konto')));
        assert.doesNotMatch(await page.evaluate(() => localStorage.getItem('offline-konto')), /@/, 'keine E-Mail auf dem Gerät');
        await page.goto(basis + '/#/quran/99');
        await page.waitForTimeout(1500);
        const text = await page.locator('main, #app, body').first().innerText();
        assert.match(text, /Internet|offline/i, 'verständliche Offline-Meldung');
        assert.doesNotMatch(text, /undefined|Cannot read/, 'kein technischer Fehlertext');
        await foto('offline-sure99');
        await ctx.setOffline(false);
      });

      await schritt('Abmelden entfernt lokale Daten und führt zur Anmeldung', async () => {
        await page.goto(basis + '/#/konto');
        await page.locator('#abmelden').click();
        await page.waitForFunction(() => location.hash === '#/anmelden');
        assert.equal(await page.evaluate(() => localStorage.getItem('offline-konto')), null, 'Offline-Eintrag entfernt');
        await page.goto(basis + '/#/lesezeichen');
        await page.reload();
        await page.waitForSelector('#email');
        assert.equal(await page.locator('#nav a').count(), 0);
      });
    }

    // Mit AXE ist die CSP im Test abgeschaltet (axe wird eingeschleust); CSP-Verstöße dann ohne AXE prüfen.
    const csp = konsole.filter((t) => /Content Security Policy|Refused to/i.test(t));
    assert.deepEqual(csp, [], `${breite}px: CSP-Verstöße`);
    assert.deepEqual(konsole, [], `${breite}px: Konsolenfehler`);
    await ctx.close();
  }

  await browser.close();
  server.close();
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  console.log(`\nAlle ${ergebnisse.length} Browser-Schritte bestanden.`);
  process.exit(0);
}

main().catch((e) => { console.error('✗', e); process.exit(1); });
