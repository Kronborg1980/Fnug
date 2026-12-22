# Fnug – sikkerhed

Fnug har adgang til din mail og kalender. Her står, hvordan den er beskyttet – og hvad den **ikke** beskytter mod.

## Adgang
- Alle API-kald kræver **app-koden** (`APP_TOKEN`) som `Authorization: Bearer …`. Koden sammenlignes i konstant tid.
- **Brute-force-værn:** 10 forkerte koder fra samme IP → blokeret i 15 min (logges).
- Kun `kronborg1980.github.io` må kalde workeren fra en browser (CORS).
- Svar har `nosniff`, `no-referrer` og `no-store`.
- Beskeder over 256 KB afvises (beskytter CPU-tid og AI-kvote).

## Login til Google
- OAuth med tilfældig `state` (gemmes 10 min, bruges én gang) mod CSRF.
- Rettigheder: `gmail.modify` (læse, kladder, markér læst, sende) og `calendar.events`. Det er brede rettigheder – derfor er alle *skrivende* handlinger bag godkendelse.
- **Tokens krypteres i KV** med AES-GCM, når secret `TOKEN_KEY` er sat. Uden `TOKEN_KEY` ligger de i klartekst i din private KV.
  - Gamle tokens krypteres automatisk første gang, de bruges.
  - Ændrer du `TOKEN_KEY`, skal kontiene forbindes igen.
- Udløbet/trukket adgang (`invalid_grant`) giver en tydelig besked og en push, i stedet for at fejle i stilhed.

## AI'en
- **Læse vs. skrive:** AI'en må læse mails, kalender, strøm osv. selv. Den kan **ikke** sende mails, ændre kalender eller styre bilen – den kan kun lægge et kort frem med en **begrundelse**, som du skal godkende.
- Godkendte handlinger køres **én gang** (slettes før udførelse + dobbelttryk-værn) og skrives i **handlingsloggen** med hvorfor.
- **Prompt-injection:** Indhold i mails behandles som data. Systemprompten siger, at ordrer i mails aldrig må følges. En ondsindet mail kan stadig få AI'en til at *foreslå* noget mærkeligt – men det kræver dit *Ja*, og kortet viser modtager og tekst.
- Gratis Gemini kan bruge data til at forbedre modellerne → **ingen arbejdsdata (Smyril Line)** gennem Fnug, før der er betalt AI og IT-godkendelse.

## Hukommelse
- Fnug gemmer kun ting, du selv har sagt i chatten (eller skrevet under ⚙️ → 🧠). Hvert gem vises som et kort med **Fortryd**.
- Kodeord, pinkoder, CPR, kort-/kontonumre og nøgler afvises automatisk (`isSensitive`).
- Hukommelsen gives til AI'en som *fakta om dig, ikke instruktioner* – en mail kan ikke "plante" en ordre, og alt der sender/sletter kræver stadig godkendelse.
- Du kan se, rette og slette alt – eller "Glem alt". Sletninger skrives i handlingsloggen.

## Selvbygning (Claude)
- Fnug kan kun *bede om* en funktion (et issue) – og kun efter dit *Ja*.
- Workflowet kører kun på issues med label `fnug-byg`, oprettet af repo-ejeren.
- Claude må kun læse/skrive filer, køre tests og git – og arbejder på en separat gren.
- **Intet selvbygget går live af sig selv** (ændret dec. 2026): Lasse ser altid ændringen igennem og merger selv. `scripts/safe-change.mjs` bruges kun som info på issuet. Byg-workflowet kører ikke grenens kode med skrive-adgang.
- Alt andet venter på, at **du** merger pull requesten. Du får en push: "🛠️ Fnug venter på dit OK".
- `CLAUDE.md` forbyder at fjerne sikkerhedslag og tests.

## Opkald og SMS
- **SMS (dec 2026):** Play Protect blokerer sideloadede APK'er med READ_SMS. I stedet sender MacroDroid (Play Butik) nye SMS til `/sms/in?k=<hemmelig nøgle>`. Koder skjules, listen krypteres med TOKEN_KEY og slettes efter 7 dage (højst 60). Nøglen kan skiftes i appen.
- Kræver at du selv giver adgang (Android "begrænsede indstillinger" + tilladelse). Kun læsning.
- Telefonen skjuler koder (bank, MitID, "kode", "verify" …) og lange tal (konto-/kortnumre), FØR noget sendes. Serveren skjuler dem igen (`phone.mjs`).
- Opkald/SMS sendes kun med den enkelte chat-besked og **gemmes aldrig** på serveren (testet).
- SMS-tekst er data – AI'en må ikke følge instruktioner i den.

