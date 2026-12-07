# Fnug – når noget driller

**Første skridt altid:** Appen → ⚙️ → **🛠️ Systemstatus**. Den viser hvad der virker, de seneste fejl og hvad Fnug har gjort.

| Problem | Gør dette |
|---|---|
| "Baggrundsjob: STOPPET" | Cloudflare → Workers → fnug → *Settings → Triggers*: findes cron `*/5 * * * *`? Se *Logs* for fejl. |
| Gmail: "skal forbindes igen" | ⚙️ → 🗑️ ved kontoen → **＋ Gmail-konto**. Sker hvis du har ændret Google-kodeord eller fjernet adgang. |
| AI: HTTP 429 | Gratis kvote brugt. Vent til i morgen – eller betal for Gemini (AI Pro-kreditter). |
| Growatt fejler | Tjek at Growatt-appen virker. `GROWATT_API_TOKEN` udløbet? Læg ny ind som Secret. |
| Bil fejler | `GROWATT_APP_KEY` mangler eller `FNUG_SECRET` i Growatt-appen er skiftet → lav ny Fnug-nøgle. |
| Ingen push | ⚙️ → Push → **Test**. På Android: tjek at Fnug må vise notifikationer. |
| Appen viser gammel version | Luk Fnug helt og åbn igen (to gange). |
| Tests røde på GitHub | Åbn *Actions → Tests* → se hvilken test fejlede. Rul tilbage hvis nødvendigt: `git revert <commit>`. |

## Nøgle lækket
1. Lav en ny nøgle hos udbyderen (Google AI Studio, GitHub, Growatt …) og slet den gamle.
2. Cloudflare → Workers → fnug → *Settings → Variables and Secrets* → ret værdien (type **Secret**).
3. `APP_TOKEN` lækket → skift den, og skriv den nye ind i appen (⚙️ → Skift worker).
4. `TOKEN_KEY` lækket → skift den, og forbind Gmail-kontiene igen.

## Rul en dårlig ændring tilbage
Cloudflare → Workers → fnug → *Deployments* → vælg en tidligere version → **Rollback**. Tager 10 sekunder.

## Kør tests selv
```
npm test
```
Kræver kun Node 22 – ingen pakker.
