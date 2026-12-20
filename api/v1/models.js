import { handleRelay } from "../../lib/relay.mjs";
import { nodeHandler } from "../../lib/adapter.mjs";
export default nodeHandler((req) => handleRelay(req, "/models"));
