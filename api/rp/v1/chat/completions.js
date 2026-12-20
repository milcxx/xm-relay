import { handleProxy } from "../../../../lib/proxy.mjs";
import { nodeHandler } from "../../../../lib/adapter.mjs";
export const config = { maxDuration: 60 };
export default nodeHandler((req) => handleProxy(req, "/chat/completions"));
