# Fnug – sådan hænger det sammen

Fnug består af **tre dele**: appen på telefonen, en lille server i Cloudflare og de tjenester, Fnug taler med.

```
 Telefon                         Cloudflare                        Eksterne tjenester
┌──────────────────────┐        ┌────────────────────────────┐     ┌──────────────────────┐
│ Android-app (APK)    │ HTTPS  │ Worker "fnug"              │     │ Gemini (AI)          │
│  └ viser index.html  │──────▶ │  worker.js   ruter + AI    │───▶ │ Gmail / Kalender     │
│ Widget (Java)        │ Bearer │  extras.mjs  husk, strøm,  │     │ Growatt-appen (bil,  │
│ Health Connect (ur)  │ app-   │              push, cron    │     │   priser, batteri)   │
│ Notifikationer       │ kode   │  core.mjs    sikkerhed,    │     │ GitHub, YouTube,     │
└──────────────────────┘        │              fejllog       │     │ Open-Meteo (vejr, tidevand)    │
         ▲                      │  KV "FNUG"   al data       │     └──────────────────────┘
         │ GitHub Pages         │  Cron hvert 5. minut       │
   kronborg1980.github.io/Fnug  └────────────────────────────┘
```

## Filerne

| Fil | Hvad den gør |
|---|---|
| `index.html` | Hele appen (I dag, Husk, Chat, Indstillinger, Systemstatus). Ét HTML-dokument. |
| `fig.js` | De animerede træningsfigurer (fra MadBasen) i Fnugs farver. |
| `sider.js` | Siderne **Huset** (lys, rutiner, varmepumpe, støvsuger, klipper, kamera, tv, strøm) og **Mere** + indstillinger i seks korte dele. Ikoner ligger i `ICO`. Bundmenuen er I dag, Husk, Fnug, Huset, Mere. Huset henter `/home` og styrer med `/home/do`. Opsætning af forbindelser er trin-guides (`GUIDES`): ét trin pr. skærm, og trinnet huskes. |
| `lys.js` + `saira.woff2` | Lys-siden: rum med skydere og træk-og-slip, faste tider på et døgn, regler man klikker sammen, og "Vi er væk" med huset. Eget interface, åbnes med `FnugLys.open("rum" / "auto" / "vaek")` eller `#lys` / `#tryg`. Skrifttypen Saira er fri (SIL OFL 1.1). |
| `sw.js` | Service worker: offline-skal, push-beskeder, henter altid nyeste HTML. |
| `worker.js` | Serveren: login (OAuth), Gmail, kalender, AI-chat med værktøjer, godkendelser. |
| `extras.mjs` | Husk-liste, elpriser, Growatt, bil, push, GitHub, sprog og alle baggrundsjob. |
| `groups.mjs` | Alle lys og stik samlet (Govee, Aqara, Tuya, eWeLink) og Lasses rum. `setMany` styrer mange på én gang. Egne navne i KV `devnames`; ens navne får et nummer. |
| `lysplan.mjs` | Lys på faste tider ("Stuen fra solnedgang til 22:30"). Kører hvert 5. minut. |
| `tryghed.mjs` | "Vi er væk": laver en ny, naturlig aften hver dag ud fra datoen. Appen viser præcis det samme som serveren gør – samme fil. |
| `sol.mjs` | Husets eget ur og sol (huset kan ligge i en anden tidszone end `TIMEZONE`). |
| `tuya.mjs` | Spectrum SMART, LDV og Nedis SmartLife gennem Smart Life/Tuya. `TUYA_ID`, `TUYA_SECRET`, evt. `TUYA_REGION` (skrives i appen). |
| `ewelink.mjs` | eWeLink/Sonoff med eWeLinks eget login. `EWELINK_ID`, `EWELINK_SECRET` (skrives i appen). |
| `wiz.mjs` | WiZ har ingen server-adgang, kun husets wi-fi. Hjemme sender appen selv (`WizLan`). Når ingen er hjemme, gør hjemme-boksen det (`HomeBox`): en gammel Android-telefon, der spørger `/wiz/box` hvert 45. sekund. Nøgle `WIZ_KEY` (skrives i appen) signerer beskeder til nyere pærer. |
| `lights.mjs` | Smart-lys via Govee: tænd, sluk, dæmp pr. rum. Kræver godkendelseskort. Secret: `GOVEE_API_KEY`. |
| `news.mjs` | Nyheder: DR + færøske (Google News) RSS, morgenoverblik og breaking (højst 2/dag). |
| `passes.mjs` | Boardingkort: Lasse gemmer et billede af QR-koden (Mere → Boardingkort), og det vises stort igen ved check-in. Krypteret. |
| `learning.mjs` | Selvlæring: 👍/👎 (👎 med kommentar → stil-regel), "kunne ikke"-log, søndagens forbedringsidéer. |
| `memory.mjs` | Fnugs hukommelse: gem/ret/glem, dubletter, følsomt-filter, kommende datoer. |
| `core.mjs` | Sikkerhed (app-kode, kryptering, brute-force-værn), fejllog, systemstatus, handlingslog. |
| `web-push.mjs`, `growatt-telemetry.mjs` | Delt kode fra Growatt-projektet. |
| `tools/render_widget_frames.py` | Tegner widgettens Fnug-billeder (stemning × tøj) ud fra figuren i `index.html`. Kør igen, hvis Fnugs udseende ændres. |
| `app/` | Android-skallen (Capacitor): widget, Health Connect, notifikationer. |
| `tests/` | Automatiske tests – kører på GitHub ved hver ændring. |

