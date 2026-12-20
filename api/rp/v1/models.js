import { handleProxy } from "../../../lib/proxy.mjs";
import { nodeHandler } from "../../../lib/adapter.mjs";
export default nodeHandler((req) => handleProxy(req, "/models"));
