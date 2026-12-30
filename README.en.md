# Sebaq 🏎️

*[العربية](README.md)*

A multiplayer car racing game for PC: gamepads or keyboard, split screen for up to 4, and online with a room code.

The game starts in Arabic. Choose **🔤 English** in the menu; the choice is remembered.

## Play on Windows (easiest)
1. Download `Sebaq-win64.zip` from the [Releases page](https://github.com/xscorpion01/sebaq/releases/latest).
2. Unzip it and run `Sebaq/Sebaq.exe`.
3. If "Windows protected your PC" appears, click **More info**, then **Run anyway** (the app has no paid signature).

It opens full screen (F11 switches), and asks for the stronger graphics card if the computer has two.

Without downloading the app: open `dist/sebaq.html` in Chrome or Edge.

## Controls
| | Gamepad | Keyboard 1 | Keyboard 2 |
|---|---|---|---|
| Throttle / brake | RT / LT | W / S | ↑ / ↓ |
| Steering | left stick | A / D | ← / → |
| Handbrake | A | Space | Right Ctrl |
| **Rewind** (press and hold) | View ⧉ | Z | M |
| Camera (5, including cockpit) | Y | C | . |
| Back on the track | X | R | , |
| Look back | B | V | / |
| Pause | Start | Esc | |

## Racing line and rewind
- **The racing line** on the road: blue means full throttle, yellow is at the limit, red means brake. You can set it to braking zones only, or turn it off, in the menu.
- **Rewind** goes back up to 10 seconds. Alone against the computer the whole race goes back. In split screen or online only your car does, and the time keeps running. A lap with a rewind does not count as a record.

## Weather 🌧️
In the menu: **Track default** (rain in Cairo, the other tracks are clear), **Clear**, or **Rain** on any track. In the rain there is less grip, puddles make the car slide, and a lap is about 10% slower. Rain has its own records and its own ghost.

## Time trial (ghost car) 👻
Choose **Mode: Time trial (ghost)** in the menu and you are alone on the track (or with your friends in split screen). Your best lap (from the second lap on, without rewind) is saved as a see-through car for you to race, and your difference to it shows as you drive. Each track has its ghost, and rain has a separate one.

## Photo mode 📷
Pause the race (Start or Esc) and choose **📷 Photo mode**. It is not available online.

| | Gamepad | Keyboard / mouse |
|---|---|---|
| Orbit the car | left stick | drag, or WASD |
| Closer / farther | RT / LT | mouse wheel, or E / Q |
| Move the car in the frame | right stick | |
| Lens | LB / RB | V |
| Background blur | Y | C |
| Filter (Natural, Cinema, Black and white, Warm) | X | R |
| Take the photo | A | Enter |
| Back | B or Start | Esc |

Photos are PNG at 2560×1440 (more on a bigger screen). The desktop app saves them in **Pictures\Sebaq**; in a browser they go to your downloads.

## The menu
The players' cars are parked on the start line, the camera circles whoever is choosing, and the colour changes in front of you. All the buttons are listed under **❓ Controls**.

## Split screen
Connect up to 4 gamepads, and each player presses **A** on theirs. In the menu: LB/RB colour, X gearbox, Y traction control.
There is also a 4-track championship, slipstream, and catch-up help.

## Race screen
A round dial (revs, speed, gear, and the ABS and TCS lamps), your difference to your best lap as you drive (green is faster, red is slower), and the gap in seconds to the car ahead and the car behind.

## Replay 🎬
After a race press **Y** (or choose "Watch the replay") to see it through TV cameras: trackside, drone, helicopter and wheel cam.

| | Gamepad |
|---|---|
| Next camera | A |
| Next car | X |
| Faster / slower | RT / LT |
| Back to the results | B or Start |

## Tracks
- **Pyramids Circuit**: desert, palms and grandstands.
- **Coast Road**: the sea and the sun at sunset.
- **Cairo by Night**: rain, and wet asphalt reflecting the city lights.
- **Luxor Sunrise**: the avenue of sphinxes, the temple gate, the columns of Karnak, obelisks, the Nile with sailing boats, and hot-air balloons.

## Sound
A V8 engine generated while you play (it follows revs and throttle, and pops when you lift off), the cars around you from their own side, tyre squeal, wind, rain and the crowd. With Xbox gamepads on Windows the triggers themselves vibrate when the brakes lock or the wheels spin.

## Graphics
| Level | What you get |
|---|---|
| Low | No shadows or effects. For weak computers |
| Medium | Shadows, glow, rain, the detailed car |
| High (default) | Also corner shading (AO), wet-road reflections, a bigger crowd |
| Ultra | Also sun rays, finer shadows, higher resolution |

If there is lag: turn on the FPS counter in the menu, and lower the level to Medium or Low.

## Development
    npm install
    npm run build     # builds dist/sebaq.html
    npm test          # physics and computer drivers, timing, replay, ghost
    npm run exe       # builds release/win64/Sebaq-win64.zip

Browser tests (need Chrome): `node test/features.mjs`, `play.mjs`, `split.mjs`, `online.mjs`, `english.mjs`, `audio.mjs` and `extras.mjs`.

| File | What is in it |
|---|---|
| src/car.js | Physics: 4 wheels, combined slip, weight transfer, differential, ABS |
| src/tracks.js | Track shapes |
| src/world.js | Scenery |
| src/luxor.js, src/sky.js | The Luxor track and the sunrise sky |
| src/line.js | Racing line |
| src/weather.js | Rain and puddles |
| src/ghost.js, src/ghostcar.js | The ghost car |
| src/rewind.js | Rewind |
| src/replay.js | Replay recording and cameras |
| src/hud.js, src/timing.js | Race screen and time gaps |
| src/lang.js | Arabic / English |
| src/audio.js | All the sounds |
| src/post.js | Cinematic effects |
| src/reflect.js | Wet-road reflections |
| src/carmodel.js | The car |
| src/effects.js | Smoke, dust, sparks and lights |
| src/net.js | Online play (PeerJS) |
| src/main.js | Menus and the race |
| desktop/ | The desktop app shell (Electron) |

## Credits
Car: Khronos CarConcept (CC BY 4.0). The Pyramids, coast and Cairo skies are from Poly Haven (CC0). Details in `src/assets/CREDITS.md` and `src/assets/car/CREDITS.md`. All other scenery and sounds are generated by the code.
