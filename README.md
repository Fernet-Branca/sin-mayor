# Sin Mayor 💋

En sexig citybuilder i pixelgrafik: Sims möter SimCity, i ett neonljus där maffia, politik och vuxennöjen styr. **18+.**

## Windows: ladda ner och spela

[**SinMayor-windows.zip**](https://github.com/Fernet-Branca/sin-mayor/releases/download/windows/SinMayor-windows.zip): packa upp mappen och dubbelklicka `SinMayor.exe`. Inget annat behöver installeras, och spelet uppdaterar sig själv.

Programmet är inte signerat, så Windows kan varna första gången: välj **Mer information → Kör ändå**.

## Mac, Linux och från källkoden

Kräver [Python 3.8+](https://www.python.org/downloads/). Inga andra paket behövs.

[Ladda ner spelet som zip](https://github.com/Fernet-Branca/sin-mayor/archive/refs/heads/main.zip) och packa upp det, eller klona det med git:

```sh
git clone https://github.com/Fernet-Branca/sin-mayor.git
```

| System | Starta med |
|---|---|
| Windows | dubbelklicka `SinMayor.pyw` (eller `start.bat`) |
| macOS | dubbelklicka `start.command` |
| Linux | `./start.sh` |

Launchern hämtar senaste versionen från grenen `main` (som alltid ska innehålla senaste fungerande versionen), startar spelet lokalt och öppnar det i ett eget fönster (kräver Chrome, Edge, Brave eller Chromium; annars öppnas din vanliga webbläsare).

- Lokala ändringar skrivs aldrig över. Krockar de med en uppdatering startar du den lokala versionen.
- Utan nätverk startar spelet som vanligt.
- Spelet öppnas i helskärm. Byt till fönster och tillbaka med F11 eller från menyn (Esc); valet kommer spelet ihåg. Avsluta med **Avsluta** i menyn eller Alt+F4.
- Kan spelet inte starta visas felet på laddningsskärmen, och det sparas i `spel.log` i spelets mapp.
- Spelet stängs helt när du stänger spelfönstret. På Windows behövs inget terminalfönster; meddelanden hamnar i `launcher.log` i spelmappen.
- En git-klon uppdateras med git. En nedladdad zip uppdateras direkt från GitHub.
- Flaggor: `--no-update`, `--no-browser`, `--tab` (vanlig flik), `--port 9000`.

## Grafik

Egen WebGL2-motor med all pixelkonst genererad i koden (inga bildfiler): dynamiskt dygn med solskuggor, punktljus från lyktor, neon och strålkastare, vatten- och regnreflektioner, glöd, trafik, folk, köer, båtar, fåglar, rök, bränder, fyrverkerier och polishelikopter.

Kräver en webbläsare med WebGL2 (alla moderna). Går det trögt, välj **Grafik: låg** nere till höger. Där väljer du också dygn och väder.

## Staden lever

- **Larm:** bränder, explosioner, trafikolyckor, överdoser, rån, gängskjutningar, upplopp, rymningar, haverier, inspektörer och celebra gäster. Skicka brandbil, ambulans, polis eller egna torpeder, eller köp dig fri.
- **Kupper:** värva en liga, välj mål, metod och utrustning, och fatta besluten medan stöten pågår.
- **Din boss:** går omkring i staden, bor någonstans, behöver mat, sömn, nöje och sällskap, pratar och flörtar med folk och kan utsättas för attentat.
- **Invånarna:** har fler behov, känslor, partners, minnen och en egen åsikt om dig.
- **Uppgraderingar:** bostäder och verksamheter kan byggas ut till nivå 3.

## Ljud och musik

All musik och alla ljud genereras i webbläsaren med WebAudio. Fyra musikstilar följer stämningen (meny, dag, natt och hög hetta), och stadsljuden följer det du ser: trafik, folk, regn, hav, helikopter och bränder. Volymer ställs in under **Ljud och musik** i menyn, och **M** stänger av ljudet.

## Spara och ladda

Via menyn (Esc) under **Spara spel** och **Ladda spel**, eller F5 för snabbspara och F9 för snabbladda. Autosparning sker var 60:e speldag och när menyn öppnas.

Sparningarna ligger i mappen `saves` i spelets mapp och rörs inte av uppdateringar. Flyttar du spelet eller laddar ner det på nytt, ta med mappen `saves`.

## Spelet

- **Bygg** över 90 byggnader: bostäder, handel, industri, samhällsservice, nöjen, vuxenunderhållning, undre världen, maktbyggen och dekor.
- **Invånare** med namn, personlighet, behov, jobb, åsikter och ibland beroenden. Klicka på dem.
- **Ekonomi** med hyror, skatt, försäljning, råvarukedjor, export, lån, turism och svarta pengar som måste tvättas.
- **Droger och brott**: odlingar, labb, langare, smuggling, hetta, razzior och federala åtal.
- **Maffia**: två rivaliserande gäng att muta, alliera eller krossa, och kupper att planera.
- **Politik**: fem samhällsgrupper, tretton lagar, val varje år med vallöften, röstköp och valfusk.
- **Händelser** med val och följder som kan komma tillbaka långt senare.
- **Kampanj** i sex kapitel fram till Syndatornet, eller fri lek. Tre svårighetsgrader.

Vuxennöjena visas med neonskyltar och humor, utan explicita bilder. Alla figurer är vuxna och påhittade.

## Utveckling

```sh
npm test   # kräver Node 20+, bara för testerna
```

- `game/js/data/` – byggnader, lagar, händelser (lätt att utöka)
- `game/js/sim/` – simuleringen, utan webbläsarberoenden
- `game/js/gfx/` – pixelkonst, shaders och scen
- `game/js/ui/` – dialoger och sparning
- `launcher.py` – uppdatering och lokal server

## Politik

- Lagar röstas igenom av stadsfullmäktige: sex ledamöter och du. Ledamöterna kan bjudas på middag, mutas eller hotas.
- Förlorar du valet hamnar du i opposition: en ny borgmästare styr tills du vinner igen. Du röstar om borgmästarens förslag och kan fälla dem för att gynna dig själv, eller köpa stöd av gängen och ta makten med våld.
- Inför varje val öppnas valkampanjen (📣, 90 dagar): opinionen per grupp, det som oroar väljarna, ett valtal där du hyllar en grupp och ger ett löfte, angrepp på motståndarens löften, dörrknackning, affischer, reklam, valfest, röstköp och valfusk.
- Löftena räknas fram ur hur just din stad ser ut och vilka som bor i den: kärnkraften, soptippen vid skolan, brister, brott, jobb med mera. Förlorar du genomför borgmästaren sitt program, ett projekt i taget (river, ersätter, flyttar, bygger och drar vägar), och ser över det när staden förändras. Du får viss ersättning för lagliga verksamheter som rivs, och det som förbjudits får du inte bygglov för.
- Även skatten, lagarna och förslagen i fullmäktige efter ett maktskifte avgörs av hur staden ser ut. Borgmästaren ändrar kurs om folk blir missnöjda och gör ibland fel.
- Stadskassan och lånen följer med makten: den nya borgmästaren får det du lämnar efter dig, varken mer eller mindre. I opposition har du bara dina svarta pengar. Det skumma och det du bygger då är ditt, resten är stadens.
- Vallöften ska hållas över tid, inte bara på en viss dag.

## Språk

Spelet finns på svenska och engelska. Byt med 🌐-knappen i menyn.
The game is available in Swedish and English; switch with the 🌐 button in the menu.

## Licens

© 2026 Fernet-Branca. Alla rättigheter förbehållna. Se [LICENSE](LICENSE).
