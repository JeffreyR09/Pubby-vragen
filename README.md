# Pubby – actuele vragen

Deze map ververst elke dag automatisch de categorie **Actueel** van Pubby.
Alles draait gratis:

- **GitHub Actions** voert het script elke week uit (gratis voor publieke repositories).
- **Wikipedia Current events** levert de nieuwsfeiten (vrij te gebruiken met bronvermelding).
- **Google Gemini (gratis versie)** schrijft de vragen in het Nederlands en controleert ze daarna nog een keer.
- **GitHub Pages** zet het vragenbestand online, zodat de app het kan ophalen.

Vragen over politiek, oorlog, misdaad, rampen, ziekte en overlijden worden er twee keer uitgefilterd.
Elke vraag heeft een houdbaarheidsdatum en verdwijnt daarna vanzelf.

---

## Eenmalig instellen (ongeveer 10 minuten)

### 1. Gratis GitHub-account
Ga naar **github.com** en maak een gratis account.

### 2. Repository maken
1. Klik rechtsboven op **+** en kies **New repository**.
2. Naam: `pubby-vragen`. Kies **Public**. Klik **Create repository**.
3. Klik op **uploading an existing file** en sleep de mappen `docs` en `scripts` en het bestand `README.md` erin. Klik **Commit changes**.

### 3. De wekelijkse taak toevoegen
De map `.github` is op veel computers verborgen, daarom maak je dit bestand in GitHub zelf:
1. Klik in je repository op **Add file** en dan **Create new file**.
2. Typ als naam precies: `.github/workflows/actuele-vragen.yml`
3. Open het bestand `actuele-vragen.yml` uit deze map (in `.github/workflows`), kopieer de hele inhoud en plak die erin.
4. Klik **Commit changes**.

### 4. Gratis Gemini-sleutel
1. Ga naar **aistudio.google.com** en log in met een Google-account.
2. Klik op **Get API key** en dan **Create API key**. Kopieer de sleutel.

### 5. Sleutel veilig in GitHub zetten
1. In je repository: **Settings** → **Secrets and variables** → **Actions**.
2. Klik **New repository secret**. Naam: `GEMINI_API_KEY`. Plak de sleutel bij **Secret**. Klik **Add secret**.

De sleutel is daarna voor niemand meer zichtbaar, ook niet in het openbare deel van de repository.

### 6. Het vragenbestand online zetten
1. **Settings** → **Pages**.
2. Bij **Source**: **Deploy from a branch**. Branch: **main**, map: **/docs**. Klik **Save**.
3. Na een minuut staat het bestand op:
   `https://JOUW-GEBRUIKERSNAAM.github.io/pubby-vragen/actueel.json`

Dit adres komt straks in de app.

### 7. Testen
1. Tabblad **Actions** → klik links op **Actuele vragen** → **Run workflow**.
2. Na een paar minuten staat er een groen vinkje. Open het adres van stap 6: er staan nieuwe vragen in.

Vanaf nu gebeurt het elke ochtend vanzelf (8 nieuwe vragen per dag, verlopen vragen verdwijnen).

---

## Quizmaster-stem (echte stem in plaats van de robotstem)

De app kan de quiz laten voorlezen door een natuurlijk klinkende stem. Alle vaste zinnen en vragen worden één keer
ingesproken als mp3-bestandjes in `docs/stem`. De app haalt ze op als er internet is en bewaart ze op de telefoon,
dus tijdens de quiz is geen internet nodig. Er is geen nieuw account nodig: het gebruikt dezelfde Gemini-sleutel.

### 1. Twee taken toevoegen
Net als bij stap 3: **Add file** → **Create new file**, en plak de inhoud van:
- `.github/workflows/stem-proef.yml`
- `.github/workflows/quizmaster-stem.yml`

Vervang ook de inhoud van `.github/workflows/actuele-vragen.yml` door de nieuwe versie (potloodje → alles vervangen → **Commit changes**).
Upload daarna de nieuwe bestanden uit `scripts` en `docs` (**Add file** → **Upload files**).

### 2. Stemmen vergelijken
1. **Actions** → **Stem-proef** → **Run workflow** → **Run workflow**.
2. Na ongeveer 10 minuten staat er een groen vinkje. Open op je telefoon:
   `https://JOUW-GEBRUIKERSNAAM.github.io/pubby-vragen/stem-proef/`
