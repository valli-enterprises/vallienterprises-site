# Arattai setup

One-time setup for Arattai: get a refresh token, find your company, create a business and
register the shop as a mini app. All commands are PowerShell, run from the project folder.

Never paste your client secret or refresh token into chat, issues or git. They live only in `.env`
(local) and in the AppSail environment variables (production).

## How the pieces fit

Arattai has three levels: **company** (your Arattai Business account), **business** (a brand inside it)
and **business number** (the chat entry point).

- A company cannot be created through the API. Register it at
  <https://business.arattai.in/accounts> (the Arattai Business accounts page) before anything else.
  The `companies` command below only shows its id.
- A business and a mini app can be created through the API (`scripts/arattai-setup.mjs`).
- Business number ids come from the Arattai dashboard (Numbers).

## 0. Register your company

1. Open <https://business.arattai.in/accounts> and sign in (or sign up).
2. Create your company there. Use the same login for the API console in step 1, because an access token
   belongs to one company. A token from a login that has no company gets `204` or a `500 operation_failed`
   from `GET /companies`.

## 1. Get a refresh token

1. In the Arattai API console, create a **Self Client** and copy its **Client ID** and **Client Secret**.
2. Put them in `.env`:
   ```
   ARATTAI_CLIENT_ID=...
   ARATTAI_CLIENT_SECRET=...
   ```
3. In the Self Client, open the **Generate Code** tab and enter these scopes (comma separated, no spaces),
   with a short expiry:
   ```
   ArattaiBusiness.companies.READ,ArattaiBusiness.businesses.READ,ArattaiBusiness.businesses.CREATE,ArattaiBusiness.miniapps.CREATE,ArattaiBusiness.miniapps.READ,ArattaiBusiness.customerdata.READ,ArattaiBusiness.customerdata.DELETE,ArattaiBusiness.messages.CREATE,ArattaiBusiness.webhooks.CREATE,ArattaiBusiness.webhooks.READ,ArattaiBusiness.phonenumbers.READ
   ```
   If you only want the shop (not the chat bot), you can leave out the `webhooks` and `phonenumbers` scopes.
4. Copy the generated code (it looks like `1000.xxxx.yyyy`). It works **once** and expires in minutes.
5. Exchange it for a refresh token. Replace `CODE`:
   ```powershell
   node --env-file=.env -e "
   const p = new URLSearchParams({ grant_type: 'authorization_code', code: 'CODE', client_id: process.env.ARATTAI_CLIENT_ID, client_secret: process.env.ARATTAI_CLIENT_SECRET });
   fetch('https://accounts.arattai.in/oauth/v2/token?' + p, { method: 'POST' }).then(async r => { const d = await r.json(); console.log(r.status, d.refresh_token ? 'refresh_token: ' + d.refresh_token : JSON.stringify(d)); });
   "
   ```
6. Put the printed token in `.env`:
   ```
   ARATTAI_REFRESH_TOKEN=...
   ```

Scopes are fixed when the token is created. To add one later, generate a new code and a new refresh token.

Check the three values without printing them:
```powershell
node --env-file=.env -e "for (const k of ['ARATTAI_CLIENT_ID','ARATTAI_CLIENT_SECRET','ARATTAI_REFRESH_TOKEN']) console.log(k, (process.env[k]||'').length)"
```
A length of 0 means the variable is missing or misspelled. Write `.env` lines without quotes or spaces around `=`.

## 2. Find your company id

```powershell
node --env-file=.env scripts/arattai-setup.mjs companies
```
Put the `id` in `.env` as `ARATTAI_COMPANY_ID=...`.

If this returns `500 operation_failed` or `204`, the login behind the token has no company. Register one at
<https://business.arattai.in/accounts> (step 0) and run it again.

## 3. Find or create a business

```powershell
node --env-file=.env scripts/arattai-setup.mjs businesses
node --env-file=.env scripts/arattai-setup.mjs create-business "Valli Boutique"
```
Run `create-business` only if the list is empty. Note the business `id`.

## 4. Register the shop as a mini app

```powershell
node --env-file=.env scripts/arattai-setup.mjs create-miniapp BUSINESS_ID https://YOUR-APPSAIL-URL/shop.html BUSINESS_NUMBER_ID
```
- `BUSINESS_NUMBER_ID` is optional. It pins the mini app to that number. Put the same id in `.env` as
  `ARATTAI_BUSINESS_NUMBER_ID`.
- The script also sends your privacy and terms links (from the same site as the shop URL) and asks for the
  customer's name and phone.
- A mini app may be `draft` until published. Check the dashboard for a publish option.

List what is registered:
```powershell
node --env-file=.env scripts/arattai-setup.mjs miniapps
```

## 5. Production variables

Copy the values from `.env` to the AppSail environment variables (see the README, "Shop mini app").
At minimum: `ARATTAI_CLIENT_ID`, `ARATTAI_CLIENT_SECRET`, `ARATTAI_REFRESH_TOKEN`, `ARATTAI_COMPANY_ID`,
`ARATTAI_BUSINESS_NUMBER_ID`, `ADMIN_KEY`, `SESSION_SECRET`. Do not set `SHOP_DEV_MODE`.

## Troubleshooting

| Message | Meaning |
|---|---|
| `invalid_client` | Wrong or missing client id or secret, or the refresh token belongs to a different client. |
| `invalid_code` | The code was already used or has expired. Generate a new one. |
| `500 operation_failed` or `204` on `companies` | No company on this login. Register one at https://business.arattai.in/accounts. |
| `401` / `403` | The token is missing a scope. Generate a new code with the full scope list. |
| `403` on `create-miniapp` | Mini apps cannot be created by a BSP company. Use the owning company's id. |
| Too many requests | Create calls are limited to 10 per minute, with a 10 minute lock. Do not retry in a loop. |
