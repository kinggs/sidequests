// How a review of the person's money goes, handed to Claude by the connector itself, so nobody has to set up a Claude
// Project for it. The words are ../RITUAL.md, copied in as ritual.md by `npm test` and the deploy: one source.

import fs from "node:fs";
import { answer } from "./common.js";

// Read once, as the function starts: without the copy it can't be deployed at all, rather than fail in a session.
const RITUAL = fs.readFileSync(new URL("./ritual.md", import.meta.url), "utf8");
export const howToReview = async () => answer(RITUAL, { ritual: RITUAL });
