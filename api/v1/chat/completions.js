import { handleRelay } from "../../../lib/relay.mjs";
import { nodeHandler } from "../../../lib/adapter.mjs";

export const config = { maxDuration: 60 };

export default nodeHandler((req) => handleRelay(req, "/chat/completions"));