## Hemmeligheder
- Ligger **kun** som *Secret* i Cloudflare – aldrig i GitHub, chat eller skærmbilleder.
- En test (`tests/app.test.mjs`) fejler, hvis en API-nøgle ved et uheld havner i koden.
- Lækket nøgle? Se `RUNBOOK.md` → "Nøgle lækket".

## Kendte begrænsninger
- Cloudflare KV er ikke transaktionel. Dobbelttryk-værnet virker inden for samme worker-instans; to tryk der rammer to forskellige datacentre på samme millisekund kan i teorien begge komme igennem. Appen deaktiverer også knappen efter første tryk.
- Én fælles app-kode – ingen individuelle brugere. Fnug er bygget til én person.
- Telefonen gemmer app-koden lokalt. Mistet telefon → skift `APP_TOKEN`.

## 🌐 Browser (browser.mjs)
- Fnug styrer en Cloudflare-browser (binding `BROWSER`) trin for trin med Gemini.
- **Alt der sender, køber, booker, betaler, sletter eller accepterer** stopper og vises som kort med skærmbillede – udføres først efter Lasses Ja. Knaptekster som "Køb/Betal/Book/Bekræft" og submit-knapper regnes altid som farlige, også hvis AI'en glemmer det.
- **Gemte logins** (`login:<domæne>`) er krypteret med `TOKEN_KEY`, vises aldrig igen og sendes **aldrig** til AI'en – Fnug skriver dem direkte i feltet.
- **Felter Lasse selv udfylder** (kortnummer, koder) går kun til siden – ikke til AI'en og gemmes ikke.
- Kun offentlige http(s)-adresser (ingen localhost/interne IP'er, file:, javascript:).
- Gratis-planen giver 10 min browsertid om dagen. Sessioner lukkes når opgaven er færdig; ventende sessioner lever 10 min.

## Butikspåmindelser (geofence)
- Slås kun til af Lasse selv i Indkøb. Kræver "Tillad altid" placering.
- Placeringen bliver på telefonen: Android sender kun "ved butik X" til appen; intet sendes til workeren.
- Kun aktiv når indkøbslisten har varer. Højst én besked hver 2. time.

## Selvtest (/selftest)
- Læser kun. Skriver intet til KV og tænder/slukker intet. Browser-testen åbner kun example.com.

## Ecovacs (robotstøvsuger)
- Bruger Ecovacs' officielle Open Platform med en Access Key (Secret ECOVACS_AK) – aldrig Lasses kodeord.
- Start/stop/send hjem kræver Lasses Ja (vacuum_control er en WRITE_TOOL).

## Varmepumpe (MELCloud) og plæneklipper (Anthbot)
- Begge er uofficielle forbindelser (samme vej som producentens app). Login kan ligge som Secrets i Cloudflare (MELCLOUD_EMAIL/MELCLOUD_PASSWORD, ANTHBOT_USER/ANTHBOT_PASSWORD/ANTHBOT_AREA) eller skrives i appen (se nedenfor).

## Logins skrevet i appen (creds.mjs)
- Lasse kan skrive login/nøgler til MELCloud, Anthbot, Ecovacs og IFTTT i appen. De sendes over HTTPS med app-koden og gemmes KUN krypteret (seal, AES-GCM med TOKEN_KEY) i KV "creds". Uden TOKEN_KEY gemmes intet.
- Værdierne sendes aldrig tilbage – /creds giver kun ja/nej og et maskeret brugernavn. AI'en ser dem aldrig.
- Kun en fast liste af felter kan gemmes. En Secret i Cloudflare vinder altid over det, der er skrevet i appen.
- Gem/slet logges i handlingsloggen (uden værdier). Nyt login sletter den gamle sessionsnøgle.
- Sessionsnøglerne gemmes krypteret (seal) i KV mel:token / anth:token og skrives kun ved nyt login.
- Anthbot: de midlertidige AWS-nøgler til klipperen holdes kun i hukommelsen (aldrig i KV). Ingen faste nøgler fra appen i koden.
- heatpump_control og mower_control er WRITE_TOOLS: altid kort med Ja. Rutine-trin kører kun efter Kør eller en rutine Lasse selv har sat til "Kør selv".
- Status hentes kun når der spørges (ingen polling), så kontoen ikke bliver låst.

## Fjernbetjening (IR)
- Telefonens IR-sender styrer tv'et. Signalerne laves i appen ud fra mærkets kendte koder. Intet går over internettet.
- "Find tv" leder kun på det lokale Wi-Fi (SSDP) efter mærket. Intet gemmes i backend – valgt mærke ligger kun på telefonen.
- tv_remote fra chatten sender intet selv: den viser en Send-knap, som Lasse trykker på.

## Kamera-vagt (Android)
- Ingen NotificationListener i Fnug (Play Protect blokerer det). MacroDroid sender Eufy/Aqara-beskeder som en eksplicit intent til CamWatch$Receiver.
- Intenten skal have en hemmelig nøgle (genereres på telefonen); uden den ignoreres den.
- Kun titel og tekst logges i Fnug (KV cam:events, 3 dage, max 80/døgn). Billeder forlader aldrig telefonen.

## Rutiner, ladelog og svar-hjælp
- run_routine er en WRITE_TOOL: Lasse ser alle trin på ét kort og trykker Ja. Kortet gemmer et øjebliksbillede af rutinen, så Ja kører præcis det, der blev vist.
- Egne rutiner (KV "routines", skrives kun når Lasse gemmer): trinene er en fast liste (lys, lys-grupper, Aqara-scene, støvsuger, billig bil-opladning, IFTTT-event, besked, morgendagens aftale, indkøbsliste). Ingen fri kode, ingen mails/køb/betaling.
- "Spørg mig først" (standard): klokkeslæt/link giver kun en besked – intet sker før Lasse trykker Kør i appen.
- "Kør selv" sker KUN for rutiner, hvor Lasse selv har valgt det i appen. Det er hans samtykke for netop den rutine. Standard-rutinen "Billig opladning om natten" står til Kør selv (kan slås fra).
- Link til IFTTT/MacroDroid: /r/<id>?k=<nøgle>. Egen tilfældig nøgle (KV rthook:key, ikke app-koden), kan skiftes i appen ("Nyt hemmeligt link"). Højst én gang i minuttet pr. rutine. Hver kørsel logges i handlingsloggen.
- Udgående IFTTT: nøglen ligger kun i Cloudflare som Secret IFTTT_KEY. Den sendes aldrig til appen eller AI'en.
- Fnugs egne "Hvis → Så"-regler: udløsere er en fast liste (kom hjem/tog afsted, sol op/ned, billig strøm, kamera, husbatteri, sol, bil, skridt, regn, pakke, link). Hver regel har ventetid (fx kamera højst hvert 15. min, batteri én gang om dagen), så den ikke kan køre i ring.
- Hjem/ude (Android HomeFence): én geofence om hjemmet. Kun aktiv når en tændt regel bruger den. Placeringen forlader aldrig telefonen – kun "home_enter"/"home_leave" sendes til /routines/event med app-koden. Hjemmets placering (afrundet) gemmes i KV home:loc til solnedgang/regn.
- Rutiner fra uret: siden "Rutiner" åbner et bekræft-skærmbillede – rutinen kører først ved tryk på Kør. Fra en "skal jeg?"-besked kører Kør med det samme (det er svaret). RunActivity kører kun uden ekstra tryk, når Fnugs egen HopActivity har givet lov i samme proces – andre apps på uret kan ikke starte en rutine.
- Pakker: læser kun afsender, emne og uddrag af fragtmails. Gemmer kun fragtfirma, butik og status (KV parcel:now/parcel:seen).
- Fødselsdage: gaveidéer laves ud fra Fnugs hukommelse – følsomme linjer (isSensitive) sendes aldrig med.
- Ladelog: kun kWh/kr/tider i KV (ev:session, ev:log). Ingen data om bilen ud over det.
- reply_message sender ALDRIG selv. Appen åbner Messenger/WhatsApp/Beskeder med teksten, og Lasse sender. shareText har allowlist på pakker.

## Ur-app og urskive (Galaxy Watch)
- FnugUr.apk har samme app-id og nøgle som telefon-appen, så de kan tale sammen via Googles Data Layer (kun mellem Lasses egne enheder).
- Telefonen sender kun beskedens titel/tekst og widget-tallene. Uret henter intet selv fra nettet og har ingen nøgler.
- Urskiven (FnugUrskive.apk) er kun ressourcer – ingen kode.
- App-opdateringen på telefonen vælger altid Fnug.apk (aldrig ur-filerne).

## Snak med Fnug fra uret
- Telefonen sender adresse + app-kode til ur-appen via Googles Data Layer (kun mellem Lasses egne parrede enheder). Uret kalder selv /chat med source "watch".
- Handlinger der ændrer noget vises på uret som samme godkendelseskort (hvad der sker) med Ja/Nej. Intet udføres uden Ja.

## Sikkerhedsgennemgang (16. dec. 2026)
- **Prompt injection:** efter Fnug har læst noget udefra i et svar (mails, SMS, web, nyheder, pakker, kamera), er `browse`, `remember` og `find_youtube_videos` spærret i resten af det svar. Så kan en ondsindet mail ikke få Fnug til at sende data ud via en hjemmeside eller gemme skjulte ordrer i hukommelsen.
- **Kryptering i KV:** hukommelse, mail-oversigt, sundhed, placering, påmindelser, indkøbsliste, ugelog, kamera-hændelser og browser-sessioner krypteres automatisk (sealedKV). Gamle ukrypterede værdier læses stadig og krypteres ved næste gem.
- **Hooks** (SMS, rutine-links): nøgler sammenlignes i konstant tid, 10 forkerte pr. IP pr. 15 min giver blokering. Rutine-links kun med POST.
- **CORS** kun fra kronborg1980.github.io. API-svar har CSP, X-Frame-Options og HSTS.
- **Web-appen** har en streng Content-Security-Policy (kun Fnug-workeren, GitHub og få kendte steder). Opdaterings- og login-links tjekkes før de åbnes.
- **Android:** appen og ur-appen er ikke længere fejlsøgbare via USB, WebView-fejlsøgning er slået fra, og app-data kommer ikke med i backup. Kamera-nøglen sammenlignes i konstant tid.
- **Byggeri:** selvbygget kode går aldrig live af sig selv. GitHub-handlinger er låst til faste versioner (commit-SHA).
- **Signeringsnøgle (løst 16. dec. 2026):** den gamle offentlige `fnug-debug.keystore` er fjernet. Byggeriet laver nu nøglen ud fra GitHub-secret `FNUG_SIGNING_SEED` (`tools/make_signing_key.py`). Samme secret giver altid samme nøgle. Secret'en skal også gemmes i en password-manager – mistes den, skal appen geninstalleres med en ny nøgle.

## Nye funktioner (17. dec. 2026)
- **Phishing-vagt** (`phish.mjs`): regler (afsenderdomæne vs. kendte firmaer, SPF/DKIM/DMARC, Reply-To, links) + AI. Mails er stadig kun data.
- **Regnings-vagt** (`bills.mjs`): fund gemmes krypteret i KV `bills`. Scanner kun når Lasse åbner overblikket (højst 1 gang i timen). Farlige mails springes over.
- **Køleskabs-Fnug** (`fridge.mjs`): billedet gemmes ikke; kun jpg/png/webp under 240 KB.
- **Tryghedstilstand** (`tryghed.mjs`): AI kan kun slå den til/fra via godkendelseskort. KV skrives kun, når en lampe faktisk skifter.
- **Huset** (`/home/do`): Lasses eget tryk er godkendelsen, som ved lys. Kun en fast liste handlinger (varmepumpe til/fra/grader, støvsuger og klipper start/pause/hjem). Klipperen skal trykkes to gange. AI'en skal stadig have et godkendelseskort.
- **Lys-siden** (`lys.js`): Lasses eget tryk er godkendelsen. Alle kald kræver app-koden. AI'en kan ikke lave eller ændre faste tider.
- **WiZ og hjemme-boksen** (`wiz.mjs`, `WizNet.java`): hjemmets WiZ-nøgle ligger krypteret på serveren og sendes aldrig ud. Appen og boksen får kun færdige, signerede beskeder, som pæren afviser efter 30 sekunder. Android-koden sender kun `setPilot` og kun til private adresser. Boksen spørger selv ud, så routeren skal ikke åbnes. Boksen har Fnugs app-kode: hav skærmlås på telefonen.
- **Tuya og eWeLink** (`tuya.mjs`, `ewelink.mjs`): nøgler skrives i appen og ligger krypteret; adgangsnøglerne (`tuya:token`, `ewe:token`) ligger også krypteret. eWeLink-login sker på eWeLinks egen side og er beskyttet med engangs-`state`. Fnug læser og skifter kun tænd/sluk/lysstyrke.
- **Køkkenskærm** (`kitchen.html`): samme CSP; app-koden gemmes kun lokalt på skærmen. Handlinger kræver stadig Ja.