## Sådan går en chat-besked

1. Du skriver i appen → `POST /chat` med app-koden.
2. `core.mjs` tjekker koden (og blokerer IP'en efter 10 forkerte forsøg).
3. `worker.js` sender samtalen til Gemini sammen med en liste af **værktøjer** (søg mail, vis kalender, husk, strøm …).
4. Gemini vælger værktøjer → worker kører dem → svaret går tilbage til Gemini → op til 8 runder.
5. **Læse-værktøjer** kører med det samme. **Skrive-værktøjer** (send mail, kalender, bil) bliver kun til et **kort** med en begrundelse. Intet sker, før du trykker *Ja*.
6. Ved *Ja* → `POST /confirm` → handlingen køres én gang og skrives i handlingsloggen.

## Baggrundsjob (cron hvert 5. minut)

`worker.scheduled` → hjerteslag → `runCron` (husk-nag, aftaler om 10-15 min, morgenbrief, GitHub-builds, batteri/bil, dagens sætning) → `mailDigest` (hvert kvarter) → **sundhedstjek**: hvis en integration har fejlet 3 gange i træk, får du én push-besked ("🛠️ Fnug har et problem").

Alle job kører gennem `guard()`, så en fejl i ét job ikke stopper de andre og altid bliver logget.

## Data i KV

| Nøgle | Indhold |
|---|---|
| `accounts` | Liste over forbundne konti (id, mail, navn) |
| `acct:<id>` / `acct:<id>:access` | Login-tokens – **krypteret** når `TOKEN_KEY` er sat |
| `reminders` | Husk-listen |
| `passes` | Gemte boardingkort (billeder, højst 10) – krypteret |
| `learn:feedback`, `learn:misses`, `learn:ideas` | 👍/👎, ting Fnug ikke kunne, og idéer til forbedringer |
| `memory` | Det Fnug husker om dig (maks. 250 ting) – se/ret/slet under ⚙️ → 🧠 |
| `pending:<id>` | Handlinger der venter på dit *Ja* (udløber efter 24 t) |
| `push:subs`, `inbox` | Push-abonnementer og beskeder til appen |
| `health:<dato>` | Skridt/træning fra uret (40 dage) |
| `log:errors` | De seneste 60 fejl |
| `log:health` | Status pr. integration (ok / antal fejl i træk) |
| `log:audit` | De seneste 100 ting Fnug har gjort – med begrundelse |
| `log:heartbeat` | Hvornår baggrundsjobbet sidst kørte |

## Deploy

- **Worker:** push til `main` → Cloudflare bygger og deployer automatisk.
- **App (web):** push til `main` → GitHub Pages. Appen henter altid nyeste HTML.
- **APK:** kun når Android-delen ændres → workflow "Build APK" → ny release.
- **Tests:** workflow "Tests" kører ved hver push. Rødt kryds = noget er gået i stykker.

## Fnug bygger sig selv
1. Du beder om noget, Fnug ikke kan → Fnug spørger "Skal jeg få det bygget?".
2. Ja → kort med beskrivelse → dit *Ja* → Fnug opretter et issue med label `fnug-byg` (kræver `GITHUB_ISSUES_TOKEN`).
3. Workflow **"Fnug bygger"** starter Claude (`CLAUDE_CODE_OAUTH_TOKEN` eller `ANTHROPIC_API_KEY` i GitHub-secrets). Claude følger `CLAUDE.md`, bygger på en `claude/…`-gren, skriver tests og laver en pull request.
4. Testene kører automatisk på PR'en. Fnug sender en push, når forslaget er klar.
5. **Du** læser og merger PR'en på GitHub → Cloudflare deployer. Intet går live uden dit merge.
- `aqara.mjs` – Aqara Open API (sensorer, stik, scener). Secrets: `AQARA_APP_ID`, `AQARA_KEY_ID`, `AQARA_APP_KEY` (+ valgfri `AQARA_REGION`, standard `ger`). Lasses token ligger krypteret i KV `aqara:token`. Styring kræver godkendelseskort.
