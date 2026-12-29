# Carpet Horses

**Your own little horse on your real floor.** A sweet race around your furniture, where the best looked after horse has the best chance. An AR game for one, or for 2 to 6 family members and friends in one room. It runs in the phone browser and there is nothing to install.

![Riders jump over colorful poles](media/ride.jpg)

**[Play it here](https://www.3dpartdesign.com/carpet-horses/)** on a phone with a camera (Android or iPhone). "Play without a camera" also works on a computer.

> **Safe to play:** no accounts, no tracking, no chat, no shop. The camera picture is used only for AR on your own phone and is never recorded, saved or sent. [More about privacy](#privacy)

*A family project, built with AI. [Details below](#made-with-ai).*

## What’s in it

- **Dress up.** Brown, black, white, or white with black patches. Six mane colors, plaits, bows, flowers, a unicorn horn. Riders are girls or boys in eight outfit colors.
- **A real race.** 13 laps (or 5, 9, 20), with places, lap counter and times. The first to win 3 races gets the cup.
- **You ride, with one thumb.** On its own the horse only walks. Push the stick a little and it trots, all the way and it gallops. It follows the path, you choose the side. Along the edge it slows down.
- **Jumps with skill.** Press on the yellow, hold for a longer jump, let go over the green. Too short or too long knocks the poles, much too long throws you off into the daisies. For small children the horse can help with steering and jumping.
- **Every horse has a character.** Black is wild and fast, but gets upset easily. White is gentle, slow and steady. Patches has its own mind. Brown is a cheerful foodie.
- **Plan your stops.** The stable button takes you straight there. Only whole laps count, and you start at the line again. The strength bar is food and water: about five laps if you ride carefully and leave the poles up, about three with a few mistakes. When it is empty, your horse can’t gallop. A hungry or nervous horse is slower, harder to jump and easily scared by a barking dog.
- **The stable.** Get off, fetch hay, water or a treat from the stand and carry it to your horse, cuddle it, brush it. There is one of everything, it grows back after a few seconds, and whoever is first takes it. Leave with everything done and the horse runs fresh. Leave early and it sulks.
- **Breath.** Galloping empties a bar, trotting, walking and clean jumps fill it. An empty horse trots until it feels better. Nothing worse happens.
- **Faster, if you like.** One tap is a short burst that costs breath. Spur on a tired horse and it stops listening, and the next time it may throw you off. After three times it wants a cuddle in the stable first.
- **Throw a treat.** Little wooden crates on the track fill your pocket. An apple or a carrot thrown to a rival stops its horse to eat, unless it already had too many of those.
- **It remembers.** Good care makes a horse calmer over time, spurring it on when it is tired more nervous. Its favorites go into a diary.
- **Horses worth a closer look.** Soft coats with hair and shine, manes and tails that swing, quilted saddle pads. The magnifier shows your rider and horse close up, and you can turn it off.
- **Right behind your horse.** Without a camera you ride close up, and one button shows the whole meadow.
- **Finds its place again.** Look away or walk around, then point the phone at the floor from any side: the game recognizes it by itself.
- **Never lost.** Arrows on the ground lead you through every crossing, and when you stand still a small arrow shows which rider is yours. Hold the phone upright or sideways, the buttons rearrange.
- **Draw the track.** Tap points on the floor or draw with your finger: an 8, a heart, any closed shape. It bends around your real things, and the stable finds a free place beside it.

![Characters, a stop at the stable, the diary and the results](media/character.jpg)
![Cuddling the horse in the stable](media/care.jpg)
![A treat for another horse](media/share.jpg)
![A dog barks and a horse gets a fright](media/pals.jpg)
![Screens](media/screens.jpg)

*Pictures come from the game without a camera. The last two phone screens in the bottom picture show AR on a computer-made test floor.*

## Make a meadow

1. **Lay flat things at the corners.** Books, magazines or coasters with a bold pattern, 4 or more. Tap the meadow’s corners on them.
2. **Stand a few toys inside.** They become obstacles that the track goes around. Tap a small thing once, outline a big one where it touches the floor.
3. **Walk around once.** The game shows you where.
4. **Lay out the track** and start the race. Leave everything where it is until you finish.

A bare, shiny or one-color floor is hard for the camera. The more things on it, the steadier the meadow. You can also print the [A4 marker](media/marker-A4.pdf) and lay it in the middle.

Players walk while looking at a phone, so move sharp and breakable things away first.

## Privacy

- **The game sends no data about you to anyone.** No accounts, no cookies, no analytics, no outside ads or scripts.
- **The camera picture is used only for AR on your own phone.** It is never recorded, saved or sent.
- Your horses, what you found out about them, the two names and the host’s last meadow are remembered only in your own browser.
- Players' phones talk directly to each other over an encrypted WebRTC link. They share only what the game needs: names, looks, moves and a map of the floor made of points and tiny grayscale floor swatches.
- One small PHP file on the website introduces the phones to each other. Names and connection details pass through it encrypted. The key is in the host's QR code, after the `#` sign, a part of the address that browsers never send. So the website can't read them, and it deletes them once the phones are connected. How it works: [`src/seal.js`](src/seal.js).
- The host has to let every player in.
- If you host your own copy, you are responsible for its privacy notice. `web/privacy.html` is the author's own.
- The web server that delivers the page may keep ordinary access logs, like any website.

## Host it yourself

The camera needs an address that starts with **https**.

1. Download `carpet-horses-v1.0.zip` from [Releases](https://github.com/3dpartdesign/games/releases) and unpack it.
2. Create a folder on your web hosting, for example `horses`, and copy all the files there.
3. Open `https://your-domain/horses/` on every phone.

With PHP on the hosting, one QR code on the host's phone lets everyone in. Without PHP the game still works, but the host and each guest have to scan each other's codes. All phones must share the same Wi-Fi or one phone’s hotspot. After the first visit the page also opens without internet.

## Build

```
npm install
npm run build    # writes dist/
npm test         # game rules, no browser needed
npm run sculpt   # only after changing a shape in tools/sculpt.mjs
```

| File | What it does |
| --- | --- |
| `tools/sculpt.mjs` | Sculpts the horses, riders, dogs and cats out of soft blobs |
| `src/creatures.js`, `src/shapes.js`, `src/look.js` | Colors, bones and movement: walk, gallop, jump, eating, petting |
| `src/track.js` | The track: fits any closed shape between the obstacles |
| `src/stable.js` | Finds a place for the stable and the way in and out |
| `src/mind.js` | Temperaments, likes, wishes and levels of trust |
| `src/game.js` | Rules and computer riders. The host’s phone runs them |
| `src/render.js`, `src/props.js`, `src/fx.js`, `src/audio.js` | Drawing, jumps and flowers, hearts, sounds |
| `src/vision.js`, `src/map.js`, `src/obstacles.js`, `src/cutout.js` | Floor tracking, the shared floor map, finding real objects and hiding horses behind them |
| `src/net.js`, `src/seal.js`, `src/room.php` | Direct phone-to-phone link, QR codes, introducing the phones |
| `web/` | The landing page shown at the game's address |

The AR and networking parts come from its sister game, [Carpet Tanks](../carpet-tanks/).

## Who made this

I’m **Marcin Bartoszewski**, an industrial designer and CAD engineer from Lublin, Poland: 18 years in 3D, over 100 designs delivered to manufacturers in the UK, USA, Canada, Australia and the EU. I’m open to new projects:

- **Parts for production:** body kits, housings, reverse engineering from a 3D scan or a photo, files ready for printing or a mould.
- **AI automation that runs locally:** CAD, graphics and video pipelines on your own computers.
- **This game with your brand:** for riding schools, fairs and family events.

**[3dpartdesign.com](https://www.3dpartdesign.com/?utm_source=github&utm_medium=readme)** · [info@3dpartdesign.com](mailto:info@3dpartdesign.com?subject=Hello%20from%20GitHub) · [LinkedIn](https://www.linkedin.com/in/marcin-bartoszewski) · [YouTube](https://www.youtube.com/@3dpartdesign)

## Made with AI

- **Idea, rules and design decisions:** Marcin Bartoszewski and family.
- **Code, 3D models, textures, sounds, texts and the pictures on this page:** generated by **Claude Opus 5.6**, an AI model by Anthropic, following their instructions.
- **While you play, there is no AI model involved.** Computer riders follow simple written rules, and the camera picture is processed on the phone by ordinary image-tracking code. Nothing is sent to an AI service.

I say this openly in the spirit of the transparency rules of the EU AI Act (Regulation (EU) 2024/1689, Article 50). This is a disclosure, not a legal certificate.

## License

Play it, share it, change it and enjoy it with your family. Two rules:

1. **Nobody makes money on it.** Selling it, charging for it or using it in a business is not allowed.
2. **Keep the author’s name.** Every copy or modified version has to carry the license and its "Required Notice" lines.

The binding text is the [PolyForm Noncommercial License 1.0.0](LICENSE.md). This is a source-available license, not an open-source one, because it rules out commercial use. For anything commercial, [ask the author](mailto:info@3dpartdesign.com?subject=Carpet%20Horses%20license).

By sending a pull request you agree that the author may also use your changes under other terms. Bundled libraries and fonts keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
