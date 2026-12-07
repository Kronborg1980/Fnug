# Fnug 🐹 – din personlige mail- og kalenderhjælper

Fnug er en lille AI-agent, der kan læse og opsummere dine mails, skrive svar og styre din kalender. Den virker med **Gmail, Google Kalender og Outlook**.

- `index.html` – appen (GitHub Pages, virker på mobilen)
- `worker.js` – backend (Cloudflare Worker), taler med Google, Microsoft og Gemini (gratis AI)
- `wrangler.toml` – opsætning af workeren

**Sikkerhed:** Fnug sender aldrig en mail og ændrer aldrig din kalender uden at spørge først. Den lægger et kort i chatten, og først når du trykker **"Ja, gør det"**, sker det. Kladder og "markér som læst" sker med det samme.

---

## 1. Gratis Gemini API-nøgle
1. Gå til https://aistudio.google.com/apikey og log ind med din Google-konto.
2. Tryk **Create API key**. Du skal ikke oplyse betalingskort.
3. Kopiér nøglen. Den skal bruges som `GEMINI_API_KEY`. Tag ikke skærmbillede af den.

> ℹ️ Gratisversionen har en grænse for, hvor mange beskeder du kan sende om dagen. Det er rigeligt til personlig brug.
> ⚠️ I gratisversionen må Google bruge det, du sender, til at forbedre deres produkter. Det gælder også indhold fra de mails, Fnug læser. Vil du undgå det, kan du senere skifte til betalt Gemini eller Claude.

## 2. Google (Gmail + Kalender)
1. https://console.cloud.google.com → opret projektet **Fnug**.
2. **APIs & Services → Library** → slå **Gmail API** og **Google Calendar API** til.
3. **OAuth consent screen** → *External* → app-navn "Fnug", din mail som support-mail.
   - Scopes: `gmail.modify`, `calendar.events`, `openid`, `email`.
   - Tilføj **kronborgnielsen@gmail.com** som *Test user*.
4. **Credentials → Create credentials → OAuth client ID** → *Web application*.
   - Authorized redirect URI: `https://fnug.kronborgnielsen.workers.dev/auth/google/callback`
5. Gem **Client ID** og **Client secret**.

> ⚠️ Når appen står i "Testing", udløber Googles login efter 7 dage. Tryk **Publish app** (In production), så holder login. Google viser en advarsel ("Google hasn't verified this app"), når du logger ind. Tryk *Avanceret → Fortsæt*. Det er fint til personlig brug.

## 3. Microsoft (Outlook)
1. https://portal.azure.com → **App registrations → New registration**.
   - Navn: Fnug
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**
   - Redirect URI (Web): `https://fnug.kronborgnielsen.workers.dev/auth/microsoft/callback`
2. **Certificates & secrets → New client secret**. Gem *Value* (ikke ID'et).
3. **API permissions → Add → Microsoft Graph → Delegated**:
   `Mail.ReadWrite`, `Mail.Send`, `Calendars.ReadWrite`, `User.Read`, `offline_access`.
4. Gem **Application (client) ID**.

> En arbejdskonto (fx @smyrilline.fo) kan kræve, at IT godkender appen. Personlige Outlook/Hotmail-konti virker med det samme.

## 4. Cloudflare Worker
```bash
npm i -g wrangler
wrangler login
wrangler kv namespace create FNUG      # kopier id'et ind i wrangler.toml

wrangler secret put GEMINI_API_KEY
wrangler secret put APP_TOKEN           # vælg selv en lang hemmelig kode
wrangler secret put GOOGLE_CLIENT_ID
wrangler secret put GOOGLE_CLIENT_SECRET
wrangler secret put MS_CLIENT_ID
wrangler secret put MS_CLIENT_SECRET

wrangler deploy
```
Tjek `APP_URL` og `ALLOWED_ORIGIN` i `wrangler.toml`, så de passer til din GitHub Pages-adresse.

## 5. Appen
1. Læg `index.html` i et repo, fx **Kronborg1980/fnug**, og slå GitHub Pages til.
2. Åbn `https://kronborg1980.github.io/fnug/` på mobilen.
3. Indtast worker-adressen og din `APP_TOKEN`.
4. Tryk ⚙️ → **Forbind** ved Gmail og Outlook.
5. Tip: *Del → Føj til hjemmeskærm*, så Fnug ligger som en app.

Du kan trykke **Prøv demo** for at se Fnug uden opsætning.


## Nyt: dagshjælper 🐹
- **I dag**: næste aftale med nedtælling, dagens plan, mails, strøm og husk-liste
- **Husk**: skriv eller indtal (🎙️) – Fnug forstår "i morgen kl. 10" og sender push, når det er tid. Er det ikke krydset af, spørger Fnug igen efter 2 timer (højst 3 gange)
- **Strøm**: elpris nu + billigste tid til tøjvask (2 t) og elbil (4 t) – hentet fra din Growatt-apps offentlige prisprognose
- **Solceller/batteri**: live fra Growatt (kræver secret `GROWATT_API_TOKEN` – samme token som i din Growatt-app)
- **Morgenbrief** som push kl. 07 (ændres med `MORNING_TIME`)
- **Tale**: tal til Fnug, og slå "Læs svar højt" til under ⚙️

### Installér på telefonen
- **iPhone**: åbn siden i Safari → Del → *Føj til hjemmeskærm*. Åbn Fnug fra ikonet → ⚙️ → *Push-påmindelser: Slå til*
- **Android**: åbn i Chrome → ⋮ → *Installér app* → ⚙️ → *Slå til*

> En "rigtig" hjemmeskærm-widget kræver en native app (fx Capacitor som NeuroMatrix). Web-appen giver i stedet push-beskeder og genveje (tryk længe på ikonet).

## Det kan Fnug
| Opgave | Sker |
|---|---|
| Søge, læse og opsummere mails | med det samme |
| Gemme kladde / markere som læst | med det samme |
| Sende mail | efter dit Ja |
| Oprette, flytte eller slette aftaler | efter dit Ja |

Eksempler: *"Dagens overblik"*, *"Svar Kirsten at torsdag passer"*, *"Flyt mødet i morgen til kl. 14"*, *"Har jeg fået noget fra banken i denne uge?"*

## Skift til betalt senere
Gemini med betaling: sæt betaling op i AI Studio, så er grænserne højere, og dine data bruges ikke. Koden er den samme.
Vil du tilbage til Claude, så sig til – så bytter vi AI-delen i `worker.js`.

## Idéer til næste trin
- Morgenbrief kl. 07 som push-notifikation (Cloudflare Cron)
- Stemmestyring
- Flere konti (iCloud via CalDAV)

## Dokumentation

- [Arkitektur](docs/ARKITEKTUR.md) – sådan hænger Fnug sammen
- [Sikkerhed](docs/SIKKERHED.md) – hvad er beskyttet, og hvordan
- [Runbook](docs/RUNBOOK.md) – når noget driller

Tests: `npm test` (kører også automatisk på GitHub ved hver ændring).
