// Whose token is this? (SPEC.md §9, Sign-in)
//
// The secret is a map from the SHA-256 of a token to a uid. Anything wrong, with the request or
// with the secret itself, is the same answer: null, nobody.

import { createHash, timingSafeEqual } from "node:crypto";
import { isSegment } from "./store.js";

const HASH = /^[0-9a-f]{64}$/;

export function readTokenMap(text){
  let map;
  try { map = JSON.parse(text); } catch { return []; }
  if (!map || typeof map !== "object" || Array.isArray(map)) return [];
  return Object.entries(map).filter(([hash, uid]) => HASH.test(hash) && isSegment(uid))
    .map(([hash, uid]) => ({ hash: Buffer.from(hash, "hex"), uid }));
}

export function whoIs(authorization, mapText){
  const token = /^Bearer +(\S+)$/i.exec(String(authorization || ""))?.[1];
  if (!token) return null;
  const got = createHash("sha256").update(token).digest();
  // Every entry is compared, found or not, so the time taken says nothing about the map.
  let uid = null;
  for (const entry of readTokenMap(mapText)) if (timingSafeEqual(got, entry.hash)) uid = entry.uid;
  return uid;
}
