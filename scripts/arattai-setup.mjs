// One-time Arattai setup helper. Uses the credentials from .env.
//
//   node --env-file=.env scripts/arattai-setup.mjs companies
//   node --env-file=.env scripts/arattai-setup.mjs businesses
//   node --env-file=.env scripts/arattai-setup.mjs create-business "Valli Boutique"
//   node --env-file=.env scripts/arattai-setup.mjs create-miniapp <BUSINESS_ID> <SHOP_URL> [BUSINESS_NUMBER_ID]
//   node --env-file=.env scripts/arattai-setup.mjs miniapps
//
// A company cannot be created through the API: it is the Arattai Business account you
// signed up with. "companies" shows its id, which goes into ARATTAI_COMPANY_ID.
import { getAccessToken } from "../lib/arattai.mjs";

const API = "https://business.arattai.in/api/v1";
const [cmd, ...args] = process.argv.slice(2);

async function call(method, path, body, withCompany = true) {
  const headers = { Authorization: `Bearer ${await getAccessToken()}` };
  if (withCompany) {
    if (!process.env.ARATTAI_COMPANY_ID) {
      console.error("Set ARATTAI_COMPANY_ID in .env first (run the 'companies' command to find it).");
      process.exit(1);
    }
    headers["Arattai-CompanyId"] = process.env.ARATTAI_COMPANY_ID;
  }
  if (body) headers["content-type"] = "application/json";
  const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let out = text;
  try { out = JSON.stringify(JSON.parse(text), null, 2); } catch { /* keep raw */ }
  console.log(res.status, res.ok ? "OK" : "FAILED");
  console.log(out);
}

switch (cmd) {
  case "companies":
    await call("GET", "/companies", null, false);
    break;
  case "businesses":
    await call("GET", "/businesses");
    break;
  case "create-business": {
    if (!args[0]) { console.error('Usage: create-business "Display name"'); process.exit(1); }
    await call("POST", "/businesses", { display_name: args[0] });
    break;
  }
  case "create-miniapp": {
    const [businessId, url, numberId] = args;
    if (!businessId || !url) {
      console.error("Usage: create-miniapp <BUSINESS_ID> <SHOP_URL> [BUSINESS_NUMBER_ID]");
      process.exit(1);
    }
    const origin = new URL(url).origin;
    await call("POST", `/businesses/${businessId}/miniapps`, {
      name: "Valli Boutique Shop",
      url,
      language: "en",
      translations: [{ language: "en", label: "Shop" }],
      ...(numberId ? { businessnumber_ids: [numberId] } : {}),
      privacy_link: `${origin}/privacy.html`,
      terms_link: `${origin}/terms.html`,
      user_data: [
        { type: "name", enabled: true, mandatory: true },
        { type: "phone", enabled: true, mandatory: true },
      ],
    });
    break;
  }
  case "miniapps":
    await call("GET", "/miniapps");
    break;
  default:
    console.error("Commands: companies | businesses | create-business <name> | create-miniapp <businessId> <url> [numberId] | miniapps");
    process.exit(1);
}
