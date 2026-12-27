# Carpet Tanks

**Couch multiplayer AR tank battles for family and friends, on your real floor.** Everyone looks through their own phone and sees the same tanks between the same sofa legs. It runs in the browser, there is nothing to install, and the phones talk to each other directly.

![Commandos rope down from a helicopter](media/commandos.jpg)

**[Play it here](https://www.3dpartdesign.com/carpet-tanks/)** on a phone with a camera (Android or iPhone). "Practice with bots" also works on a computer.

> **Safe to play:** no accounts, no tracking, and the game keeps no data about you. The camera picture is used only for AR on your own phone and is never recorded, saved or sent. [More about privacy](#privacy)

*A family project, built with AI. [Details below](#made-with-ai).*

## A family project

I grew up on Cannon Fodder, Scorched Tanks, Worms and North & South, when everyone played in one room. Carpet Tanks brings that back: 2 to 6 people around one real living-room floor, each with their own phone.

There is no online play with strangers, no chat and no shop. If you play it with your family or friends, tell me how it went.

## What’s in it

- **Your room is the battlefield.** Mark the corners, walk around once, and the game maps the floor and the objects standing on it. Tanks can’t drive through your coffee table.
- **Finds its place again.** Look away or walk around, then point the phone at the floor from any side: the game recognizes it by itself.
- **Raise the barrel, mind the wind.** Hold to lift the cannon, let go to shoot.
- **Airstrikes.** An atomic bomb with a shock wave along the floor, a napalm run, four commandos on a rope who hunt the tank you point at, or a rare stealth bomber that nobody sees coming.
- **Defense.** A smoke screen hides your tank. Hacking jams an enemy for 10 seconds: weapons offline, controls reversed, glitches all over the screen.
- **Not everything is deadly serious.** Paintball clusters stain the floor and the victim’s screen, and steel kegs ricochet off the sandbags and the furniture.
- **Couch multiplayer for 2 to 6**, with easy, normal or hard bots if somebody is late.

![Commandos attack a tank](media/attack.jpg)
![Atomic bomb](media/bomb.jpg)
![Paint stains and the banner plane](media/paint.jpg)
![Screens](media/screens.jpg)

*Pictures come from the game without a camera, where the arena lies on a carpet.*

## Set the stage first

The game works best when every point you mark sits on a real thing.

1. **Lay flat things at the corners.** Magazines, books or coasters with a bold pattern, 4 or more. Mark the arena’s corners on them.
2. **Stand a few things inside.** Shoes, boxes, toys, a mug. They become the obstacles. While mapping, drop a pin on a small thing and outline the base of a big one, such as a sofa or a table. Outline only where it touches the floor, not its top.
3. **Leave everything where it is** until the game is over. If something moves, map again.

A bare, shiny or one-color floor is hard for the camera. The more things on it, the steadier the arena. You can also print the [A4 marker](media/marker-A4.pdf) and lay it in the middle.

## Privacy

- **The game keeps no data about you.** No accounts, no cookies, no analytics, no outside ads or scripts.
- **The camera picture is used only for AR on your own phone.** It is never recorded, saved or sent.
- Players' phones talk directly to each other over an encrypted WebRTC link. They share only what the game needs: nicknames, moves and a map of the floor made of points and tiny grayscale floor swatches.
- One small PHP file on the website introduces the phones to each other. Nicknames and connection details pass through it encrypted. The key is in the host's QR code, after the `#` sign, a part of the address that browsers never send. So the website can't read them, and it deletes them once the phones are connected. How it works: [`src/seal.js`](src/seal.js).
- The website never gets any picture, not even of the floor.
- The host has to let every player in.
- The host's phone keeps its own map of the arena for the next battle. "Map a new one" clears it.
- If you host your own copy, you are responsible for its privacy notice. `web/privacy.html` is the author's own.
- The web server that delivers the page may keep ordinary access logs, like any website.

## Host it yourself

The camera needs an address that starts with **https**.

1. Download `carpet-tanks-v1.0.zip` from [Releases](https://github.com/3dpartdesign/games/releases) and unpack it.
2. Create a folder on your web hosting, for example `tanks`, and copy all the files there.
3. Open `https://your-domain/tanks/` on every phone.

The bundled `room.php` is gentle on small hosting: about 8 tiny requests a minute per battle and at most 100 open rooms.

With PHP on the hosting, one QR code on the host's phone lets everyone in. Without PHP the game still works, but the host and each guest have to scan each other's codes.

All phones must share the same Wi-Fi or one phone’s hotspot. After the first visit the page also opens without internet.

## Build

```
npm install
npm run build    # writes dist/
npm test         # game rules, no browser needed
```

| File | What it does |
| --- | --- |
| `src/vision.js`, `src/map.js` | Floor tracking and the shared floor map |
| `src/obstacles.js`, `src/arena.js` | Finding objects on the floor, arena shape and grid |
| `src/cutout.js` | Tanks hide behind real objects, but not behind the bare floor around them |
| `src/game.js`, `src/squad.js` | Rules, bots, commandos. The host’s phone runs them |
| `src/render.js`, `src/models.js`, `src/fx.js` | Drawing, models, smoke and explosions |
| `src/net.js` | Direct phone-to-phone link and QR codes |
| `src/seal.js`, `src/room.php` | Introducing the phones with messages the website can't read |
| `web/` | The landing page shown at the game's address |
| `src/studio.js` | The author’s card shown in the game |

## Who made this

I’m **Marcin Bartoszewski**, an industrial designer and CAD engineer from Lublin, Poland: 18 years in 3D, over 100 designs delivered to manufacturers in the UK, USA, Canada, Australia and the EU. I’m open to new projects:

- **Parts for production:** body kits, housings, reverse engineering from a 3D scan or a photo, files ready for printing or a mould.
- **AI automation that runs locally:** CAD, graphics and video pipelines on your own computers.
- **This game with your brand:** for trade fairs, company events and product launches.

**[3dpartdesign.com](https://www.3dpartdesign.com/?utm_source=github&utm_medium=readme)** · [info@3dpartdesign.com](mailto:info@3dpartdesign.com?subject=Hello%20from%20GitHub) · [LinkedIn](https://www.linkedin.com/in/marcin-bartoszewski) · [YouTube](https://www.youtube.com/@3dpartdesign)

## Made with AI

- **Idea, rules, design decisions and playtesting:** Marcin Bartoszewski.
- **Code, 3D models, textures, sounds, texts and the pictures on this page:** generated by **Claude Opus 5.6**, an AI model by Anthropic, following his instructions.
- **While you play, there is no AI model involved.** The bots follow simple written rules, and the camera picture is processed on the phone by ordinary image-tracking code. Nothing is sent to an AI service.

I say this openly in the spirit of the transparency rules of the EU AI Act (Regulation (EU) 2024/1689, Article 50). This is a disclosure, not a legal certificate.

## License

Play it, share it, change it and enjoy it with your family. Two rules:

1. **Nobody makes money on it.** Selling it, charging for it or using it in a business is not allowed.
2. **Keep the author’s name.** Every copy or modified version has to carry the license and its "Required Notice" lines.

The binding text is the [PolyForm Noncommercial License 1.0.0](LICENSE.md). This is a source-available license, not an open-source one, because it rules out commercial use. For anything commercial, [ask the author](mailto:info@3dpartdesign.com?subject=Carpet%20Tanks%20license).

By sending a pull request you agree that the author may also use your changes under other terms. Bundled libraries and fonts keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