3. Luister en kies. Bij elke stem staat welke instelling erbij hoort.

Zet nooit een opname van je eigen stem of andere persoonlijke bestanden in deze repository: alles hierin is openbaar.

### 3. Je keuze vastleggen
**Settings** → **Secrets and variables** → **Actions** → tabblad **Variables** → **New repository variable**:
- `STEM_VOICE` met de naam van de stem, bijvoorbeeld `Puck`.
- Alleen als je een Pocket-stem kiest: ook `STEM_ENGINE` met de waarde `pocket`.

Zonder deze variabelen wordt de Gemini-stem **Sadachbia** gebruikt.

### 4. Inspreken
De taak **Quizmaster-stem** draait elke ochtend vanzelf en gaat steeds verder waar hij was.
Met de gratis Gemini-sleutel mag je ongeveer 10 keer per dag iets laten inspreken; per keer gaan er tot 30 zinnen mee.
Alles (ongeveer 640 zinnen) is daardoor in 2 à 3 dagen klaar. Daarna spreekt hij elke dag alleen nog de nieuwe actuele vragen in, direct nadat ze gemaakt zijn.
Wil je direct beginnen: **Actions** → **Quizmaster-stem** → **Run workflow**.

### Goed om te weten over de stem
- **Kosten:** geen. Gemini-spraak en Pocket TTS zijn allebei gratis te gebruiken.
- **De gratis Gemini-spraak is nog een preview** en Google heeft de gratis limiet eerder verlaagd. Valt Gemini weg, zet dan `STEM_ENGINE` op `pocket`: dat draait volledig gratis op GitHub zelf.
- **Na het kiezen van een andere stem** worden alle zinnen opnieuw ingesproken; tot die tijd gebruikt de app de oude stem.
- **Vragen in de app veranderd?** Draai in de map pubby-app `npm run stem:export` en upload het nieuwe `docs/stem-teksten.json`.
- **Niet ingesproken** worden zinnen met namen die spelers zelf typen (eigen vragen, Wie van ons). Die leest de telefoon voor.
- **Teams** noemt de stem bij hun kleur ("het blauwe team"), omdat teamnamen pas tijdens het spel bekend zijn.

---

## Veiligheid en privacy

- Deze repository en de website zijn **openbaar**. Er staan alleen vragen, antwoorden en ingesproken zinnen in, geen gegevens van spelers.
- De Gemini-sleutel staat alleen als *secret* in GitHub en wordt nooit in een bestand of logboek gezet. De scripts sturen hem in een kop (`x-goog-api-key`), niet in een webadres.
- Bij het inspreken vraagt het script Google om de verzoeken niet te bewaren (`store: false`).
- De taken gebruiken vaste versies van GitHub's eigen bouwstenen (vastgepind op een commit), zodat een wijziging daarin niet ongemerkt meedraait.
- Geen taak start door iets van buitenaf (zoals een pull request van een vreemde): alleen door een schema, door jezelf, of door een wijziging die jij of de bot pusht.

## Goed om te weten

- **Kosten:** geen, zolang de repository openbaar is en je de gratis Gemini-sleutel gebruikt.
- **Gratis Gemini:** Google mag wat je instuurt gebruiken om zijn diensten te verbeteren. Hier gaat alleen openbaar nieuws heen, geen gegevens van spelers.
- **Rood kruis bij Actions?** Klik erop om de melding te lezen. Meestal is de sleutel verkeerd geplakt, of was de gratis limiet even bereikt; de week erna gaat het gewoon weer.
- **Ander AI-model gebruiken:** zet bij **Settings → Secrets and variables → Actions → Variables** een variabele `GEMINI_MODEL` met de naam van het model. Zonder deze variabele kiest het script zelf een gratis Flash-model.
- **Meer of minder vragen:** pas in `scripts/maak-vragen.mjs` het getal bij `AANTAL` aan (standaard 25 per week).
- **Lokaal testen zonder sleutel:** `node scripts/maak-vragen.mjs --test` ruimt alleen verlopen vragen op.

## Formaat van het bestand

```json
{
  "bijgewerkt": "2026-12-16",
  "vragen": [
    { "id": "…", "vraag": "…", "goed": "…", "fout": ["…", "…", "…"],
      "niveau": "e|m|h|x", "onderwerp": "Sport", "houdbaar_tot": "2027-06-30", "toegevoegd": "2026-12-16" }
  ]
}
```
