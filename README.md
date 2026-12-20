# Globetrotter — Öffentlicher Produktionsbetrieb & Betriebsanleitung

Interaktives Online-Weltreisespiel mit Beamer-Lobby (`/host`), Smartphone-Steuerung (`/play`), lokalem Hot-Seat-/KI-Modus (`/local`), optionalem Weltwissen-Quiz, Admin-Redaktion (`/admin`) sowie rechtlichen Platzhalterseiten (`/impressum`, `/datenschutz`).

---

## 1. Schnellstart (Lokal / Entwicklung)

```bash
npm install
cp .env.example .env
npm run dev
```

* App & API laufen auf **Port 3000** (`http://localhost:3000`).
* Gesundheitscheck: `GET /health` und `GET /api/health` → `200 OK` (`{"ok":true,"status":"ok","dbDriver":"sqlite",...}`).
* Tests ausführen: `npm test`
* Typprüfung & Produktions-Build: `npm run lint && npm run build`

---

## 2. Betrieb mit Docker (`docker compose up`)

1. `.env` anlegen und mindestens `ALLOWED_ORIGIN` sowie `ADMIN_TOKEN` setzen:
   ```bash
   cp .env.example .env
   openssl rand -hex 32   # als ADMIN_TOKEN eintragen
   ```
   Beispiel `.env`:
   ```env
   ALLOWED_ORIGIN=https://spiel.deine-domain.de
   APP_URL=https://spiel.deine-domain.de
   ADMIN_TOKEN=<dein-32-byte-hex-token>
   DB_DRIVER=sqlite
   SQLITE_PATH=/data/spiel.db
   ```
2. Container bauen und starten:
   ```bash
   mkdir -p data
   docker compose up -d --build
   ```
3. Prüfen:
   ```bash
   curl -fsS http://127.0.0.1:3000/health
   docker compose logs -f app
   ```

Das `Dockerfile` nutzt `node:22-alpine`, läuft als **Non-Root-User (`node`)**, speichert die SQLite-Datenbank persistent im gemounteten Volume `./data:/data` und bringt einen integrierten `HEALTHCHECK` auf `/health` mit.

---

## 3. Sicherheitskonfiguration

* **Origin-Schutz (`ALLOWED_ORIGIN`)**: Steuert sowohl Express-CORS als auch den Socket.IO-Handshake. Mehrere Domains kommagetrennt angeben (`https://spiel.example.de,https://www.spiel.example.de`).
* **Rate Limiting & Raumlimit**:
  * Maximal **20 gleichzeitige Spielräume** im Arbeitsspeicher (Räume ohne Aktivität verfallen nach 30 Minuten).
  * Rate-Limiting pro IP für `room:create` (5/Min.) und `room:join` (15/Min.) sowie Aktions-Flood-Schutz.
* **Spielernamen**: Maximal 16 Zeichen, Prüfung auf leere Namen, Duplikate innerhalb eines Raums, HTML/Steuerzeichen-Bereinigung sowie Wort-Blockliste.
* **Payload-Validierung & Header**: Alle Socket.IO- und Admin-Payloads werden serverseitig mit `zod` validiert; `helmet` setzt Sicherheitsheader und Content Security Policy im Produktionsmodus.
* **Admin-Token**: `ADMIN_TOKEN` wird ausschließlich über Umgebungsvariablen bezogen (kein Standard-Passwort).
* **Keine Tracking-Cookies**: Es werden ausschließlich technisch notwendige `localStorage`/`sessionStorage`-Einträge (Sitzungs-Tokens für Reconnect, Intro-Flag, lokaler Spielstand) verwendet.

---

## 4. Reverse Proxy: Nginx & Plesk (HTTPS + WebSockets)

Für Socket.IO-Verbindungen (`/socket.io/`) **müssen** `Upgrade`- und `Connection`-Header sowie lange Lese-Timeouts konfiguriert werden.

### A) Standalone Nginx (mit HTTPS / Certbot)

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name spiel.deine-domain.de;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name spiel.deine-domain.de;

    ssl_certificate     /etc/letsencrypt/live/spiel.deine-domain.de/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/spiel.deine-domain.de/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;

        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}
```

### B) Plesk (Apache & Nginx-Einstellungen → *Zusätzliche nginx-Anweisungen*)

In Plesk unter **Hosting & DNS → Apache & Nginx-Einstellungen**:
1. SSL/TLS-Unterstützung + *Dauerhafte, für SEO geeignete 301-Weiterleitung von HTTP zu HTTPS* aktivieren.
2. Im Feld **Zusätzliche nginx-Anweisungen** (HTTP + HTTPS) eintragen:
   ```nginx
   location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_read_timeout 86400s;
       proxy_send_timeout 86400s;
   }
   ```
   *(Hinweis: Falls in Plesk bereits eine Proxy-Regel existiert, *Proxy-Modus* ggf. deaktivieren oder direkt die Plesk-Docker-Proxy-Regel nutzen und WebSocket-Support aktivieren.)*

---

## 5. Hinweise für Cloudflare (CDN / Proxy)

Wenn die Domain über Cloudflare (orangene Wolke) läuft:
1. **SSL/TLS → Überblick**: Auf **Voll (Strikt)** stellen (Origin-Zertifikat oder Let's Encrypt auf dem Server erforderlich).
2. **Netzwerk → WebSockets**: Muss **EIN** sein (im kostenlosen Plan standardmäßig verfügbar).
3. **Caching → Cache Rules**: `/socket.io/*` und `/api/*` **nicht** cachen (**Bypass Cache**).
4. **Echte Client-IP**: Der Server liest `CF-Connecting-IP` bzw. `X-Forwarded-For` automatisch für das Rate-Limiting aus. Stellen Sie sicher, dass Port 3000 nicht direkt aus dem Internet erreichbar ist (Firewall / `127.0.0.1:3000:3000` in Docker Compose bei lokalem Nginx).
5. **Timeouts**: Cloudflare schließt inaktive WebSocket-Verbindungen nach ~100s ohne Traffic; Socket.IO sendet alle 20s ein `pingInterval`-Heartbeat, sodass Verbindungen stabil offen bleiben.

---

## 6. Datenbank-Backup per Cron

Das Skript `scripts/backup-db.sh` erstellt konsistente WAL-fähige Online-Backups nach `./backups/spiel_<TIMESTAMP>.db.gz` und löscht Backups älter als 14 Tage.

```bash
chmod +x scripts/backup-db.sh
# Testlauf:
SQLITE_PATH=./data/spiel.db ./scripts/backup-db.sh
```

Cronjob täglich um 03:15 Uhr einrichten (`crontab -e`):
```cron
15 3 * * * cd /pfad/zu/globetrotter && SQLITE_PATH=./data/spiel.db BACKUP_DIR=./backups ./scripts/backup-db.sh >> /var/log/globetrotter-backup.log 2>&1
```

*(Bei `sqlite3`-CLI auf dem Host genügt das Shell-Kommando; alternativ nutzt das Skript automatisch `better-sqlite3` über Node oder `docker compose exec -T app ...`.)*

---

## 7. Rechtliches vor Go-Live

* `/impressum` und `/datenschutz` enthalten markierte `[BITTE AUSFÜLLEN]`-Platzhalter — vor Veröffentlichung mit eigenen Daten ausfüllen.
* In `index.html` werden Webfonts von Google Fonts geladen; für rein lokales Hosting ohne Drittserver-Anfragen können die Fonts lokal eingebunden werden.
