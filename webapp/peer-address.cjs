/**
 * Preloaded into the server process: `node -r ./peer-address.cjs server.js`.
 *
 * Writes the TCP peer's address into `x-geberit-peer` on every request,
 * overwriting anything a client sent under that name. Next does not expose the
 * socket address to the application, and the one place it writes it —
 * `x-forwarded-for` — it writes only when the client has not sent that header
 * already, so a client could choose its own address. A security review found
 * the login limiter bypassable by rotating `X-Real-IP`, and every caller
 * without one sharing a single bucket — ten wrong passwords from anyone locked
 * the owner out (see src/lib/rate-limit.ts).
 */
"use strict";
// A preload is CommonJS by nature: it runs before any module system is set up.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const http = require("node:http");

const HEADER = "x-geberit-peer";
const emit = http.Server.prototype.emit;

http.Server.prototype.emit = function (event, req, ...rest) {
  if (event === "request" && req && req.headers) {
    req.headers[HEADER] = (req.socket && req.socket.remoteAddress) || "";
  }
  return emit.call(this, event, req, ...rest);
};

globalThis.__geberitPeerAddress = true;
