// Starts the reference server.
//   PORT          listening port (default 8080)
//   DEV_TOKENS    DEVELOPMENT ONLY. "token:userId:displayName[:admin],..." e.g.
//                 "dev-alice:u1:Alice,dev-admin:u2:Admin:admin"
//
// This is a reference, not a deployable service. It refuses to start when NODE_ENV is
// "production", and it never runs without DEV_TOKENS (every request gets 401).
// In your real backend, replace verifyToken with a check against your auth session, and
// replace MemoryStore with your database. Keep the same method names.
import { pathToFileURL } from "node:url";
import { createApp } from "./server.js";
import { MemoryStore } from "./store.js";

export function devTokenVerifier(spec = "") {
  const table = new Map();
  for (const entry of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const [token, userId, displayName, role] = entry.split(":");
    if (token && userId && displayName) {
      table.set(token, { userId, displayName, admin: role === "admin" });
    }
  }
  return async (token) => table.get(token) ?? null;
}

/** Throws when the reference server would run where it must not. */
export function assertReferenceAllowed(env) {
  if (env.NODE_ENV === "production") {
    throw new Error(
      "The reference server does not run in production. Implement docs/backend-contract.md in your backend instead.",
    );
  }
}

// Compare URLs, not strings: plain string comparison fails on paths with spaces or Windows drive letters.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assertReferenceAllowed(process.env);
  const port = Number(process.env.PORT ?? 8080);
  const verifyToken = devTokenVerifier(process.env.DEV_TOKENS);
  if (!process.env.DEV_TOKENS) {
    console.warn("DEV_TOKENS is not set: every request will get 401.");
  }
  const server = createApp({ store: new MemoryStore(), verifyToken });
  server.listen(port, () => {
    console.log(`MY-APP reference backend on :${port} (in-memory, development only)`);
  });
}
