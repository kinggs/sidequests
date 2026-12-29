// The email feed's way in (SPEC.md §3): one request from the script in a person's own Google account,
// one answer. What it does with the emails is in emails.js, which Claude's own way in shares; it answers with
// what to look for next and nothing else. Its token is one of its own and opens nothing else:
// this file is handed inboxFor and never storeFor, and the connector's token is not in its map.

import * as logger from "firebase-functions/logger";
import { whoIs } from "./auth.js";
import { AT_MOST, takeIn } from "./emails.js";
import { inboxFor } from "./store.js";

const BODY = 200000;                       // bytes in one request
// What the script may say went wrong. Its own words are never stored: they could hold an email's.
const TROUBLE = { gmail: "Gmail could not be searched.", server: "An email could not be handed over." };

export function makeIngest({ db, tokenMap }){
  return async function handle(req, res){
    const end = (status, body, headers = {}) => {
      res.statusCode = status;
      for (const [k, v] of Object.entries({ ...(body && { "content-type": "application/json" }), ...headers })) res.setHeader(k, v);
      res.end(body ? JSON.stringify(body) : undefined);
    };
    try {
      const uid = whoIs(req.headers.authorization, tokenMap());
      if (!uid) return end(401, { error: "unauthorized" });
      if (req.method !== "POST") return end(405, null, { allow: "POST" });
      const { body } = req, good = body && typeof body === "object" && !Array.isArray(body) && Object.keys(body).every(k => ["emails", "error"].includes(k))
        && Array.isArray(body.emails) && body.emails.length <= AT_MOST && (body.error === undefined || Object.hasOwn(TROUBLE, body.error)) && (req.rawBody?.length ?? 0) <= BODY;
      if (!good) return end(400, { error: "bad request" });
      const now = Date.now(), error = body.error ? TROUBLE[body.error] : "";
      const { filter, unread } = await takeIn(inboxFor(db, uid), body.emails, now, "script", () => error ? { error } : { via: "script", reached: now });
      if (unread) logger.warn("emails left out", { count: unread });
      return end(200, { filter });
    } catch (e){
      // The kind of error only, as in connector.js.
      logger.error("ingest failed", { name: e?.name, code: e?.code });
      if (!res.headersSent) end(500, { error: "internal" }); else res.end();
    }
  };
}
