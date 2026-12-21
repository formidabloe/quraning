# Quraning online stellen (HTTPS + TURN)

Diese Anleitung bringt die App ins Internet, damit der Videounterricht auf echten Handys funktioniert.

**Warum HTTPS?** Handys geben Kamera, Mikrofon und Push-Erinnerungen nur auf sicheren Seiten (`https://`) frei.
**Warum TURN?** In vielen Mobilfunknetzen können sich zwei Handys nicht direkt verbinden. Dann leitet ein TURN-Server das Video weiter.

Dauer: etwa 1 Stunde. Kosten: etwa 4–6 € im Monat für einen kleinen Server.

---

## Was du brauchst

1. **Einen kleinen Linux-Server (VPS)**, z. B. bei Hetzner, Netcup, Strato oder IONOS.
   Empfohlen: Ubuntu 24.04, 2 GB RAM, eine feste öffentliche IP-Adresse.
2. **Eine Domain**, z. B. `meinquran.de`. Dazu kommen zwei Unteradressen:
   - `app.meinquran.de` für die App
   - `turn.meinquran.de` für den TURN-Server
3. Ein Terminal am eigenen Rechner (Windows: PowerShell, Mac: Terminal).

In dieser Anleitung steht **`1.2.3.4`** für die IP deines Servers und **`meinquran.de`** für deine Domain. Ersetze beides überall durch deine echten Werte.

---

## Schritt 1: Domain auf den Server zeigen lassen

Lege beim Domain-Anbieter in der DNS-Verwaltung zwei **A-Einträge** an:

| Name   | Typ | Wert      |
|--------|-----|-----------|
| `app`  | A   | `1.2.3.4` |
| `turn` | A   | `1.2.3.4` |

Es kann bis zu einer Stunde dauern, bis die Einträge wirken. Prüfen kannst du das so: `ping app.meinquran.de` muss `1.2.3.4` anzeigen.

## Schritt 2: Auf dem Server anmelden und Grundlagen einrichten

```bash
ssh root@1.2.3.4

apt update && apt upgrade -y
apt install -y git curl ufw

# Node.js 22 installieren
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
node -v      # muss v22.13 oder neuer zeigen

# Eigener Benutzer für die App (sicherer als root)
adduser --system --group --home /opt/quraning quran
```

## Schritt 3: Firewall öffnen

```bash
ufw allow OpenSSH
ufw allow 80/tcp            # für das HTTPS-Zertifikat
ufw allow 443/tcp           # die App
ufw allow 3478/tcp          # TURN
ufw allow 3478/udp          # TURN
ufw allow 5349/tcp          # TURN über TLS (für strenge Netze)
ufw allow 49160:49200/udp   # TURN-Videodaten
ufw enable
```

Hat dein Anbieter zusätzlich eine eigene Firewall im Webportal (z. B. Hetzner Cloud Firewall)? Dann gib dort dieselben Ports frei.

## Schritt 4: App installieren

```bash
cd /opt/quraning
git clone https://github.com/formidabloe/quraning.git code
cd code
npm install --omit=dev
mkdir -p /opt/quraning/daten
chown -R quran:quran /opt/quraning
```

Kurzer Test: `sudo -u quran npm start` muss `Quraning läuft auf http://localhost:3000` zeigen. Danach mit `Strg + C` beenden.

## Schritt 5: TURN-Server (coturn) einrichten

```bash
apt install -y coturn
```

Erzeuge ein langes gemeinsames Geheimnis: `openssl rand -hex 32`. Die App erzeugt damit für jeden Nutzer eigene
Zugangsdaten, die nach 4 Stunden ablaufen. So kann niemand deinen TURN-Server dauerhaft mitbenutzen.
Dann die Datei `/etc/turnserver.conf` komplett ersetzen:

```bash
nano /etc/turnserver.conf
```

```ini
listening-port=3478
tls-listening-port=5349
external-ip=1.2.3.4
realm=turn.meinquran.de
server-name=turn.meinquran.de
fingerprint
use-auth-secret
static-auth-secret=DEIN_GEHEIMNIS
min-port=49160
max-port=49200
cert=/etc/coturn/fullchain.pem
pkey=/etc/coturn/privkey.pem
no-cli
no-multicast-peers
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
```

Die Zertifikate für `turn.meinquran.de` kommen in Schritt 7 dazu. Bis dahin funktioniert TURN ohne TLS über Port 3478, und das reicht in den meisten Fällen.

## Schritt 6: App als Dienst starten (läuft immer, auch nach Neustart)

```bash
nano /etc/systemd/system/quraning.service
```

