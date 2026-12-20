import { handleApi } from "../../lib/core.mjs";
import { nodeHandler } from "../../lib/adapter.mjs";

function getId(req) {
  if (req.query && req.query.id) return String(req.query.id);
  const p = new URL(req.url, "https://x").pathname;
  const i = p.indexOf("/keys/");
  return i >= 0 ? decodeURIComponent(p.slice(i + "/keys/".length)) : "";
}

export default nodeHandler((req) => handleApi(req, "/keys/" + getId(req)));
