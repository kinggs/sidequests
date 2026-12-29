// Ken Jou Geld's two Cloud Functions (SPEC.md §3 and §9, README.md here): myMoney, the connector to
// Claude, and myMoneyIngest, the email feed's way in.
//
// This file only wires: the settings, the secrets and the database. What each does with a request
// is in connector.js and ingest.js; what each may touch is in store.js.

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/https";
import { makeHandler } from "./connector.js";
import { makeIngest } from "./ingest.js";

// { "<sha256 of a token, in hex>": "<uid>" }. The function never holds a token.
const tokens = defineSecret("KJG_TOKENS");

// `preferRest` might shorten a cold start, but it can't run against the emulator (it insists on real
// credentials), and what is tested should be what runs. Measure on the deployed function first.
const db = getFirestore(initializeApp());

export const myMoney = onRequest({
  region: "africa-south1",   // beside the database
  maxInstances: 2,           // one person's connector: a ceiling on cost, not a target
  memory: "512MiB",          // the queue and the rules look at every line there is
  timeoutSeconds: 60,
  invoker: "public",         // Claude's servers can't sign in to Google: the token is the gate
  cors: false,               // no page calls this
  secrets: [tokens]
}, makeHandler({ db, tokenMap: () => tokens.value() }));

// A secret of its own, in the same shape: neither token opens the other's door. Named here as text and not
// with defineSecret, which would make every deploy, the connector's alone too, wait until it exists.
export const myMoneyIngest = onRequest({
  region: "africa-south1",
  maxInstances: 2,
  memory: "256MiB",
  timeoutSeconds: 60,
  invoker: "public",         // a script in Gmail can't sign in either: the token is the gate
  cors: false,
  secrets: ["KJG_INGEST_TOKENS"]
}, makeIngest({ db, tokenMap: () => process.env.KJG_INGEST_TOKENS }));
