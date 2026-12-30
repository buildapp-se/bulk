# Backlog

## P1
- Priser, nästa steg: ICA:s vanliga priser om det finns en öppen väg utan bot-spärr. Jordnötspulver saknar pris (finns inte hos Willys eller Coop, kanske hälsokost eller nätbutik). Lidl-varor med styckpris räknas om med styckvikten `Ingr.st` sedan 2026-11-24 (gurka 280 g, aubergine 300 g); en vara utan styckvikt räknas fortfarande inte.
- Testa på riktig telefon (iPhone + Android): installera som PWA, aviseringar, larmljud och vibration när en timer är klar (även med skärmen låst), haptik (iOS switch-tricket), Wake Lock. Sedan 2026-12-03 också: "Lägg i kalendern" på ett långt steg (öppnas `.ics`-filen i kalendern, även från installerad PWA, och ringer påminnelsen vid start och slut med låst skärm?) och Skriv ut från telefonen.

## P2
- Firebase Auth + synk av plan mellan enheter (familjehubbens mönster).
- [x] (2026-10-06) Stekpanna som tillagningsmetod (kyckling, nöt-, bland-, fläsk- och sojafärs).
- Fler sous vide-proteiner (fläskfilé, kalkon). Behöver Patrik: temperatur och tid (som laxens 52 °C) och vilka kit de ska höra till.
- [x] (2026-10-06) Fler `src: 'est'`: 15 av 19 uppskattningar ersatta med LV eller etikett via willys.se:s produkt-API (`/axfood/rest/p/<kod>`, `nutrientHeaders`).
- Fyra `src: 'est'` kvar, behöver Patrik: **Vitkålssallad** i BBQ-kitet (uppskattad 90 kcal, köps som coleslaw enligt `BUY`, men butikens coleslaw har 300–340 kcal och 30 g fett; LV 2075 hemlagad coleslaw 88 kcal: vilken är det?), **Lättkesella** (Willys säljer bara Kesella 7 %, 118 kcal; LV 75 kvarg 1 % har 75 kcal: byt produkt eller behåll?), **Frank's RedHot** och **jordnötspulver** (finns inte hos Willys, etikett från annan butik).
- Riktiga förpackningsstorlekar från ICA/Willys i stället för handskriven tabell.
- Engelska (`en.ts` + next-intl). Matnamnen i data.ts behöver också översättas.
- [x] (2026-10-06) Lådans ark på 390 px: kitbilden i hörnet sticker ut, sidan kan skrollas 32 px i sidled medan arket är öppet (finns även live före 2026-09-29; `BatchPanel.tsx:190`, `-right-2.5`). Valda Pill-knappar saknar `aria-pressed` (`ui.tsx:27`), valet syns bara i färg.


## P3
- Kalla lådor (yoghurtbaserade pastasallader ur FIH-boken) som eget spår.
- Airfryer som metod.
- Erbjudanden för fler städer än Umeå och storstadsregionerna (de finns sedan 2026-10-03), bara om någon hör av sig via "Säg till" (Patrik 2026-10-03: inga resurser innan dess). En ny region = en butik per kedja i prices.ts plus en rad i `REGIONS`. Mätt 2026-10-03: en stad med 16 butiker = 16 anrop, ca 11 MB, 3,9 s i följd eller cirka 1 s parallellt, 31 ms CPU för tolkningen. Två vägar: (a) fasta städer i `prices.yml`, +16 anrop och +11 MB per stad och körning, en fil per stad så att besökaren inte laddar alla; (b) sök på egen stad via Cloudflare Worker som hämtar och cachar till nästa körning, ca 2–5 s, men gratisnivåns 10 ms CPU kräver ett anrop per butik, och kvoten delas med Sipdeck. Overifierat: kedjornas butiks-API:er per ort, och om kedjorna blockerar Cloudflares IP-adresser. GitHub-jobb startat från sidan tar 1–2 min och kräver ändå en mellanhand för nyckeln.
- Rapportera Next 16-buggen upstream: `export/index.js` byter bara `/` mot `.` i segmentfilnamn, så på Windows hamnar prefetch-filerna i undermapp och ger 404 lokalt.
- Majoruppdatering (Uppdateringsrunda 2026-11-17): @types/node 24 till 26, först när Node och CI går på 26.

## Granskning 2026-10-06

Fynd från den automatiska sviten (aifabriken `tools/audit-suite.ts`: headers, npm audit, secrets, Actions, markup, axe). Mätvärdena står som `(automated)`-rader under `## Audits` i CONTEXT.md.

