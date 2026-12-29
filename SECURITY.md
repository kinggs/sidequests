# Security

## Reporting a vulnerability

Report it privately. On the repository, open the **Security** tab and choose **Report a
vulnerability** ([direct link](https://github.com/kinggs/sidequests/security/advisories/new)).
Do not open a public issue for it.

Say what you did, what happened, and which app it was in. Steps that reproduce it help most.

## What counts here

- A gap in the Firestore rules (`shared/firestore.rules`).
- Anything that lets one person read or change another person's data.
- Anything that lets an account do what only the one admin, Sessions Loyalty's staff or a
  Family Tree member may do.
- Anything in a page that runs another person's code.

A wrong score, a broken layout or a failed install is a bug, not a vulnerability. Open an
issue for those.

## What the apps trust

- The apps are static files on GitHub Pages. There is no server code. All access control is
  in the Firestore rules; the code in the page is not a security boundary.
- The Firebase web config in `shared/firebase-config.js` is public by design. It names the
  project and grants nothing on its own.
- Anyone signed in with Google uses every app but Family Tree, which is for members only. In
  Ken Jou Geld each account reaches only its own corner. An
  account reaches its own profile, friends and guests, and the records it is in. Sessions
  Loyalty staff see every card.
- The one admin (the `role: "owner"` document in `/members`, set by hand) reads every record
  in every app but Ken Jou Geld. Whoever runs the Firebase project can read any of its data in
  the console, which no rule can stop.
- The pages load the Firebase SDK from Google's CDN and trust it. The one other library, a QR
  code maker, is vendored in `shared/vendor/`. The design canvas in `shared/design/` loads
  React and Babel from unpkg, pinned by integrity hashes.
- `?mock` runs an app on practice data kept in that browser. It touches no real data.

What remains, by design: people in a record together see each other's names in it. Anyone
signed in can read a profile's name and photo by its id, and anyone holding a friend QR's
code can read whose it is until it expires. The rules cannot check arithmetic, such as a
rating or a points total; Rack It and Sessions Loyalty rebuild those from their records.

## What to expect

- One person maintains this project in spare time. A reply may be slow.
- There is no bounty.
- A fix is credited to the reporter, if the reporter wishes.
- Only the live build of `main`, at https://kinggs.github.io/sidequests/, is supported. There
  are no releases and no older versions.
