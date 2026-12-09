# 🌲🌙 One Night In The Forest

A cosy first-person 3D camping game for learning **forest vocabulary**. Pupils arrive at golden hour, choose a campsite, pitch a tent, gather firewood, light a campfire, cook dinner, look at the stars, sleep under the trees and pack up in the morning — with a friendly narrator guiding every step.

**▶️ Play:** https://dandsjh-ux.github.io/onenightintheforest/

Works in any modern browser on phones, tablets, Chromebooks and computers. No installs, no log-in.

## Two levels

| | Year 3 · Forest Explorer | Year 7 · Forest Ranger |
|---|---|---|
| Narration | Short, simple sentences, slower voice | Richer description and vocabulary |
| Questions | Options are read aloud | Question read aloud, pupils read the options |
| Minigames | More forgiving timing | Tighter timing |

Every line is narrated (HeyGen voices) and captioned. **Vocabulary words light up in gold** in the captions and are collected in the 📖 Journal with an emoji and a child-friendly definition. Tap a caption to hear it again.

## What pupils do

- **Choose a campsite** (flat, dry and safe — not by the stream or under a dead tree)
- **Pitch the tent:** clear the ground, groundsheet, poles, pegs, guy ropes, sleeping bag
- **Gather fuel:** tinder, kindling, and chop logs (timing minigame)
- **Light the fire** in the right order, strike the fire steel and blow on the embers
- **Fetch water** from the stream and hang the kettle
- **Cook** sausages, fish or mushrooms until golden (not raw, not burnt!)
- **Night:** toast marshmallows, join the stars of the Plough (Year 7 also finds Polaris), find the owl, put out the fire safely
- **Morning:** breakfast, leave no trace, pack the tent

Side activities earn ⭐ stars: **fishing** at the stream, **foraging** berries, nuts, mushrooms, pine cones, acorns and feathers in the forest (and learning to leave the poisonous toadstool alone), and **spotting animals** (deer, rabbits, squirrels, a fox). Stars buy **camp upgrades** at the camp board — each one needs a correct vocabulary answer: lantern, log bench, bunting, a bigger dome tent, chairs and rug, fairy lights, a hammock and finally a cosy bell tent.

**Bigfoot 👣:** in the evening the narrator hears knocking in the trees and points out a mysterious creature. Bigfoot lurks between the trees and is hard to spot: tap it to earn stars and 🪙 gold coins, and it runs off leaving a trail. Pupils photograph its giant footprints (old trails are hidden around the forest too) for more coins. It might even walk past the tent while everyone sleeps…

**Rare treasures ✨:** seven rare finds sparkle purple near the edge of the map: a shed antler, an ammonite fossil, a flint arrowhead, a quartz crystal, a four-leaf clover, an old bird's nest and a snake skin. Each is worth 3 coins. Coins can be swapped for stars at the camp board (1 🪙 = 5 ⭐).

**Poisonous plants ☠️:** death caps, deadly nightshade, yew berries, foxgloves and fly agaric toadstools grow among the edible berries and nuts. The narrator warns pupils when they first get close. The first time they find each kind of berry, nut or mushroom, they must decide: *safe to eat* or *poisonous?* Choosing to eat a poisonous one gives a tummy ache (less food and slow walking for a while) and a warning from the narrator.

**Hunger:** the food bar slowly drops. When it is low, pupils walk slower and feel sleepy, so they need to eat from their backpack or cook something.

## Controls

**Touch screens** — the whole screen is the controller:
- 👈 Put a thumb **anywhere on the left side** and slide to walk (the joystick appears under your thumb)
- 👉 **Drag anywhere on the right side** to look around
- 👆 **Tap** things to use them, or **tap the ground** to walk there
- The big round button uses whatever is nearby

**Keyboard and mouse:** W A S D / arrow keys to walk, drag to look, click things (or press E / Space), Esc to pause.

Follow the **glowing light** to find the next job. The 🎯 line at the top always says what to do next.

## Teacher notes

- A full playthrough takes about **35–50 minutes**. There is no save, so plan for one session.
- Headphones are best (forest ambience, stream, campfire crackle and footsteps).
- **Graphics** are chosen automatically for the device. If it feels slow, open ⏸️ Pause → Graphics → *low*.
- Wandering too far into the forest gently turns pupils back to camp.
- At the end, pupils see a certificate with their stars, words learned, fish caught and nature finds.

### Handy links

- Start a level directly: `?level=y3` or `?level=y7`
- Force graphics quality: `?q=low`, `?q=medium` or `?q=high`
- Mute narration and sounds: `?mute=1`

### For testing

- `?skip=pitch|wood|dusk|dinner|night|sleep|morning` jumps to a chapter
- `?speed=4` makes time and narration run faster (captions only)
- `?fps=1` shows the frame rate

## How it's built

- [three.js](https://threejs.org/) (r160), plain ES modules, no build step — hosted on GitHub Pages
- Low-poly models made in code, instanced and chunked for weak Android phones; fixed light count, adaptive resolution, three quality presets
- Day–night cycle from 5:30 pm golden hour to the next morning (sun, moon, stars, fog, fireflies)
- Web Audio: seamless forest ambience loop, procedural crickets / stream / fire, synthesised sound effects, narration queue with captions
- Narration generated with HeyGen voices via OpenRouter from [`data/lines.json`](data/lines.json) by [`src/gen-narration.mjs`](src/gen-narration.mjs) (needs `OPENROUTER_API_KEY`; only missing clips are generated)

```
index.html          page, styles and HUD
js/main.js          renderer, quality presets, title screen, main loop
js/game.js          story chapters, tasks, hunger, stars, upgrades, foraging, animals
js/minigames.js     chopping, fishing, fire lighting, cooking, stargazing
js/world.js         terrain, stream, forest, camp, particles, objective beacon
js/models.js        low-poly models
js/sky.js           sky dome, sun, moon, stars, time-of-day colours
js/audio.js         ambience, narration, sound effects
js/input.js         touch / mouse / keyboard controls
js/player.js        first-person movement and collisions
js/ui.js            captions, cards, backpack, journal, board, certificate
data/lines.json     all narration, questions and glossary for both levels
audio/              forest ambience loop and narration clips
```
