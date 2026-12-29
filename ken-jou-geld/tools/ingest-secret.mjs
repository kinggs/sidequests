// Makes the email feed's token, and the secret that maps its hash to the maintainer's uid
// (functions/README.md). Run by the maintainer, once:  node ken-jou-geld/tools/ingest-secret.mjs
//
// The token goes to ~/.config/my-money/ingest-token, readable by its owner only, and is used again if it is
// there already. Prints counts and yes or no only: never the token, the hash, the uid or an email.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const fb = (...args) => execFileSync("mise", ["x", "npm:firebase-tools@15.38.0", "--", "firebase", "--project", "kennys-sidequests", "--non-interactive", ...args],
  { cwd: REPO, stdio: ["ignore", "pipe", "pipe"], timeout: 100000 }).toString();
const tmp = fs.mkdtempSync(path.join(process.env.XDG_RUNTIME_DIR || os.tmpdir(), "my-money-"));   // mode 700, and in memory
const users = path.join(tmp, "users.json"), map = path.join(tmp, "map.json");
let step = "finding the account";
try {
  const email = execFileSync("git", ["config", "user.email"], { cwd: REPO }).toString().trim().toLowerCase();
  fb("auth:export", users, "--format=json");
  const all = JSON.parse(fs.readFileSync(users, "utf8")).users;
  const mine = all.filter(u => [u.email, ...(u.providerUserInfo || []).map(p => p.email)].some(e => String(e || "").toLowerCase() === email));
  console.log("accounts in the project:", all.length, "| matching the git user:", mine.length);
  if (mine.length !== 1) throw new Error("not exactly one account");

  step = "saving the token";
  const dir = path.join(os.homedir(), ".config/my-money"), file = path.join(dir, "ingest-token");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(file)) fs.writeFileSync(file, randomBytes(32).toString("hex") + "\n", { mode: 0o600, flag: "wx" });
  const token = fs.readFileSync(file, "utf8").trim(), right = /^[0-9a-f]{64}$/.test(token);
  console.log("token file mode:", (fs.statSync(file).mode & 0o777).toString(8), "| length right:", right);
  if (!right) throw new Error("the token file holds something else");
  const other = path.join(dir, "token");
  if (fs.existsSync(other) && fs.readFileSync(other, "utf8").trim() === token) throw new Error("it is the connector's token, and the two must differ");

  step = "setting the secret";
  fs.writeFileSync(map, JSON.stringify({ [createHash("sha256").update(token).digest("hex")]: mine[0].localId }), { mode: 0o600 });
  fb("functions:secrets:set", "KJG_INGEST_TOKENS", "--data-file", map);
  console.log("secret set: yes");
} catch (e) {
  // The CLI's own words could hold what is never printed, so only the step and the kind.
  console.log("failed while", step, "|", e.status ?? e.code ?? e.message);
  process.exitCode = 1;
} finally {
  for (const f of [users, map]) if (fs.existsSync(f)) fs.unlinkSync(f);
  fs.rmdirSync(tmp);
  console.log("temporary files gone:", !fs.existsSync(tmp));
}
