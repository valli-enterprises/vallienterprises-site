# Vallienterprises Site

## Setup on Windows

### 1. Install the tools

- Node.js LTS from [nodejs.org](https://nodejs.org).
- A tunnel: either ngrok (free account) or Cloudflare Tunnel (`cloudflared`).

### 2. Add your settings

In the project folder, create a file named `.env`:

```
WHATSAPP_TOKEN=your_permanent_token
PHONE_NUMBER_ID=your_phone_number_id
VERIFY_TOKEN=choose_a_verify_token
OWNER_PHONE=91XXXXXXXXXX
ADMIN_KEY=choose_a_secret
```

### 3. Start the project locally

Open Command Prompt in the folder and run:

```
npm install
npm install -g netlify-cli
netlify dev
```

This runs the functions at http://localhost:8888. Netlify's local mode includes a local copy of the data store, so you don't need an account for storage.

### 4. Start the tunnel

In a second Command Prompt window:

```
ngrok http 8888
```

ngrok prints an address like `https://abc123.ngrok-free.app`.

### 5. Set the webhook in Meta

- Callback URL: `https://abc123.ngrok-free.app/.netlify/functions/whatsapp-webhook`
- Verify token: the same value as `VERIFY_TOKEN` in your `.env`

Click **Verify and save**, then subscribe to **messages**.
