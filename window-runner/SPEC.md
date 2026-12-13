# Window Runner — spec

## Purpose

A small rhythm game for phones, to learn whether simple tap controls and audio timing feel
right on a phone. The look is 8-bit: you're looking out of a car window as it drives, and an
imaginary runner keeps pace with the car on the roadside, jumping off poles, trees and people
in time with the music.

Kenny's brief (2026-12-13), in short: "a simple rhythm game optimised for mobile… almost
8-bitty… the framing is like a car window and you drive past… an imaginary man running to the
side, jumping off poles and/or people and/or trees… simple tap, almost like Flappy Bird…
just to prove the concept and the execution of it."

## Who uses it

Kenny and anyone signed in. Anyone can play signed out; signing in keeps your runs.

## Screens

- **Home**: your best score, a one-line how-to, **Start run**, the **Tap timing** nudge
  (−10 / +10 ms) and **Recent runs** (`⋯` → hold to delete).
- **Play** (full screen, the screen held awake): a low-res canvas drawn as a car's left-hand
  side window (scenery moves right to left): banded dusk sky, a striped sun, parallax
  mountains, hills and a line of trees and houses, the verge, posts and tarmac rushing past.
  The runner runs on the verge with his legs on the half beat. Score at the top; the call
  (Perfect / Good / Miss, with how many ms early or late) and the streak on the door panel;
  the window sill fills as the song plays. **Stop** is behind a hold.
- **Run complete** (`.done`): score, Perfect / Good / Miss, accuracy, best streak, your average
  timing ("you tapped 34 ms late"), and a button to set Tap timing from it.

## The game

- **One control:** a tap anywhere on the play screen jumps (on `pointerdown`, not `pointerup`:
  in a rhythm game the moment the finger lands is the moment that counts). A jump can start in
  mid-air, Flappy-style. A tap with no obstacle near is a small hop.
- **He lands on top of things** (Kenny, 2026-12-13: on top of them, not in front of them) **and
  hops from one to the next** (Kenny, same day: object to object, not ground to object). A hit
  kicks him off the top he's crouched on (a crossbar, a treetop, a person's head) with a spark,
  and he arcs through the air to the top of the next obstacle, landing just before its beat and
  crouching there for the next tap. Longer gaps make higher, floatier arcs. He's only on the
  verge at the start, after a miss (he loses his footing and tumbles down) and after the last
  obstacle: from there a hit springs him straight up onto the next top. A tap with nothing near
  is a small hop on the verge, and does nothing up on a top.
- **The song** is made in the page with Web Audio: a chiptune at 120 BPM in A minor
  (Am F C G), 31 bars, about a minute. Intro (2 bars, count-in on the last), then obstacles
  every bar (8 bars), every half bar (8), three a bar (8), every bar again (4), and a final
  chord. The lead plays a note on every obstacle beat, so the music is the cue. 52 obstacles.
- **Judging:** each tap takes the nearest obstacle within 220 ms. Within 55 ms is Perfect
  (300), within 130 ms Good (100), further is a miss (too early / too late). An obstacle
  nobody tapped for is a miss and the runner tumbles. Points × 1 to × 4 by streak (+1 every 10).
- **Timing** runs on the audio clock (`AudioContext.currentTime`, smoothed), corrected by the
  browser's reported output latency, and each tap is dated from its event timestamp. The Tap
  timing nudge shifts judging for this phone's own delay; it is kept in `localStorage` because
  it belongs to the device, not to the player.

## Data

`sidequests/window-runner/runs/<id>`, on the open rule (one line in `openApps()`):

```
{ at, score, perfect, good, miss, total, bestCombo, offsetMs, nudge, version,
  players: [you], names, uids, by }
```

Export / Import as JSON in the account sheet.

## Decisions (assumed, easy to reverse)

- Music is generated in the page, not a downloaded track: no licence question, offline, and the
  chart is exact. A real track would need its beat times written by hand.
- The window is the left-hand side, so the car drives left to right on screen.
- Signed-out play is allowed; only saving needs an account.
- Missing an obstacle never ends the run: the song always plays out, so every run gives a full
  timing read.

## Out of scope (for now)

More than one song, a song picker, difficulty levels, hold or double-tap notes, leaderboards
across players, playing several phones together.
