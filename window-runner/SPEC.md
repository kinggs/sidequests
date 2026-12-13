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
  (Am F C G), 47 bars, about a minute and a half. Two bars of intro (count-in on the second),
  45 bars of chart, then a final chord. The lead plays a note on every obstacle, so the music
  is the cue; the drums fill out as it goes.
- **The chart gets trickier** (Kenny, 2026-12-13: start slow, then more complex rhythms; repeat
  a tricky pattern two or three times, then something easier). One pattern a bar, on an eighth-
  note grid: it starts on the beat (1; 1 and 3; 1 3 4; four on the floor), then brings in, in
  turn, the dotted rhythm (1 . . & 3), the tresillo (3 + 3 + 2), a quick pair (1 & 3), 1 2 & 3 4,
  the tresillo with a pickup, an offbeat start (& 2 & 3 . 4), a gallop (1 & 2 . 3 & 4) and a
  syncopated one (1 2 & . & 4). Each tricky one plays two or three bars running, then an easier
  bar. Obstacles an eighth apart are a little crowd of people, so the quick hops go head to
  head. 151 obstacles.
- **Feedback** (Kenny, 2026-12-13: highlight the dopamine of getting it right, bring it down
  when you don't). He squashes down as he lands on each top, with a puff of dust. A Perfect
  flares the whole window bright, sends two rings of light out from his feet, throws a big
  burst of sparks and plays a two-note chime. A Good is one faint ring and a few grey sparks.
  A Good more than 90 ms off is a **Close one**: he stumbles, arms flailing, on a lower, scrappier
  hop, with a dull note. A miss dims everything, shakes the window and he tumbles. On a streak
  of 10 or more (×2 and up) he leaves a coral trail. Under reduced motion there's no flash or
  shake.
- **Judging:** each tap takes the nearest obstacle within 220 ms. Within 55 ms is Perfect
  (300), within 130 ms Good (100; past 90 ms a Close one), further is a miss (too early / too late). An obstacle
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
