# WOrLdBEReiser Ausgaben

Geteiltes Reise-Haushaltsbuch als **Offline-PWA** (Android & iPhone) unter **https://ausgaben.worldbereiser.de** – gehostet im kostenlosen **Firebase Spark Free Tier** (Firebase Auth, Cloud Firestore & Firebase Hosting).

## Features
- **Gemeinsame Reisen in Echtzeit:** Login per **Google** oder E-Mail/Passwort. Reisen werden über **Einladungscode oder Link** geteilt (`?join=CODE`). Jede Reise ist durch Firestore Security Rules ausschließlich für eingeladene Mitglieder sichtbar.
- **Offline-First & Sync-Button:** Vollständig offline nutzbar (Firestore Offline-Cache + App-Shell Service Worker). Der Sync-Button in der Kopfzeile zeigt jederzeit Online/Offline-Status und die Uhrzeit der letzten Synchronisierung.
- **Multi-Währung & eingefrorene Kurse:** 100+ Währungen mit automatischer Umrechnung in **EUR**. Wechselkurse werden vom Buchungstag gespeichert (optional manuell überschreibbar).
- **Standort-Erkennung:** Automatische Länder- & Währungsvorauswahl über Browser-Geolocation mit Fallback auf die zuletzt genutzte Währung.
- **Pre-Trip / Forecast & Mehrtags-Verteilung:** Vorab gebuchte Flüge/Unterkünfte getrennt vom laufenden Tagesbudget ausweisen (aber im Gesamtbudget einrechnen). Ausgaben lassen sich optional über mehrere Tage verteilen.
- **Wiederkehrende Ausgaben:** Z. B. jeden 1. im Monat für 6× automatisch als Buchung/Forecast anlegen.
- **Intelligente Autovervollständigung:** Bereits eingetragene Titel (z. B. *„Zwei Bubble Teas bei Mixue“*) werden beim Tippen vorgeschlagen und übernehmen gezielt Titel & Kategorie.
- **Anpassbare Kategorien & Zahlungsmittel:** 15 vordefinierte Kategorien mit System-Emojis – frei umbenennbar, Icons änderbar und eigene Kategorien anlegbar.
- **Interaktive Statistiken & Export:** Donut-Diagramm, Tagesverlauf, Länder-Ranking, Zahlungsmittel, Highlights, **Infografik-PDF (One-Pager)** und **Gemini-kompatibler CSV-Export & Backup-Import**.

## Architektur
- **Frontend:** Reines HTML, CSS und ES-Module (`public/`), Dark Mode, mobile-first PWA
- **Auth:** Firebase Authentication (Google Sign-In & E-Mail/Passwort)
- **Datenbank:** Cloud Firestore (`europe-west3`) mit `firestore.rules`
- **Hosting & DNS:** Firebase Hosting (`ausgaben-worldbereiser`) + Cloudflare DNS (`ausgaben.worldbereiser.de`)

## Deployment

```bash
npx -y firebase-tools@latest deploy --only auth,firestore,hosting --project ausgaben-worldbereiser --non-interactive
```
