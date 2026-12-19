# Kotityöt

Kahden aikuisen kotitöiden kirjaus- ja tasapainosovellus (PWA). Se on optimoitu taittuvan iPhonen sisänäytölle vaaka-asennossa, ja se toimii myös pystyssä.

**Sovellus:** https://petedepistole.github.io/kotityot/
**Repo:** https://github.com/PeteDePistole/kotityot

## Periaatteet
- **Pelkkä aika ratkaisee.** Jokaisella tehtävällä on yhdessä sovittu kesto. Napautus kirjaa tehtävän tällä kestolla, ja pitkällä painalluksella kestoa voi muuttaa.
- **Mentaalinen kuorma = vastuualueet.** Alueen omistaja saa sovitun viikkoajan automaattisesti.
- **Tavoite on 50/50.** Kaikki kirjaukset näkyvät molemmille, ja niitä voi kommentoida.
- **Viikkoraportti** avautuu sunnuntaina (tai seuraavalla avauskerralla) ja ehdottaa keskustelukysymyksen.

## Paikallinen esikatselu (Windows)
```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
```
Avaa http://localhost:8080.

## Julkaisu GitHub Pagesiin
1. Luo GitHubissa uusi repository, esim. `kotityot`. Se voi olla julkinen tai yksityinen (yksityisen repon Pages vaatii maksullisen tilin).
2. Valitse **Add file → Upload files** ja raahaa paketin kaikki tiedostot sivulle. Tiedostot laitetaan repon juureen, ei alikansioon.
3. Paina **Commit changes**.
4. Avaa **Settings → Pages**, valitse *Source: Deploy from a branch*, haaraksi `main` ja kansioksi `/ (root)` ja tallenna.
5. Noin minuutin kuluttua sovellus toimii osoitteessa https://petedepistole.github.io/kotityot/.

Päivitykset: **Add file → Upload files** ja raahaa muuttuneet tiedostot. Samannimiset tiedostot korvautuvat, ja Pages päivittyy noin minuutissa.

Kaikki polut ovat suhteellisia, joten sovellus toimii myös alikansiossa ilman muutoksia.

## iPhoneen
Avaa Pages-osoite Safarissa ja valitse **Jaa → Lisää Koti-valikkoon**. Sen jälkeen sovellus aukeaa koko näytölle ja toimii myös ilman verkkoyhteyttä.

Päivityksen jälkeen kasvata `sw.js`-tiedoston `CACHE`-versionumeroa, jotta puhelimet hakevat uudet tiedostot.

## Data
Tiedot tallentuvat laitteen selaimeen (localStorage). Kahden puhelimen kirjaukset yhdistetään Asetuksissa: **Vie tiedostoon** toisella ja **Yhdistä tiedostosta** toisella. Jatkossa tämän korvaa pilvisynkronointi (Supabase).

## Tiedostot
`index.html` · `styles.css` · `app.js` (kaikki logiikka) · `manifest.webmanifest` · `sw.js` (offline) · `logo.png · icon-*.png · favicon.png` · `serve.ps1`
