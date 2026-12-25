# Vallienterprises Site

A static website plus a small Node server that runs a business chat bot for
**WhatsApp** (Meta Cloud API) and **Arattai** (Arattai Business Platform).

| Part | Where it lives | Hosted on |
|---|---|---|
| Website pages | `app/` (built into `dist/` by `npm run build`) | Zoho Catalyst Slate |
| Bot / webhooks / admin API | `server.mjs`, `lib/`, `netlify/functions/` | Any Node 18+ host (Catalyst AppSail, Hostinger Node, a VPS, your PC) |

The handlers in `netlify/functions/` are plain `Request` -> `Response` functions.
The folder name is historical. Netlify is no longer needed.

## Run it locally on Windows

### 1. Install the tools

- Node.js 20.6 or newer (LTS) from [nodejs.org](https://nodejs.org). Check with `node --version`.
- A tunnel, only needed when Meta or Arattai must reach your PC: Cloudflare Tunnel
  (`cloudflared`) or ngrok (free account).

There are no packages to install. The project has no dependencies, so `npm install` is not needed.

### 2. Add your settings

In the project folder, create a file named `.env` (it is git-ignored, never commit it).
Fill in only the channel you are testing.

WhatsApp:

```
WHATSAPP_TOKEN=your_permanent_token
PHONE_NUMBER_ID=your_phone_number_id
VERIFY_TOKEN=choose_a_verify_token
OWNER_PHONE=91XXXXXXXXXX
ADMIN_KEY=choose_a_secret
```

Arattai:

```
ARATTAI_CLIENT_ID=
ARATTAI_CLIENT_SECRET=
ARATTAI_REFRESH_TOKEN=
ARATTAI_COMPANY_ID=
ARATTAI_BUSINESS_NUMBER_ID=
ARATTAI_WEBHOOK_SECRET=
OWNER_ARATTAI_USER_ID=
```

Notes:

- `OWNER_PHONE` is your own personal WhatsApp number (country code, no `+`). It must not be the
  business number. It is optional and is only used for owner alerts.
- `OWNER_ARATTAI_USER_ID` is optional. It is the owner's Arattai user ID, not a phone number.
- `ADMIN_KEY` protects the admin API. Pick any long random string, different from `VERIFY_TOKEN`.
- Optional: `PORT` (default 9000), `DATA_DIR` (default `data`), `AI_API_KEY` for AI replies.

Shop (mini app):

```
SESSION_SECRET=a_long_random_string
SHOP_DEV_MODE=1
ALLOWED_ORIGIN=https://www.vallienterprisesforwomen.in
```

- `SESSION_SECRET` signs customer sessions. Without it, sessions reset on every restart.
- `SHOP_DEV_MODE=1` lets you sign in locally without Arattai (see "Shop mini app" below). Never set it in production.
- `ALLOWED_ORIGIN` is only needed when the pages (Slate) and the backend (AppSail) are on different domains.

### 3. Start the server

```
npm run dev
```

This runs `node --env-file=.env server.mjs` and prints `Listening on port 9000`.
Stop it with `Ctrl+C`. Bot data (leads, appointments, orders) is saved as JSON files in the
`data/` folder, which is git-ignored.

### 4. Check that it works

In a second PowerShell window:

```
curl.exe http://localhost:9000/health
curl.exe "http://localhost:9000/webhook?hub.mode=subscribe&hub.verify_token=YOUR_VERIFY_TOKEN&hub.challenge=12345"
curl.exe "http://localhost:9000/arattai-webhook?challenge=abc-123"
```

Expected output: `OK`, `12345`, and `{"challenge":"abc-123"}`.

Admin API (needs `ADMIN_KEY`):

```
curl.exe -H "x-admin-key: YOUR_ADMIN_KEY" "http://localhost:9000/admin-api?type=leads"
```

### Try the bot in the terminal (no Arattai needed)

```
npm run chat
```

Type `hi`, `1`, or a product name such as `designer blouse stitching`. The bot answers exactly as it
would in Arattai, using the products from the admin page (or `config/products.json` if none are saved).
Set `SHOP_URL` in `.env` to change the shop link shown in replies. Type `exit` to quit.

### 5. Simulate an incoming message

Save this as `test-message.json`. Use your own number in `from` and `wa_id`, because the bot sends a real reply to it.
Use a new `id` every time, since the bot ignores message IDs it has already seen.

```json
{
  "object": "whatsapp_business_account",
  "entry": [{
    "id": "YOUR_WABA_ID",
    "changes": [{
      "field": "messages",
      "value": {
        "messaging_product": "whatsapp",
        "metadata": { "phone_number_id": "YOUR_PHONE_NUMBER_ID" },
        "contacts": [{ "profile": { "name": "Test" }, "wa_id": "91XXXXXXXXXX" }],
        "messages": [{
          "from": "91XXXXXXXXXX",
          "id": "wamid.test001",
          "type": "text",
          "text": { "body": "Hi" }
        }]
      }
    }]
  }]
}
```

```
curl.exe -X POST -H "Content-Type: application/json" --data-binary "@test-message.json" http://localhost:9000/webhook
```

It should return `OK`. Delete `test-message.json` when you are done.

### 6. Let Meta or Arattai reach your PC (tunnel)

They cannot see `localhost`, so start a tunnel in another window:

```
cloudflared tunnel --url http://localhost:9000
```

or

```
ngrok http 9000
```

Use the HTTPS address it prints (for example `https://abc123.trycloudflare.com`).
The address changes every time you restart the tunnel, so update the webhook URL each time.

### 7. Set the webhook

**WhatsApp (Meta)**, in your app under WhatsApp -> Configuration:

- Callback URL: `https://YOUR-TUNNEL/webhook` (the old path `/.netlify/functions/whatsapp-webhook` also works)
- Verify token: the same value as `VERIFY_TOKEN` in your `.env`

Click **Verify and save**, then subscribe to **messages**.
Real customer messages only arrive once the Meta app is published (see the warning on the Configure Webhooks page).

**Arattai**, register the webhook for your business number through the API
(Webhook Management -> Create a Webhook for a Business Number):

- URL: `https://YOUR-TUNNEL/arattai-webhook`
- Create a secret key and put it in `ARATTAI_WEBHOOK_SECRET`.

The bot only replies inside the 48-hour service window, after the customer messages you first.

### 8. Run the tests

```
npm test
```

## Shop mini app (catalogue + orders, manual payment)

Customers browse products, add to cart and place orders inside Arattai. Payment is manual for now
(UPI or cash); the shop marks the order as paid in the admin page.

| Page | Purpose |
|---|---|
| `app/shop.html` | The mini app: search products, cart, place order, track my orders |
| `app/admin.html` | Admin: manage products, update order status and payment, notify the customer |
| `app/config.js` | Where the pages find the backend (`apiBase`) |

Try it locally (needs `SHOP_DEV_MODE=1` and `ADMIN_KEY` in `.env`, then `npm run dev`):

1. Open http://localhost:9000/admin.html, sign in with your `ADMIN_KEY`, go to **Products** and click
   **Load sample products** (or add your own).
2. Open `http://localhost:9000/shop.html?dev_user=1001&name=Test&phone=919999900001` to shop as a test customer.
3. Place an order, then go back to the admin page to confirm it, mark it paid and change its status.
   "My orders" in the shop shows the update.

How customers sign in on Arattai:

1. Register the mini app in Arattai (Create a Mini App) with target URL `https://YOUR-SITE/shop.html`.
2. Arattai opens that URL with a one-time `?user_data_key=...` (valid for 1 minute).
3. The page sends the key to `POST /api/session`. The backend exchanges it with Arattai
   (`GET /miniappsessions/{key}`, scope `ArattaiBusiness.customerdata.READ`) and returns a session token.
4. All Arattai settings from step 2 of the local setup are needed for this, including `ARATTAI_REFRESH_TOKEN`.

Order flow: `placed` -> `confirmed` -> `packed` -> `shipped` -> `delivered` (or `cancelled`).
Customers can cancel their own order while it is still `placed`. Prices are always taken from the
server's product list, never from the browser. When an order is placed or its status changes, the bot
also sends an Arattai chat message (best effort, only inside the 48-hour service window).
`OWNER_ARATTAI_USER_ID` receives a message for each new order.

Deploying the pages and the backend separately: put the AppSail URL in `app/config.js`
(`apiBase`), set `ALLOWED_ORIGIN` on the backend to your Slate site, and leave `SHOP_DEV_MODE` unset.

Not built yet: online payment, delivery charges, stock counts, and a real database
(orders are JSON files in `DATA_DIR`).

## Arattai setup (company, business, mini app)

Register your company first at https://business.arattai.in/accounts, then follow
[ARATTAI_SETUP.md](ARATTAI_SETUP.md): refresh token, company id, business, mini app registration and troubleshooting.

Several shops: each shop needs its own business (and number) under a company. The shop code currently
serves one catalogue. Serving many shops needs a shopId on products and orders, which is not built yet.

## Build the website

```
npm run build
```

Copies everything in `app/` into `dist/`. Zoho Catalyst Slate settings:
build command `npm run build`, output directory `dist`.

## Server routes

| Path | Purpose |
|---|---|
| `/health` | Returns `OK` |
| `/webhook`, `/whatsapp-webhook`, `/.netlify/functions/whatsapp-webhook` | WhatsApp webhook (GET verify, POST messages) |
| `/arattai-webhook`, `/.netlify/functions/arattai-webhook` | Arattai webhook (GET challenge, POST events) |
| `/admin-api`, `/.netlify/functions/admin` | Admin API, requires the `x-admin-key` header |
| `/api/config`, `/api/session`, `/api/products`, `/api/orders`, `/api/orders/:id/cancel` | Shop API for customers (orders need a session token) |
| `/api/admin/products`, `/api/admin/orders`, `/api/admin/seed` | Shop admin API, requires the `x-admin-key` header |
| `/`, `/shop.html`, `/admin.html` ... | Static pages from `app/` (disable with `SERVE_STATIC=0`) |

## Deploying the server

The static site on Slate cannot run the webhook. Run `server.mjs` on a Node host:

- Start command: `node server.mjs` (the `npm start` script does the same).
- The server reads the port from `X_ZOHO_CATALYST_LISTEN_PORT`, then `PORT`, then falls back to 9000.
  Make sure the host's configured port matches.
- Set the same environment variables from step 2 in the host's settings, never in the repo.
- Data is stored on local disk (`DATA_DIR`). Some hosts wipe or do not share the disk between instances,
  so check this before relying on it in production.
