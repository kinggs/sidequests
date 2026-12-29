// Ken Jou Geld's connector: the one Cloud Function (SPEC.md §9, README.md here).
//
// This file only wires: the settings, the secret and the database. What it does with a request
// is in connector.js; what it may touch is in store.js.

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/https";
import { makeHandler } from "./connector.js";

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
