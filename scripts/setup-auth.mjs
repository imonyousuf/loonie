// Gives a Convex deployment the keys sign-in needs, once. Safe to run again: it does nothing if they exist.
//   node scripts/setup-auth.mjs            your dev deployment
//   node scripts/setup-auth.mjs --prod     production (needs CONVEX_DEPLOY_KEY, as on Vercel)
// The keys are generated here and sent straight to Convex. They are never printed.
import { execFileSync } from "node:child_process";
import { exportJWK, exportPKCS8, generateKeyPair } from "jose";

// with a deploy key (as on Vercel) the key itself picks the deployment; otherwise --prod does
const wantProd = process.argv.includes("--prod");
const prod = wantProd && !process.env.CONVEX_DEPLOY_KEY ? ["--prod"] : [];
const convex = (args, opts = {}) => execFileSync("npx", ["convex", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });
const has = (name) => {
  try { return convex(["env", "get", name, ...prod]).trim().length > 0; } catch { return false; }
};

if (has("JWT_PRIVATE_KEY") && has("JWKS")) {
  console.log("Sign-in keys are already set.");
} else {
  const keys = await generateKeyPair("RS256", { extractable: true });
  const privateKey = (await exportPKCS8(keys.privateKey)).trimEnd().replace(/\n/g, " ");
  const jwks = JSON.stringify({ keys: [{ use: "sig", ...(await exportJWK(keys.publicKey)) }] });
  convex(["env", "set", ...prod, "--", "JWT_PRIVATE_KEY", privateKey]);
  convex(["env", "set", ...prod, "--", "JWKS", jwks]);
  console.log("Sign-in keys created and saved to Convex.");
}

// where the site lives, for sign-in links
const site = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : wantProd ? null : "http://localhost:5173");
if (site) {
  convex(["env", "set", ...prod, "--", "SITE_URL", site]);
  console.log(`SITE_URL set to ${site}`);
}