- [x] (2026-10-06) `[P2]` npm audit: 2 high i produktionsberoenden (sharp <0.35.5, source-map-js). `npm audit fix` löser båda.
- [x] (2026-10-06) `[P2]` Actions: `.github/workflows/prices.yml:22` checkar ut utan `persist-credentials: false` (zizmor artipacked, medium). Pushen går nu via `gh auth setup-git`; mergat till `main` 2026-10-07, pushen overifierad tills `prices.yml` körts på GitHub nästa gång (schemalagt, eller kör workflow_dispatch en gång).
- [x] (2026-10-06) `[P2]` WCAG: kontrast 4,35:1 (#6f6a62 på #ebe7e0) på 10 element: navlänkarna Ingredienser och Tillagning samt radiogruppen. Kravet är 4,5:1. Dessutom `nested-interactive`: ett `[role=checkbox]`-kort har fokuserbara barn.
- [x] (2026-10-06) `[P3]` Markup: `<div>` inuti `<button>` på 6 ställen (html-validate `element-permitted-content`). Byt inre `div` mot `span`.
- [x] (2026-10-06) `[P2]` WCAG, Tillagning (hittat 2026-10-06 med axe 4.13 lokalt på 390 px, sviten mätte bara startsidan): kontrast 3,48:1 på 26 element (`text-muted` med `opacity-80` i stegens listor, `Cook.tsx` `Lines`) och `nested-interactive` på 5 rader i live-läget (rad med ▶-knapp inuti). Välj, Ingredienser och Prepp har 0 fel. Dessutom spårbrickorna (vit text på spårfärgen, 2,71–3,53:1), som axe först såg när de andra felen var borta.

## Förbättringsrunda 2026-11-04

PR #1 (`claude/forbattringar-2026-11-04`), väntar på Patriks genomklickning.

- [x] (2026-11-04) `[P2]` WCAG: Prepps två `aside` utan namn (`landmark-unique` på 1280 px), klockans `aria-label` på `span`.
- [x] (2026-11-04) `[P2]` UX: små länkar och textknappar under 44 px fick osynlig träffyta (`.hit`).
- [x] (2026-11-04) `[P2]` WCAG: pausade timersiffror 2,42:1 (opacity-40), nu `text-muted`.
- [x] (2026-11-04) `[P3]` 404-sidan var Nexts engelska standard, nu svensk.
- `[P3]` Tryckytor kvar under 44 px (klarar 24 px): segmentväljarna (Börja nu/Klart kl 27 px, målväljaren 36 px, metodväljaren 27 px), live-radernas titlar och ▶ (24 px), Tillagnings stegrubriker (38 px) och delrader (30 px), proteinkort och dropdowns i Din batch (42 px), Ingrediensers rader (43 px). Kräver att layouten ändras (raderna står tätt, en osynlig yta skulle täcka grannen), därför inte gjort. Kopiera lista, Rensa allt, Utforska preppträdet och målreglagen fick 44 px 2026-11-24 (`6f14601`, `f2845f6`).
- `[P3]` CSP via `<meta http-equiv>`: inte infört, Nexts export har inline-skript (kräver `unsafe-inline` eller hashar per bygge).

## Buggjakt 2026-11-24

- [x] (2026-11-24) `[P2]` Tangentbord: lådrutorna gick inte att öppna, arket tog inte fokus, proteinkorten hade dubbla tabbstopp (`6a8b229`, Playwright 390 och 1440 px).
- [x] (2026-11-24) `[P2]` Tillagning med tom plan visade ett schema för ingenting; ofullständiga lådor syntes inte där. Plural för 1 låda, smak och plåt (`c9f7e2a`, check + Playwright).
- [x] (2026-11-24) `[P2]` Offline: bara besökta sidor öppnades, djuplänk och appens länkar till Tillagning visade Välj (`d8dbd11`, Playwright offline lokalt).
- [x] (2026-11-24) `[P3]` Planen synkades inte mellan två flikar (eller PWA och flik): den flik som skrev sist skrev över den andras ändringar. `store.ts` lyssnar nu på `storage`-händelsen (`3f9342b`, check + Playwright två flikar).

## Fart, tillgänglighet och metadata 2026-11-25

Mätt live i headless Chromium, 390 px med 4x CPU och Slow 4G samt 1440 px, före och efter deploy. axe 4.14.0: 0 fel på alla fyra sidor i båda bredderna, före och efter.

- [x] (2026-11-25) `[P2]` Kitbilderna var 640 px (ca 140 KB) överallt men visas mest i 34–72 px. 256 px-varianter i `public/kits/256/` via `srcset` (`3e59a1e`): överfört Välj 1 760 -> 574 KB på mobil, 4 024 -> 982 KB på dator; Prepp 2 844 -> 757 och 3 457 -> 895 KB.
- [x] (2026-11-25) `[P2]` Layoutskifte i Tillagning: klockpanelen monterades efter hydreringen och flyttade sidan 121 px (`9f461a9`): CLS 0,055 -> 0,0006 på 390 px, 0,025 -> 0,0001 på 1440 px.
- [x] (2026-11-25) `[P3]` Metadata: alla sidor delade beskrivning och og:url, ingen hade canonical (`ab7133e`): nu egna per sida, kontrollerat live.
- `[P3]` Hashade filer (`_next/static`) får `max-age=14400` från GitHub Pages och Cloudflare, inte `immutable`. Kräver en cacheregel i Cloudflare-zonen (inställningsändring, Patriks beslut). Återbesök går ändå via service workerns cache.

## Buggjakt 2, 2026-11-24

- [x] (2026-11-24) `[P1]` En sparad plan som nämner ett kit, protein, metod, kolhydrat, grönsak eller region som en senare deploy tagit bort kraschade alla fyra sidor tills webbplatsdata rensades (återskapat live med sju seedade planer). `migratePlan` rensar okända id, en borttagen metod blir standardmetoden (`3f9342b`, check fäller den gamla koden).
- [x] (2026-11-24) `[P2]` Tillagning gav React-fel #418 (hydrering) vid varje besök en annan dag än bygget: etiketternas datum räknades vid exporten (`0314a26`, Playwright i Stockholms och New Yorks tidszon).

## Scenariojakt 2026-11-25

Flerstegsscenarier i Playwright mot lokalt bygge (skript utanför repot, `aifabriken-lanes/scen-bulk/`): vecka hopträngd, två flikar, 40 lådor med alla 32 kit, gårdagens bygge och service worker till dagens, bredd 320 till 1920 px mitt i flödet, flik öppen över natten. Varje fix fälls av sitt skript på det gamla bygget.

- [x] (2026-11-25) `[P2]` En timer som ringt ut och aldrig kvitterats ringde i dockan på alla sidor i all evighet (även en vecka senare). Dockan släpper klockor som ringt ut för mer än 12 h sedan, samma gräns som "Förra tillagningen", även i en flik som står öppen (`6ab61d3`).
- [x] (2026-11-25) `[P2]` Inköpslistans rader var vanliga knappar: avbockat syntes bara visuellt, inte för skärmläsare. Nu `role=checkbox` med `aria-checked` (`2f1e1d3`).
- [x] (2026-11-25) `[P2]` På 320 px gick sidan att skrolla 8 px i sidled på alla sidor: stegflikarna var för breda (`039c89c`).
- [x] (2026-11-25) `[P2]` Avbockade inköpsrader (`opacity-40`) föll på kontrast, axe 3 noder så fort en rad bockats (tidigare axe-körningar bockade aldrig någon). Nu `text-muted`, axe 0 på alla fyra sidor i 320, 390 och 1440 px, ljust och mörkt (`f3154f5`).
- [x] (2026-11-25) `[P1]` Tillagning gav React-fel #418 (hydrering) vid varje besök live sedan `9f461a9` (fartpasset samma natt): den dolda klockpanelen formaterade now = 0 i byggarens tidszon (UTC på Actions) och i webbläsarens vid hydreringen. Lokala byggen i svensk tid visade det inte. Platshållartider tills klockan är känd (`05e9f20`); återskapat med `TZ=UTC`-bygge, efter: inget fel i Stockholm, New York och Tokyo, CLS 0,0008 / 0,0006 / 0,0001 på 320 / 390 / 1440 px.
- [x] (2026-11-25) `[P3]` Service workerns cache (`bulk-v1`) rensades aldrig: gamla hashade filer låg kvar efter varje deploy (49 -> 52 poster över en deploy i scenariot). Nu en cache per deploy (`bulk-<tid>`), den gamla raderas (`1289aa4`). Playwright mot lokala byggen, gammalt bygge -> A -> B -> A: en cache, 0 skript från andra byggen, alla fyra sidor och länken till Tillagning offline efteråt, planen kvar; samma byggen med gamla sw.js: 4 skript från andra byggen.
- Inga fynd: två flikar (ändring, timer, kvittering och Rensa allt följer med), 40 lådor och 32 kit (Välj laddar på 0,7 s med 0,6 s långa uppgifter på 390 px utan CPU-strypning, 139 inköpsrader bockade och kvar efter omladdning), uppgradering med gammal service worker (plan och timer kvar, nya skript, alla fyra sidor offline efteråt). Typsnitten är redan självhostade (`next/font/google` lägger dem i `_next/static/media`), så batch 8:s förslag om Google Fonts gäller inte Bulk.

## Webbläsarpass 2026-11-25

WebKit (Playwright 1.64.1, webkit-2370, iPhone 13-profil: 390 px, touch, mobil UA), Firefox 1440 px (firefox-1555) och Chromium på samma flöden. Skript utanför repot (`aifabriken-lanes/xb-bulk/`). Inte en riktig iPhone.

- [x] (2026-11-25) `[P1]` Ett tryck på en lådruta med finger öppnade arket och stängde det direkt: arket öppnades på `pointerup`, och tryckets `click` kom efteråt och landade på bakgrunden. Återskapat live i WebKit och Chromium med iPhone 13-profil; mus och tangentbord påverkades inte. Dessutom gick det inte att byta lådor med långtryck och drag med finger: sidan skrollade i stället (`pointercancel`, `touch-action` byttes för sent). Arket öppnas nu på `click`, och ett lyft drag avbryter `touchmove` (`b1ce4c0`). Drag med finger är provat i Chromium (CDP-touch); Playwright WebKit kan inte dra med finger.
- Inga skillnader: Intl (`sv-SE`-tal, tider, datum, veckodag lika i alla tre), CSS (`dvh`, `:has`, `backdrop-filter` stöds, sticky header på plats efter skroll), sidledsscroll 0 på alla fyra sidor, inga sidfel eller hydreringsfel, plan och tillagning i localStorage överlever omladdning, Kopiera lista ger "Kopierad", timer och dockan efter omladdning, regionval, service worker och tre sidor offline. Appen har inga textfält för tal (bara reglage), inga `new Date(sträng)`, ingen lookbehind och ingen `structuredClone`. `input type=time` blir textfält i Playwrights WebKit på Windows (den porten saknar tidsväljare), värdet sparas ändå; på riktig iOS är det overifierat.

## Preferens- och språkpass 2026-11-25

Headless Chromium (playwright-core) mot lokalt bygge, skript i `aifabriken-lanes/prefs-bulk/`. Sidorna Välj, Ingredienser, Tillagning (en gående och en ringande timer) och Prepp.

- [x] (2026-11-25) Svensk text: "macros" blev "makros" (hero, metabeskrivning, og-bildens alt), kitnamnen "Filips Kebabgryta" och "Filips Cheeseburger" fick gemen efter genitiv som de andra Filips-kiten, "Pickles, hackad" blev "hackade", lådrutans tomma protein visar "Saknas" i stället för ett tankstreck. Tal går genom `sv-SE` (decimalkomma, mellanslag som tusentalsavgränsare), inga tankstreck i UI-text.
- [x] (2026-11-25) Mörkt läge: före CSS var duken vit (`canvas.mjs` mot buildapp.se/bulk: rgb(255, 255, 255)). Nu `<meta name="color-scheme" content="light dark">` via `viewport.colorScheme`: rgb(18, 18, 18). axe color-contrast 0 fel i mörkt läge; ljusa ytor i mörkt läge är bara de avsiktligt inverterade `bg-ink`-knapparna.
- [x] (2026-11-25) Reducerad rörelse: Motion följde inte systeminställningen (standard "never"). `MotionConfig reducedMotion="user"` i `Providers.tsx`, CSS-animationer och övergångar till 0,01 ms, hopp i tidslinjen utan mjuk skroll, blinkande "Klar" och de rullande siffrorna stilla (MotionConfig ensam lämnade sex opacitetsanimationer på siffrorna, nu 0 löpande animationer). Kvar efter klick: lägen som hoppar direkt, tidslinjens klocka som följer tiden och en opacitetstoning när en rad fälls ihop.
- [x] (2026-11-25) 200 % text: fynden från 155 till 101. Rubrikraden i Veckans priser, stegnavigeringen, segmentknapparna och receptraderna i Tillagning radbryts i stället för att krocka, `overflow-wrap: break-word` på body. Kvar är avsiktlig trunkering med ellips, de rullande siffrornas klippta ruta och tidslinjens etiketter på 390 px. Ingen sidledsscroll på någon sida. Stegnavigeringen fick 2 px mindre sidmarginal under 360 px: med radbrytning tillåten hamnade den annars på två rader vid 320 px och 100 % text (0,47 px för bred). "Sous vide" bryts på två rader vid 320 px, före sprack texten 11 px utanför knappen (56 px text i 45 px).
- [x] (2026-11-25) Forced colors: vald knapp (`aria-checked`, `aria-pressed`, `aria-current`) och fokusring försvann (bakgrund och box-shadow tas bort). Nu kontur i `Highlight`; målknapparna och antal lådor fick `aria-pressed`. 0 fynd i ljust och mörkt. Kvittera- och Starta-knappen fick mörkare bakgrund (`--p` blandat med 20 % svart) för vit text.

## Funktionspass 2026-12-02

Inga förslag med `ja` och ingen öppen post som går att bygga utan Patrik, så ingen produktkod ändrad.

- [x] (2026-12-02) `[P1]` Sajten uppdaterades inte: ingen deploy gick igenom efter 2026-11-25, så live visade priserna från 24 nov i en vecka och saknade preferenspassets fixar (mörk duk, reducerad rörelse, 200 % text). `deploy-pages` frågade efter artefakten 0,3 s efter uppladdningen i samma jobb och fick noll. `deploy.yml` har nu ett byggjobb och ett deployjobb (`15003e4`); körning 46846848619 grön på första försöket, live "Hämtat 30 nov." och mörk duk rgb(18, 18, 18).

## Godkända förslag 2026-12-03

Förslagen Patrik sa ja till 2026-12-02. Kontroll i check för logiken, Playwright live mot buildapp.se/bulk efter deploy (körning 47084832488), skript i `aifabriken-lanes/ja-bulk/`.

- [x] (2026-12-03) `75704e9ff81d9d9a` Kyl eller frys: steget Märk och kyl räknar fördelningen ("6 lådor i kylen och 14 i frysen" för 20 lådor med 2 om dagen, laxen först) och etiketterna visar "Kyl ×N · ät senast …" och "Frys ×N · fryst …" per lådtyp (`4ed290b`). Inget sparas. Live: `store-live.mjs` PASS på 390 och 1440 px.
- [x] (2026-12-03) `9337df95dc4fd5bb` Har hemma: knapp per rad i inköpslistan flyttar varan till en hopfälld grupp, ur Kopiera lista och ur raden "+X kr om du saknar N skafferivaror". Sparas i `bulk:home:v1` och överlever Rensa allt (`65346b5`). Live: `home.mjs` PASS på 320, 390 och 1440 px.
- [x] (2026-12-03) `93637301880a444a` Kalenderfil: "Lägg i kalendern" på långkok och lång sous vide i live-läget skapar en `.ics` i webbläsaren med schemats start och slut och en påminnelse vid båda (`a3cda2f`). Live: `ics.mjs` PASS på 390 och 1440 px. Telefonen är oprovad, se P1.
- [x] (2026-12-03) `4a7ec27d085b8e7c` Utskrift: knappen Skriv ut på Ingredienser (inköpslistan) och Tillagning (inköpslistan på egen första sida, sedan alla steg utfällda), svart på vitt utan header, timers och knappar (`f228fe5`). Live: `print.mjs` PASS i ljust och mörkt.
- [x] (2026-12-08) `[P2]` WCAG, fanns före passet: varningstext (`text-warn`, #c9690c) har 3,71:1 i ljust läge och 4,44:1 i mörkt, kravet är 4,5:1. Mätt live 2026-12-03 med axe på Tillagning när "Hinner inte: …" visas (Klart kl som inte hinns); samma färg bär schemats varningar, "N lådor saknar något" och metodens varning på proteinkortet. Tidigare axe-körningar hade ingen varning framme. Åtgärd: mörkare `--warn` i globals.css (ljust och mörkt var för sig). Gjort 2026-12-08 (`35a83de`): ljust oklch(0,52 0,15 55), mörkt oklch(0,68 0,15 55), och Rensa? (vit text på varningsfärgen, 1,1 till 3,3:1 mätt mitt i övergången) har `text-on-ink`, mörk text i mörkt läge. `aifabriken-lanes/natt2-bulk/warn.mjs` visar varje varning (saknade lådor, Rensa?, Hinner inte) och kör axe color-contrast på 390 och 1440 px i ljust och mörkt: live före 12 fel (3,46 till 4,44:1), lokalt bygge efter 0.

## Textjakt 2026-12-08 (natt6)

Planer genom calc (`aifabriken-lanes/natt6-bulk/fuzz.mjs`, 3 000 slumpade planer) och alla fyra sidor i 390 och 1440 px (`hunt.mjs`), letade efter "1 lådor", 0-mängder, dubbla ord och fel enhet. Varje fix fälls av sin kontroll i check och sitt Playwright-skript live före deploy.

- [x] (2026-12-08) `[P2]` Basens steg i Tillagning sa "Fräs den asiatiska basen för 1 lådor" med en låda (`1287c34`, check `base step singular`, `hunt.mjs` live 2 fynd, lokalt 0).
- [x] (2026-12-08) `[P2]` Flytande varor visade förpackningen i gram: "Kokosmjölk 1 × 400 g", "Lättmjölk 1 × 1 kg", även i Kopiera lista. Nu i radens enhet, "1 × 4 dl", "1 × 10 dl" (`8bab55e`, check `fmtPacks ml`, `ml.mjs` live FAIL 6, lokalt PASS).
- [x] (2026-12-08) `[P2]` Samma krydda från två kit i olika skedmått blev två rader: med alla kit stod Timjan, Oregano, Spiskummin, Paprikapulver, Citronsaft, Kalvfond och Japansk soja två gånger (tsk och krm). Skedmåtten slås nu ihop i krm och visas i största passande mått (`3d5331f`, check `spoon rows unique by name`, `spoon.mjs` live FAIL, lokalt PASS). Bieffekt: en bock eller Har hemma på en sådan rad nollställs en gång, eftersom radens nyckel bytte enhet.
- [x] (2026-12-09) `[P3]` Samma vara under olika namn blev egna rader i inköpslistan: "Torkad oregano" och "Oregano", "Vitlöksklyfta" och "Vitlöksklyftor", "Basilika", "Basilika, en näve" och "Färsk basilika". Löst utan namnbyte i data.ts: inköpsraden nycklas på samma `kind` som preppträdets ingrediensräkning och visas under det kortaste namnet (`50fc5c4`, check `one row per thing and unit`, `natt8-bulk/names.mjs` live 24 fynd i Chromium och WebKit, 390 och 1440 px, lokalt PASS). Nyckeln för rader utan förpackning bytte form, så en bock eller Har hemma på en kryddrad nollställs en gång.
- [x] (2026-12-09) `[P3]` Chiliflakes stod både "2 krm" (mix) och "efter smak" (topping), likaså Citron och Rödlök. Nu en rad, "2 krm + efter smak", även i Kopiera lista (`ba219c6`, check `efter smak joins the measured row`, `natt8-bulk/taste.mjs` live FAIL, lokalt PASS på 360 px).
- Inga fler fynd 2026-12-09: natt6:s `hunt.mjs` (åtta planer, alla fyra sidor) i WebKit och Chromium på 360, 390 och 1440 px mot lokalt bygge. WebKit visar bara den kända Windows-prefetchen (`__next.*.txt`, se P3) som "access control"-fel.

## Tangentbord, Firefox och svagt nät 2026-12-09 (natt10)

Skript i `aifabriken-lanes/natt10-bulk/` (`slow.mjs`, `kbd.mjs`, `hunt.mjs`) mot lokalt bygge.

- [x] (2026-12-09) `[P2]` Svagt nät: en återkommande besökare (service worker installerad) väntade på nätet innan någon sida visades, utan tidsgräns, fast sidan låg i cachen. `slow.mjs` (servern håller HTML 15 s) gav 15 s per sida i Chromium och Firefox, alla fyra sidor. Nu vinner cachen efter 3 s och hämtningen uppdaterar cachen i bakgrunden: ca 3,0 s per sida, offline och appens länk till Tillagning offline fungerar som förut.
- Inga fynd: Tab genom alla fyra sidor i Chromium, Firefox och WebKit på 390 px (65 till 91 stopp per sida), varje stopp har synlig fokusring och ligger inte under den klibbiga headern. natt8:s `hunt.mjs` i Firefox på 360, 390 och 1440 px: CLEAN.

## Tomma lägen och fellägen 2026-12-09 (natt14)

`aifabriken-lanes/natt14-bulk/hunt.mjs`, headless Chromium 390 px mot lokalt bygge, alla fyra sidor per läge: första besök, localStorage som kastar, trasig JSON, `null` i alla tre nycklar, tom plan, 0, 1 000 och `"12"` lådor, urklipp nekat, allt på listan "Har hemma". Gamla bygget 13 fynd, nya CLEAN.

- [x] (2026-12-09) `[P2]` Ett sparat mål med okänd `kind` eller saknade fält kraschade alla fyra sidor (blank sida, `reading 'delta'`) eller visade "ø NaN kcal" och kraschade Välj. Butiken slår ihop planen grunt, så `goal` från lagringen ersatte standardmålet helt. `migratePlan` lagar nu målet fält för fält (`fixGoal` i calc.ts, check `migrate repairs the goal`).
- [x] (2026-12-09) `[P3]` Kopiera lista gjorde ingenting när urklippet var spärrat (behörighet, osäker kontext): knappen säger nu "Kunde inte kopiera". Med allt på listan som Har hemma var listan tom utan text och Kopiera lista kopierade en tom sträng: nu "Allt på listan finns hemma." och knappen är avstängd.
- Inga fynd: localStorage som kastar, trasig JSON, `null` och tom plan ger standardplanen eller tomma lägen utan sidfel; 0 och 1 000 lådor ger inga sidfel. Enda konsolfelet är den kända Windows-prefetchen (`__next.*.txt` 404, se P3).

## Kvotbatch omgång 2, 2026-12-23

De fyra godkända förslagen (`75704e9ff81d9d9a`, `9337df95dc4fd5bb`, `4a7ec27d085b8e7c`, `93637301880a444a`) var redan byggda 2026-12-03, se avsnittet ovan. Provade igen i `aifabriken-lanes/kvot2-bulk/smoke.mjs`, 393 och 1280 px: PASS.

- [x] (2026-12-23) Beroenden: next 16.4.6 till 16.5.3, typescript 7.0.2 till 7.1.2, typpaketen inom intervallen. check, typecheck, build (`TZ=UTC`) och `smoke.mjs` gröna, npm audit 0.
- [x] (2026-12-23) Tester: `fixGoal` och lagringens lyssnare hade överlevande mutanter. Nya kontroller i check, Stryker 94,24 till 95,43 % (store 77,97 till 93,22 %).
- [x] (2026-12-23) Lighthouse mätt lokalt på alla fyra sidor, se CONTEXT.
- `[P3]` Git-historiken: Patriks privata mejladress står som författare på 56 commits (2026-09-24 till 2026-10-07) i det publika repot. Kan bara tas bort genom att skriva om publicerad historik, Patriks beslut. Senare commits har GitHubs noreply-adress.
- `[P3]` Revisionsrader kvar: TLS-betyg (SSL Labs kräver en registrerad adress i `SSLLABS_EMAIL`), internet.nl (inte kört), Search Console (gsc-servern svarade inte på 30 minuter, två anrop).
- `[P3]` motion 15 är en ny huvudversion, inte provad.

## Kvotbatch omgång 3, 2026-12-23

All källkod läst (src, public/sw.js, scripts, workflows). Varje fix återskapad på det gamla bygget: check, eller `aifabriken-lanes/kvot3-bulk/t.mjs` och `cap.mjs` (gammalt bygge FAIL, nytt PASS, 393 och 1280 px).

- [x] (2026-12-23) `[P1]` Tillagning utan något i ugnen (t.ex. Carnitas med långkok, eller stekpanna och frysta grönsaker) sa "portionera" efter 5 minuter medan riset kokade i 15, och bad om ugn och "Ta ut allt". Schemat räknade bara ugnstider (`556b150`, check går igenom alla kit, proteiner, metoder och kolhydrater: 353 kombinationer föll före, 0 efter).
- [x] (2026-12-23) `[P2]` Karréns kryddning (apelsinjuice, spiskummin, oregano, vitlök, salt) saknades i inköpslistan, den fanns bara i tillagningssteget (`2a00819`).
- [x] (2026-12-23) `[P2]` "Börja om", som raderar timern, visades mitt i ett 18 timmars sous vide-bad, 12 h efter start. En gammal starttid från en stoppad timer visade tvärtom ingen Börja om. "Ät senast" blev fel dag nära midnatt vid sommar- och vintertid (`30bafe6`).
- [x] (2026-12-23) `[P2]` Offline: svarade en sida eller fil med fel mitt i en deploy raderades ändå den gamla kompletta cachen, och Tillagning visade Välj offline. Den gamla cachen står kvar tills den nya är hel (`e21ca4a`).
- [x] (2026-12-23) `[P3]` Lådor som bytte plats innan något protein var valt förblev tomma efteråt. Knappen "Gör 41 lådor" gjorde ingenting, taket är 40 (`ee38c7c`).
- [x] (2026-12-23) `[P3]` Tangentbord: Tab lämnade lådans ark och gick bakom det (`5bfe5b2`); i Firefox och WebKit var haptikens osynliga kryssruta ett namnlöst tabbstopp (`0815127`).
- [x] (2026-12-23) `[P3]` Priser: Coops "Gochujang Mayo", "Dressing Sriracha" och bönor i chilisås räknades som råvaran, och varor utan rabatt fick "−0 % rea". Syns från nästa prishämtning; gochujang står då som "saknar pris" (`127c58f`, provhämtning lokalt).
- [x] (2026-12-23) `[P3]` Inköpslistan tog med "Sky från karrén" och "Pastavatten", som inte går att köpa (Carnitas, Filips Philly cheese). `HOMEMADE` i data.ts håller dem borta (`67f549d`, check).
- `[P3]` "Nötfärs 10 %" prissätts med billigaste nötfärsen, den 21 december 20 % fett hos både Willys och Coop, medan näringen är för 10 %. Behöver Patrik: byt näring, eller kräv 10 till 12 % i `BUY` (dyrare lådor).
- `[P3]` Bockar i inköpslistan ligger kvar när en ny batch planeras utan Rensa allt; de kan bara tas bort en och en eller med Rensa allt.

## Granskning omgång 5, 2026-12-23

Dagens ändringar granskade av en annan session: hela diffen från `93c7df1`, med anropare, plus 20 000 slumpade planer (`aifabriken-lanes/kvot5-bulk/fuzz.mjs`).

- [x] (2026-12-23) `[P2]` Offline, infört i `e21ca4a`: misslyckades en annan sida mitt i en deploy sparades den besökta sidan utan sina skript, så Tillagning var död offline (9 skript saknades, fungerade före ändringen). Samma sak när nätet dog direkt efter sidans HTML, det felet är äldre. Nu sparas en sida bara ihop med sina filer, och en sida som inte går att hämta behåller sin gamla kopia (check fäller båda gamla sw.js, `sw.mjs` i Chromium: 9 till 0 skript som saknas).
- [x] (2026-12-23) `[P3]` "Förbered allt" var ett tomt steg på 10 minuter när inget ska skäras och ugnen är av (Pesto med stekt nötfärs och frysta grönsaker). Steget visas inte då.
- [x] (2026-12-23) `[P3]` Japansk soja och Senap kunde stå på två rader i inköpslistan, en i skedmått och en i gram; Honung och Gullök likaså med "efter smak". Nu en rad, skedmått räknas som gram (1 krm = 1 ml ≈ 1 g) (`3eb7670`, check). En bock eller Har hemma på en sådan skedrad nollställs en gång.

## Kvotbatch omgång 4, 2026-12-23

Appen använd som en vanlig användare i headless Chromium mot lokalt bygge, före och efter: `aifabriken-lanes/kvot4-bulk/` (`walk.mjs`, `panel.mjs`, `ui.mjs`, `ui2.mjs`, `axe.mjs`), 320 till 1280 px, finger, mus och tangentbord, 40 lådor, omladdning mitt i, 200 % zoom.

- [x] (2026-12-23) `[P1]` Larmet var tyst på telefon efter en omladdning mitt i matlagningen: ljudet låstes upp på `pointerdown`, som inte räknas som gest för ett finger. Nu `pointerup` eller tangent, vid varje tryck (`61bdd24`, `walk.mjs`: AudioContext `suspended` före, `running` efter). Inte provat på riktig telefon.
- [x] (2026-12-23) `[P2]` Ett tryck på raden för ett pågående steg bockade av det och raderade timern, och ångra gav inte tillbaka den. Klockan ligger nu kvar tyst tills den är slut, och delbockarna behålls om steget inte var helt bockat (`8e3e2ab`, check och `walk.mjs`).
- [x] (2026-12-23) `[P2]` Nollställ raderade alla timers och bockar på ett tryck, tätt intill Aviseringar. Nu två tryck som Rensa allt, vars namn för skärmläsare också säger att den väntar på ett andra tryck (`4b59ab5`).
- [x] (2026-12-23) `[P2]` Välj på dator: Din batch är högre än skärmen, så kitens val och "Visa ingredienser" kom fram först efter 4 500 px skroll (1280 × 800, standardplanen). Panelen skrollar nu själv: 300 px (`27358c2`, `panel.mjs`; lådbyte med drag, arket och tangentbord provade i skrollad panel).
- [x] (2026-12-23) `[P3]` Markerade kit i Prepp försvann vid omladdning eller ett besök på en annan sida. De ligger nu i `sessionStorage` tills de skickas (`1bde823`, check).
- [x] (2026-12-23) `[P3]` Aviseringar gjorde ingenting när webbläsaren blockerar dem. Nu säger sidan det (`dddfd88`).
- [x] (2026-12-23) `[P2]` Test: en prishämtning där alla hyllpriser uteblev gick igenom varje kontroll och hade publicerats. check kräver nu minst 70 varor med vanligt pris (83 den 21 december), annars blir körningen röd och de gamla priserna ligger kvar (`919bb6b`, provad med tom hylla: gamla check grön, nya röd).
- `[P3]` Segmentväljarna är `role=radio` men lyssnar inte på piltangenterna, och grupperna saknar namn. Tab och mellanslag fungerar.
- Inga fynd: sidledsscroll på fyra sidor i 393, 640 och 1280 px med 40 lådor, lådans ark med finger på 320 till 660 px, axe 0 på fyra sidor i 393 och 1280 px, ljust och mörkt. `kvot3-bulk/t.mjs` ger samma enda FAIL på det gamla bygget ("next view completes the new cache"): omgång 5 ändrade vad cachen ska göra där.

## Färdiga förslag 2026-12-29

Jämfört med bland annat Eat This Much, Batch Cooking, Workweek Lunch, Mealie och Tandoor. Bevis: check (egna kontroller för förslagen med fast pristabell) och `aifabriken-lanes/forska-bulk/t.mjs` mot lokalt bygge, 320 till 1280 px.

- [x] (2026-12-29) Tre färdiga batcher överst på Välj, räknade på mål och veckans priser: ett tryck fyller planen, Byt visar nästa, Ångra ger tillbaka planen och bockarna. axe 0 i ljust och mörkt, layoutskifte under 0,01, 01 Mål syns fortfarande på första skärmen i 393 px.
- [x] (2026-12-29) Målreglagen följer fingret snabbare: varje tal byggde en ny talformaterare (`nf` i calc.ts). Mediantid mellan två bilder när viktreglaget dras, 393 px och 4x CPU: 270 till 384 ms live före, 121 till 140 ms lokalt efter (`forska-bulk/drag.mjs`).
- [x] (2026-12-29, granskning) `[P2]` Ångra försvann efter "Visa ingredienser" och tillbaka, så den egna planen var borta för gott. Den ligger nu kvar tills nästa ändring eller omladdning (`forska-prov-bulk/r.mjs`: FAIL före, PASS efter, Chromium och WebKit, 393 och 1280 px).
- [x] (2026-12-29, granskning) `[P2]` Nådde inget förslag målet (energireglaget längst ner, eller Deffa och Avancerad med en låda per dag vid 130 kg) försvann hela raden utan ord och sidan hoppade 243 px på dator och 518 px på telefon mitt under reglaget. Korten står nu kvar och säger "inget förslag når ditt mål" (`r.mjs`).
- [x] (2026-12-29, granskning) `[P2]` Billigast: batcher med gochujang eller jordnötspulver, som saknar pris, räknades för billiga och låg bland de 15 första vid Byt (4 av 15 med standardplanen). De kommer nu efter alla med fullt pris (check, röd före).
- [x] (2026-12-29, granskning) `[P2]` Tangentbord i Safari och Firefox, äldre fel: varje knapp med haptik flyttade fokus till en osynlig kryssruta, så Enter tre gånger på + gav en låda i stället för tre. Fokus går nu tillbaka (`haptics.ts`, `r.mjs` i WebKit, `g.mjs` i Firefox).
- [x] (2026-12-29) Förslagen sa "i en butik" men inte vilken: korten visar nu kedjan och hela listans pris, se "Pris på inköpslistan 2026-12-29".
- [x] (2026-12-30) Pris per låda i Din batch och på smakkitskorten, se "Pris på smakkiten 2026-12-30". Batchens totalsumma visas inte, bara kr/låda.
- [x] (2026-12-29) Kockläge i Tillagning: se "Laga steg för steg 2026-12-29".
- `needs-triage` Ange antal plåtar och kokplattor, så att schemat delas i omgångar. I dag varnar det bara när plåtarna inte ryms.

## Pris på inköpslistan 2026-12-29

Jämfört med bland annat Frugalicious, Cora, Menu Planner och Grocy. Bevis: check (fast pristabell, handräknat) och `aifabriken-lanes/forska4-bulk/t.mjs`, 320 till 1280 px.

- [x] (2026-12-29) Ingredienser: Willys och Coop bredvid varandra med hela listans pris, pris och erbjudande per rad, valet sparas, Har hemma sänker summorna. Korten på Välj visar listans pris och kedja. axe 0 i ljust och mörkt, utskriften har priserna med.
- [x] (2026-12-29) Två förpackningsstorlekar på en rad ("2 × 1 kg + 3 × 250 g") låg över Har hemma på 320 px, och alla mängder gjorde det vid 200 % text. De radbryts nu.
- [x] (2026-12-29, granskning) `[P2]` "2 för 35 kr" räknades även när listan bara köper en förpackning, så raden och summan blev lägre än butikens pris. Räknas nu bara när listan köper så mycket (`reached` i price.ts, check röd före).
- [x] (2026-12-29, granskning) `[P2]` Den som valt Coop på Ingredienser fick ändå Willys pris på korten på Välj, och listan öppnades sedan på en annan summa. Korten följer nu valet, och Har hemma i en annan flik (`forska4-prov-bulk/r.mjs`, Chromium och WebKit, 393 och 1280 px: FAIL före, PASS efter).
- `needs-triage` Standardplanen öppnar på Coop, ca 550 kr, fast Willys kostar ca 437 kr och bara saknar edamame. Regeln är att en butik som har allt vinner (Patrik 2026-09-26). Ska den billigaste listan vara förvald när bara någon vara saknas?
- `needs-triage` Jämför listans pris med ett riktigt kvitto, för att se hur långt "från ca" ligger från kassan.
- `needs-triage` Hämta priset för den förpackningsstorlek listan säger, så att "från ca" kommer närmare. Kräver ändringar i `scripts/prices.ts` och mer matchning.

## Laga steg för steg 2026-12-29

Jämfört med bland annat Mela, Crouton, PrepFlow och Mealime. Bevis: check (`mix`, `walk`) och `aifabriken-lanes/forska6-bulk/t.mjs`, Chromium och WebKit, 320 till 1280 px.

- [x] (2026-12-29) `[P1]` Sex kit smaksattes aldrig i Tillagning: Tex-mex, Grekisk citron, Fuskkålpudding, Carnitas, Pesto och Filips cheeseburger. Standardplanen har två av dem. Nytt steg "Smaksätt …" med mängderna (check röd på gamla koden). Standardplanen tar fortfarande 90 min, en plan med bara sådana kit blir 5 min längre, även på korten på Välj.
- [x] (2026-12-29) Laga steg för steg: hela standardplanen från Förbered allt till Klart! med stora knappen och Kvittera, omladdning mitt i, dockans chip, tangentbord, 40 lådor på 320 px, 18 h sous vide, 200 % text, blockerad lagring, utskrift som förut, axe 0 i ljust och mörkt.
- [x] (2026-12-29) Avbockade rader och steg i Tillagning var för bleka (halv genomskinlighet, axe color-contrast). Nu `text-muted`.
- [x] (2026-12-29, granskning) `[P2]` Klar utan timer på potatisen sa "Kyckling in, Nu" i stället för om 15 minuter, så allt gick in samtidigt. Schemat låses nu från det trycket (`aifabriken-lanes/forska6-prov-bulk/x.mjs`, Chromium och WebKit, 393 och 1280 px: FAIL före, PASS efter).
- [x] (2026-12-29, granskning) `[P2]` Inget steg sa hur mycket ris, pasta, bulgur, matvete, couscous, färs eller hela filéer som skulle lagas ("Ris ca 15 min"). Nu "Ris (240 g) ca 15 min" (check, 2 128 kombinationer röda före).
- [x] (2026-12-29, granskning) `[P3]` Liggande telefon: de fasta knapparna dolde allt under rubriken. De ligger nu efter texten när skärmen är lägre än 480 px (`x.mjs`).
- `needs-triage` Inget ljud när nästa sak ska in i ugnen: bara startade timers ringer, så den som lämnar köket under "Om 15 min" missar kycklingen. Ska appen ringa även då?
- `needs-triage` Ska Tillagning öppnas direkt i steg för steg på telefon? I dag öppnas listan, med knappen överst.
- `needs-triage` Ätschema: vilken låda vilken dag, och när de frysta ska tas fram. Ligger nära Lådlager, som fick nej 2026-12-02.
- Övriga förslag från jämförelsen finns redan ovan: pris per låda på Välj, antal plåtar och kokplattor, pris för rätt förpackning.
- Oprovat: riktig telefon i köket (läsbart på en armlängds avstånd, larm med låst skärm) och skärmläsare. Hör till telefontestet under P1.

## Pris på smakkiten 2026-12-30

Jämfört med bland annat Budget Bites, Eat This Much, MealPrepPro och Mealie. Bevis: check (egna kontroller med fast pristabell) och `aifabriken-lanes/forska14-bulk/t.mjs` mot lokalt bygge, Chromium 320 till 1280 px, WebKit 393 px för att kortet ligger still.

- [x] (2026-12-30) Pris, kcal och protein på alla 32 kitkort, ordningen Efter bas eller Billigast, kr/låda i Din batch och per kit, och en rad längst ner på telefon och surfplatta med pris, tid och Visa ingredienser. axe 0 i ljust och mörkt, 106 tabbstopp utan att raden skymmer något.
- [x] (2026-12-30) Välj på 393 px är 6 556 px hög mot 9 191 före (målet i uppdraget var 6 500). Omarkerade kort är 70 px, var 138 till 171.
- [x] (2026-12-30) Målreglagen blev snabbare på köpet: mediantid mellan två bilder 139 till 175 ms före, 98 till 133 ms efter (393 px, 4x CPU, samma dator). Varje kitkort räknade förut om hela batchen.
- [x] (2026-12-30) `[P3]` Safari, äldre fel: ett tryck på ett kit kunde flytta listan 65 px när raden "Räcker till" kom eller gick. Kortet ligger nu still.
- [x] (2026-12-30, granskning) `[P2]` Kort för kit som inget ikryssat protein passar visade priset för ett protein man inte valt: med nötfärs ikryssad stod Röd linsdahl överst i Billigast för 11 kr (linser) och blev 28 kr med nötfärs vid trycket, Teriyaki 20 och 29. Kortet räknar nu med det protein lådan får (check, varje kit och protein, röd före; `aifabriken-lanes/forska14-prov-bulk/r.mjs`: FAIL mot live före, PASS mot lokalt bygge, Chromium och WebKit, 393 och 1280 px).
- `needs-triage` Ett nytt kit får det protein som är kvar i den jämna fördelningen, inte det som passar det: i standardplanen får 19 av 29 omarkerade kit nötfärs i stället för kortets kyckling, 5 till 10 kr dyrare per låda. Texten över korten säger nu att priset kan ändras. Ska ett kit i stället alltid få ett ikryssat protein som passar det, även när fördelningen då blir ojämn?
- [x] (2026-12-30) Hur många nya varor ett kit lägger till på inköpslistan, och ordning på det: se "Minst att köpa 2026-12-30".
- `needs-triage` Ska smakkiten öppnas i Billigast i stället för Efter bas?
- Från samma jämförelse, finns redan ovan: antal plåtar och kokplattor, ljud när nästa sak ska in i ugnen, billigaste listan förvald när en kedja bara saknar någon vara.
- Oprovat: raden längst ner på riktig iPhone och Android, även installerad som PWA. Hör till telefontestet under P1.

## Minst att köpa 2026-12-30

Jämfört med SuperCook, MealBreeze, Allspice, Grocy och Mealie (butikssidor och dokumentation, apparna är inte provade). Bevis: check (egna kontroller, fem avsiktliga fel i koden fälldes) och `aifabriken-lanes/forska17-bulk/t.mjs` mot lokalt bygge, Chromium 320, 393 och 1280 px.

- [x] (2026-12-30) "Vad har du hemma?" på Välj: 12 vanligaste varorna, sök bland alla 134, samma bockar som Har hemma på Ingredienser, även mellan flikar. Ordningen Minst att köpa: "+4 att köpa: ostronsås, socker, färsk chili, basilika", "Inget nytt att köpa" eller "I din batch". axe 0 i ljust och mörkt med panelen öppen och stängd.
- [x] (2026-12-30) Kortast lista på Välj räknar bara varor som inte finns hemma.
- [x] (2026-12-30) `[P3]` En trasig sparad Har hemma (`have: null`) räknas som tom.
- [x] (2026-12-30) Välj på 393 px är 6 635 px hög, 62 mer än före (den stängda raden). Målreglagen är inte långsammare: mediantid mellan två bilder 127 till 161 ms live före, 115 till 129 ms lokalt efter (393 px, 4x CPU, tre omgångar).
- [x] (2026-12-30, granskning) `[P2]` "Tillbaka till listan" på Ingredienser tog bara bort bocken för en enhet: citron, rödlök, gul lök och honung stod kvar som hemma på Välj, så korten sa att de inte behövde köpas fast de låg på listan (`aifabriken-lanes/forska17-prov-bulk/r.mjs`: FAIL mot live före, PASS mot lokalt bygge, Chromium och WebKit, 393 och 1280 px). En äldre bock gäller nu också varans andra enhet (check, röd före).
- [x] (2026-12-30, granskning) `[P2]` Korten räknade bara upp fyra varor och sedan "och 5 till", på 26 av 32 kit i standardplanen, och resten gick inte att se. Nu står alla. Philadelphia har stor bokstav (check, röd före).
- [x] (2026-12-30, granskning) `[P3]` Sökningen visade åtta varor utan att säga att det fanns fler, och skärmläsare fick höra "8 träffar". Nu "73 träffar, här är 8. Skriv mer för att hitta fler."
- `needs-triage` Ska smakkiten öppnas i Minst att köpa i stället för Efter bas? Samma fråga finns ovan för Billigast.
- `needs-triage` Ska "Vad har du hemma?" ligga uppe vid Färdiga förslag? Då syns den direkt, men 01 Mål hamnar längre ner på telefon.
- Från samma jämförelse, finns redan ovan som `needs-triage`: antal plåtar och kokplattor så att schemat delas i omgångar, ljud när nästa sak ska in i ugnen, Tillagning direkt i steg för steg på telefon.
- Oprovat: sökfältet och tangentbordet på riktig iPhone och Android, även installerad som PWA. Hör till telefontestet under P1.