```ini
[Unit]
Description=Quraning
After=network.target

[Service]
User=quran
WorkingDirectory=/opt/quraning/code
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server.js
Restart=always
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=DATA_DIR=/opt/quraning/daten
Environment=COOKIE_SECURE=1
Environment=TRUST_PROXY=loopback
Environment=BASIS_URL=https://app.meinquran.de
Environment=ADMIN_EMAILS=deine-adresse@meinquran.de
Environment=LEHRER_CODE=EIN_LANGER_CODE_FUER_LEHRER
Environment=VAPID_SUBJECT=mailto:deine-adresse@meinquran.de
Environment=TURN_URL=turn:turn.meinquran.de:3478?transport=udp,turn:turn.meinquran.de:3478?transport=tcp,turns:turn.meinquran.de:5349?transport=tcp
Environment=TURN_SECRET=DEIN_GEHEIMNIS

[Install]
WantedBy=multi-user.target
```

Was die Einstellungen bedeuten:

- `DATA_DIR`: Hier liegt die Datenbank mit Konten, Terminen, Anwesenheit und Hifz. **Diesen Ordner regelmäßig sichern.**
- `COOKIE_SECURE=1`: Die Anmeldung läuft nur über HTTPS.
- `BASIS_URL`: Damit stimmen Einladungslinks und der Kalender-Link.
- `NODE_ENV=production`: Lehrerkonten nur mit `LEHRER_CODE` oder Freischaltung durch einen Admin.
- `TRUST_PROXY=loopback`: Die App sieht hinter Caddy die echte IP. Sonst teilen sich alle Nutzer eine Grenze bei der
  Anmeldung.
- `ADMIN_EMAILS`: Dieses Konto (einmal normal registrieren) darf Lehrer freischalten und die Übersetzung verwalten.
- `LEHRER_CODE`: Diesen Code gibst du deinen Lehrkräften. Mit ihm ist ein Lehrerkonto sofort freigeschaltet. Ohne Code
  wartet das Konto auf einen Admin. Eine Oberfläche dafür kommt noch, bis dahin `LEHRER_CODE` verwenden.
- `TURN_SECRET`: muss genau dasselbe sein wie `static-auth-secret` in Schritt 5.

Die Datei enthält Geheimnisse. Lesbar nur für root: `chmod 600 /etc/systemd/system/quraning.service`.

```bash
systemctl daemon-reload
systemctl enable --now quraning
systemctl status quraning     # muss "active (running)" zeigen
```

## Schritt 7: HTTPS mit Caddy (Zertifikat kommt automatisch)

Caddy holt sich selbst ein kostenloses Let's-Encrypt-Zertifikat und erneuert es automatisch.

```bash
apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy
```

Dann die Datei `/etc/caddy/Caddyfile` komplett ersetzen:

```
app.meinquran.de {
    encode zstd gzip
    reverse_proxy localhost:3000
}

turn.meinquran.de {
    respond "TURN" 200
}
```

Der zweite Block sorgt nur dafür, dass Caddy auch für `turn.meinquran.de` ein Zertifikat holt. Das Zertifikat braucht coturn.

```bash
systemctl reload caddy
```

Caddy leitet auch die WebSocket-Verbindung für den Videoraum (`/ws`) automatisch weiter. Dafür musst du nichts einstellen.

**Zertifikat an coturn geben** (einmal einrichten, danach läuft es von selbst):

```bash
nano /usr/local/bin/turn-zertifikat.sh
```

```bash
#!/bin/sh
Q=/var/lib/caddy/.local/share/caddy/certificates/acme-v02.api.letsencrypt.org-directory/turn.meinquran.de
mkdir -p /etc/coturn
cp $Q/turn.meinquran.de.crt /etc/coturn/fullchain.pem
cp $Q/turn.meinquran.de.key /etc/coturn/privkey.pem
chown turnserver:turnserver /etc/coturn/*.pem
systemctl restart coturn
```

```bash
chmod +x /usr/local/bin/turn-zertifikat.sh
sleep 30 && /usr/local/bin/turn-zertifikat.sh
systemctl enable coturn
# jede Woche erneuern
echo "0 4 * * 1 root /usr/local/bin/turn-zertifikat.sh" > /etc/cron.d/turn-zertifikat
```

Wenn `cp` meldet, dass die Datei fehlt: Warte eine Minute und führe das Skript noch einmal aus. Caddy holt das Zertifikat erst beim ersten Start.

## Schritt 8: Prüfen, ob alles läuft

