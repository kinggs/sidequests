# The email feed's end in Gmail

A small script in the person's own Google account. Every ten minutes it looks at new mail outside Promotions, Social and
Forums, keeps what looks financial, and sends the sender, subject, time, category and Gmail's own snippet of each to
`myMoneyIngest`. It can read mail and nothing else, and never opens a body. Why it is so: `ken-jou-geld/SPEC.md` §3.

**You may not need it.** Claude can bring the mail in itself, in a chat that has its own Gmail connector and My Money, with nothing more to
set up (`ken-jou-geld/SPEC.md` §3). This is for a feed that runs by itself all day. Having both is fine: an email that comes by both is stored once.

## Setting it up, once, on a laptop

The secret and the function come first: `ken-jou-geld/functions/README.md`.

1. Go to https://script.google.com, signed in to the account whose mail it is. **New project.** Name it "My Money".
2. Replace everything in `Code.gs` with [`Code.gs`](Code.gs) from here. Save.
3. **Project Settings** (the cog): tick **Show "appsscript.json" manifest file in editor**. Back in the editor, open
   `appsscript.json` and replace everything with [`appsscript.json`](appsscript.json) from here. Save.
4. **Project Settings**, **Script Properties**, **Add script property**: name `TOKEN`, value the token.
5. In the editor choose the function **setUp** above the code and press **Run**.
6. Google asks for permission, and first warns that it hasn't verified the app: it is your own, so go on (**Advanced**, then
   **Go to My Money**). It should ask for three things: to **view** your email messages and settings, to connect to an external
   service, and to run when you are not present. **If it asks to send, delete or manage mail, or for Drive or contacts, stop:**
   the manifest isn't the one here.
7. The log says "Set up", how many emails went, and that it looks again every ten minutes.

It worked if Today in the app has an **Email** row under "Statements and email" that says the script was last heard from. The first
look goes back fourteen days.

## Afterwards

- **To stop it:** run `stop`, or delete the project. To take its permission away: Google Account, Security, third-party access.
- **If it fails,** Google emails the account about a failing script, and Today says the feed is quiet after three hours. The
  script keeps its place and carries on from there.
- **What counts as financial changes on the server.** This is pasted again only if the script itself changes.
- Its tests play Google's part by hand: `node --test ken-jou-geld/gmail.test.mjs`.
