import { handleApi } from "../../lib/core.mjs";
import { nodeHandler } from "../../lib/adapter.mjs";
export default nodeHandler((req) => handleApi(req, "/auth/send-code"));