1. Öffne am Rechner `https://app.meinquran.de`. Ein Schloss in der Adresszeile bedeutet: HTTPS funktioniert.
2. Registriere dich (Konto aus `ADMIN_EMAILS`) und öffne dann `https://app.meinquran.de/api/ice`. Dort müssen
   `turn:turn.meinquran.de…`, ein `username` (Zahl:Zahl) und ein `credential` stehen.
3. **TURN testen:** Öffne https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/
   - Trage ein: `turn:turn.meinquran.de:3478`, dazu `username` und `credential` aus Schritt 8.2 (gelten 4 Stunden).
   - Klicke „Gather candidates“.
   - Steht dort eine Zeile mit **`relay`**, funktioniert TURN.

## Schritt 9: Videocall mit echten Handys testen

Du brauchst **zwei Handys**. Am besten ist eines im WLAN und eines im **Mobilfunknetz** (WLAN aus). Das ist der schwierigste Fall.

1. **Handy A (Lehrer):** `https://app.meinquran.de` öffnen → Registrieren → Rolle **Lehrer** → bei „Lehrer-Freischaltcode“ den `LEHRER_CODE` eingeben. Den angezeigten **Lehrer-Code** für die Schüler notieren.
2. **Handy B (Schüler):** Seite öffnen → Registrieren → Rolle **Schüler** → Lehrer-Code eingeben.
3. **Lehrer:** Termine → Neuer Termin → Beginn in 5 Minuten → Schüler auswählen → Speichern.
4. Auf beiden Handys **„Zum Startbildschirm hinzufügen“** wählen. Die App erscheint dann wie eine normale App. Unter Einstellungen die Erinnerungen einschalten.
   (iPhone: Push-Erinnerungen gehen nur mit iOS 16.4 oder neuer und nur, wenn die App vom Startbildschirm geöffnet wird.)
5. Beide drücken **„Unterricht beitreten“** und erlauben Kamera und Mikrofon.
6. Prüfen:
   - [ ] Beide sehen und hören sich.
   - [ ] Der Lehrer sieht unter **Anwesend**, dass der Schüler automatisch als anwesend eingetragen ist.
   - [ ] Chat und Quran-Ansicht (der Lehrer blättert, der Schüler folgt) funktionieren.
   - [ ] Nach dem Termin steht der Schüler in der Anwesenheitsliste.

## Wenn etwas nicht klappt

| Problem | Lösung |
|---|---|
| Kamera wird nicht gefragt | Die Seite läuft nicht über `https://`. Prüfe Schritt 7. |
| Schwarzes Video nur im Mobilfunknetz | TURN geht nicht. Prüfe Schritt 3 (Ports), das Geheimnis in Schritt 5 und 6 und den Test in Schritt 8.3. |
| „Dein Lehrerkonto ist noch nicht freigeschaltet“ | Ohne gültigen `LEHRER_CODE` wartet das Konto auf einen Admin. Code bei der Registrierung angeben. |
| „Zu viele Versuche“ für alle gleichzeitig | `TRUST_PROXY=loopback` fehlt (Schritt 6). |
| Anmeldung „vergisst“ einen sofort | `COOKIE_SECURE=1` ist gesetzt, aber die Seite wurde über `http://` geöffnet. Nutze `https://`. |
| Seite lädt nicht | `systemctl status quraning` und `journalctl -u quraning -n 50` zeigen den Fehler. |
| Keine Erinnerungen auf dem Handy | In den Einstellungen der App einschalten und die Benachrichtigungen im Handy erlauben. Auf dem iPhone die App vom Startbildschirm aus öffnen. |

## Später aktualisieren

```bash
cd /opt/quraning/code && sudo -u quran git pull
sudo -u quran npm install --omit=dev
systemctl restart quraning
```

## Sichern

Wichtig ist nur der Ordner `/opt/quraning/daten`. Er enthält die Datenbank und die Schlüssel für Push-Nachrichten.
Die Datenbank wird im laufenden Betrieb geschrieben. Für eine saubere Kopie einmal `apt install -y sqlite3`, dann:

```bash
sqlite3 /opt/quraning/daten/app.db ".backup '/root/app-$(date +%F).db'"
tar czf ~/sicherung-$(date +%F).tgz -C /opt/quraning --exclude='daten/app.db*' daten /root/app-$(date +%F).db
```

Die Sicherung enthält persönliche Daten (auch von Kindern). Verschlüsselt und nicht auf demselben Server aufbewahren.
Die Wiederherstellung ab und zu ausprobieren.

## Hinweis

Gruppenunterricht läuft direkt zwischen den Geräten (Mesh). Das funktioniert gut mit **bis zu etwa 6 Personen** pro Termin. Für größere Gruppen bräuchte es einen Medienserver (SFU).
