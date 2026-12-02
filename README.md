# web-synth

[![CI](https://github.com/neubauerlukas207-cell/web-synth/actions/workflows/ci.yml/badge.svg)](https://github.com/neubauerlukas207-cell/web-synth/actions/workflows/ci.yml)

Hudební studio v prohlížeči nad **Web Audio API** – krokový sekvencer bicích se swingem, polyfonní syntezátor s rezonančním filtrem, ADSR a LFO, klavírní roll, delay a reverb. Všechny zvuky se syntetizují za běhu (žádné samply) a celý pattern se vejde do **odkazu**, takže se dá poslat dál.

**Živé demo: <https://neubauerlukas207-cell.github.io/web-synth/>**

![web-synth – sekvencer, klavírní roll, syntezátor a spektrum](docs/screenshot.png)

## Co umí

- **Sekvencer bicích** – 6 stop (kopák, virbl, tlesk, zavřený a otevřený hi-hat, tom), 16 kroků, akcenty (Shift+klik), swing 50–75 %, tempo 40–240 BPM. Zavřený hat utne otevřený jako na skutečné hi-hatce.
- **Polyfonní syntezátor** – 16 hlasů, každý se dvěma rozladěnými oscilátory (pila, obdélník, trojúhelník, sinus) → rezonanční dolní propust s vlastní obálkou → zesilovač s ADSR. Jedno LFO moduluje filtr nebo výšku (vibrato).
- **Klavírní roll** (2 oktávy × 16 kroků) a hraní z počítačové klávesnice nebo myší/dotykem na klávesách na obrazovce. Klávesy se mapují podle fyzické polohy (`KeyboardEvent.code`), takže fungují na QWERTY i české QWERTZ.
- **Efekty** – tempově synchronizovaný delay se zpětnou vazbou (1/16, 1/8, 1/8 s tečkou, 1/4) a reverb přes `ConvolverNode` s **generovanou impulsní odezvou**.
- **Vizualizace** – spektrum s logaritmickou osou a průběh vlny z `AnalyserNode` na canvasu.
- **Sdílení** – každá změna se hned propíše do `#p=…` v adrese; čtyři předvolby patternů a čtyři zvuků.

## Jak to funguje

```
               ┌──────────────── src/core (čistá logika, testy v Node) ────────────────┐
 UI (DOM) ──►  Store ──► Pattern ──► encodePattern ──► #p=… v URL
                           │
                           ▼
      setInterval 25 ms ► Scheduler ──► Transport ──► AudioEngine (rozhraní)
                         (lookahead)     bicí, noty          │
               └─────────────────────────────────────────────┼─────────────────────────┘
                                                             ▼
                                              src/audio/WebAudioEngine
   hlasy: 2× OscillatorNode → BiquadFilter (Q, obálka, LFO) → Gain (ADSR) ┐
   bicí: oscilátory se sweepem, filtrovaný šum                          ├► kompresor → AnalyserNode → výstup
   delay (DelayNode + zpětná vazba), reverb (ConvolverNode)             ┘
```

| Soubor | Co dělá |
|---|---|
| `core/scheduler.ts` | lookahead plánovač podle [A Tale of Two Clocks](https://web.dev/articles/audio-scheduling): časovač se budí každých 25 ms a naplánuje všechny kroky v příštích 100 ms s přesným časem zvukových hodin |
| `core/timing.ts` | délka kroku, swing, tempově synchronizovaný delay |
| `core/adsr.ts` | model obálky a z něj automatizace pro `AudioParam` |
| `core/pattern.ts`, `core/bits.ts` | datový model a binární kódování do URL |
| `core/transport.ts` | ke každému naplánovanému kroku spustí bicí a noty |
| `core/params.ts` | parametry 0–127 a jejich převod na Hz, sekundy, Q (lineárně nebo logaritmicky) |
| `core/impulse.ts`, `core/spectrum.ts` | impulsní odezva reverbu, logaritmická pásma spektra |
| `audio/webAudioEngine.ts` | jediné místo, které sahá na Web Audio API |
| `ui/*` | pohledy bez frameworku: mřížky, posuvníky generované z popisu parametrů, klávesy, canvas |

Několik rozhodnutí, která stojí za zmínku:

- **Audio za rozhraním.** Sekvencer mluví se zvukem jen přes `AudioEngine`. V testech ho nahradí falešné jádro, které si zapisuje volání, a ruční hodiny – plánovač i transport se tak testují v Node bez prohlížeče.
- **Swing na rastru.** Plánovač počítá čas na rovném rastru a swing přičítá až k výslednému času lichých kroků. Změna tempa za běhu proto platí od dalšího kroku bez skoku a délka taktu zůstává stejná.
- **Zaseknutý časovač.** Když je karta v pozadí, prohlížeč přiškrtí `setInterval` až na sekundu. Plánovač pak zmeškané kroky přeskočí a zůstane v rytmu, místo aby je všechny vystřelil naráz.
- **ADSR počítané předem.** Web Audio neumí spolehlivě „zmrazit“ rozběhnutou rampu (`cancelAndHoldAtTime` chybí ve Firefoxu). Nota ze sekvenceru má známou délku, takže se celá křivka – včetně releasu uprostřed attacku – spočítá dopředu z modelu obálky. Test ověřuje, že naplánované rampy v každém okamžiku sedí s modelem.
- **Parametry jako 0–127.** Spojité hodnoty se ukládají jako celá čísla (jako MIDI CC) a teprve audio vrstva je převádí na fyzikální jednotky. Kódování do URL je díky tomu bezeztrátové.

### Formát odkazu

Pattern se zapíše po bitech bez zarovnání a zakóduje do base64url:

```
verze 8 | tempo−40 8 | swing−50 5 | bicí 6×16×2 | oktáva rollu 3
počet not 9 | (krok 4, výška 5)* | syntezátor 80 | efekty 30 | výplň | CRC-8
```

Typický pattern má ~50–70 bajtů, tedy kolem 90 znaků v adrese. Dekodér nikdy nevyhodí výjimku: useknutý odkaz, převrácený bit (CRC-8), neznámá verze, hodnota mimo rozsah nebo nenulová výplň vrátí `null` a načte se výchozí pattern.

## Spuštění

Potřeba je Node.js 22.12+.

```bash
npm install
npm run dev          # vývojový server na http://localhost:5173/web-synth/
npm run build        # produkční build do dist/ (base /web-synth/ pro GitHub Pages)
```

Ovládání: mezerník = start/stop, `A S D F G H J K` = bílé klávesy, `W E T Z U` = černé, `Y`/`X` = oktáva dolů/nahoru (na QWERTY `Z`/`X`).

## Testy

```bash
npm test             # Vitest – 108 testů logiky
npm run e2e          # Playwright – 7 testů proti produkčnímu buildu
npm run lint         # ESLint (typescript-eslint, strict type-checked)
npm run typecheck
npm run screenshot   # obnoví docs/screenshot.png
```

- **Plánovač** – kroky bez mezer a duplicit v přesném rastru, každý naplánovaný dřív, než zazní, změna tempa za běhu, přeskočení zmeškaných kroků po zaseknutí časovače, stop/start.
- **Swing** – triolový feel při 2/3, posun jen lichých kroků, součet délek kroků = délka taktu.
- **ADSR** – úrovně v attacku, decayi a sustainu, release z poloviny attacku bez skoku a hlavně shoda naplánovaných ramp s modelem obálky pro noty různých délek.
- **Kódování do URL** – tam a zpět pro všechny předvolby a 200 náhodných patternů, krajní hodnoty, převrácení **každého** bitu odhalí CRC, useknuté odkazy, neznámá verze, hodnoty mimo rozsah se správným CRC, referenční hodnota CRC-8.
- **Transport** – bicí s hlasitostí podle akcentu ve správných časech, výška a délka not včetně swingu, změny patternu za běhu.
- **DSP** – útlum impulsní odezvy odpovídá RT60 (−60 dB), nekorelované stereo, rozdělení spektra do pásem, převody parametrů tam a zpět pro všech 128 hodnot.
- **E2E** – stránka se načte bez chyb v konzoli, kliknutí na krok změní URL a stejný odkaz v nové kartě obnoví pattern, play rozběhne ukazatel kroku a změny zvuku za běhu nevyhodí chybu, hraní z klávesnice, poškozený odkaz.

Že testy něco hlídají, jsem ověřil zanesenými chybami (špatný vzorec swingu, vypnuté přeskakování zmeškaných kroků, release ze špatné úrovně, vypnutá kontrola CRC nebo výplně) – pokaždé selhaly. Jednu skutečnou chybu testy našly hned: sousední pásma spektra se překrývala o jeden bin.

CI (GitHub Actions) spouští lint, typecheck, Vitest, build se smoke testem (assety pod `/web-synth/`), Playwright a po pushi do `main` nasadí build na GitHub Pages a ověří, že živé demo odpovídá.

## Omezení a další kroky

- Jeden takt (16 kroků) na pattern a noty v rollu dlouhé jeden krok – další krok by byly řetězení patternů a delší noty tažením.
- Plánovač běží na hlavním vlákně; při velké zátěži stránky by šlo časovač přesunout do Web Workeru (ten prohlížeč v pozadí neškrtí).
- Žádný export do WAV – šel by doplnit přes `OfflineAudioContext`, který vyrenderuje takt rychleji než v reálném čase.
- MIDI vstup (Web MIDI API) by šel napojit na stejné `noteOn`/`noteOff`.
