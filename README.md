# Stripe → Mailchimp Webhook Server

Listens for Stripe subscription events and automatically adds new subscribers to your Mailchimp audience with the correct plan tag and a `new-subscriber` tag that triggers your welcome email automation.

---

## STEP 1 — Local Setup

### Install dependencies

```bash
npm install
```

### Configure environment variables

Copy the example file and fill in each value:

```bash
cp .env.example .env
```

Open `.env` and fill in the following:

| Variable | Where to find it |
|---|---|
| `STRIPE_WEBHOOK_SECRET` | Stripe Dashboard → Developers → Webhooks → select your endpoint → Signing secret. Leave blank for now — you'll add it after Step 3. |
| `STRIPE_MONTHLY_PRICE_ID` | Stripe Dashboard → Products → click your product → find the monthly price row → copy the Price ID (starts with `price_`) |
| `STRIPE_YEARLY_PRICE_ID` | Same as above for the yearly price row |
| `MAILCHIMP_API_KEY` | Mailchimp → Account → Extras → API Keys → Create A Key |
| `MAILCHIMP_SERVER_PREFIX` | The prefix in your API key, e.g. if your key ends in `-us21` the prefix is `us21` |
| `MAILCHIMP_AUDIENCE_ID` | Mailchimp → Audience → All contacts → Settings → Audience name and defaults → Audience ID |
| `PORT` | Leave as `3000` for local testing |

### Run locally (optional test)

```bash
npm start
```

You should see: `[Server] Listening on port 3000`

---

## STEP 2 — Deploy to Render (free tier)

1. Push this folder to a new GitHub repository.
2. Go to [render.com](https://render.com) → **New** → **Web Service**.
3. Connect your GitHub account and select the repository.
4. Render will auto-detect Node.js. Confirm the start command is `npm start`.
5. Under **Environment**, add each variable from your `.env` file:
   - `STRIPE_WEBHOOK_SECRET` *(add this after Step 3)*
   - `STRIPE_MONTHLY_PRICE_ID`
   - `STRIPE_YEARLY_PRICE_ID`
   - `MAILCHIMP_API_KEY`
   - `MAILCHIMP_SERVER_PREFIX`
   - `MAILCHIMP_AUDIENCE_ID`
   - `PORT` → set to `10000` (Render's default exposed port)
6. Click **Create Web Service** and wait for the deploy to finish.
7. Copy your public URL, e.g. `https://my-app.onrender.com`.

> **Note:** Free-tier Render services spin down after 15 minutes of inactivity. The first webhook after a cold start may take ~30 seconds. Upgrade to a paid plan ($7/mo) if you need instant response times.

---

## STEP 3 — Register the Webhook in Stripe

1. Go to **Stripe Dashboard → Developers → Webhooks → Add endpoint**.
2. Set **Endpoint URL** to:
   ```
   https://your-render-url.onrender.com/webhook
   ```
3. Under **Events to send**, select:
   - `checkout.session.completed`
4. Click **Add endpoint**.
5. On the endpoint detail page, reveal the **Signing secret** and copy it.
6. Go back to your Render dashboard → **Environment** → add/update `STRIPE_WEBHOOK_SECRET` with that value.
7. Render will redeploy automatically.

---

## STEP 4 — Set Up the Mailchimp Welcome Automation (one-time)

1. In Mailchimp, go to **Automations → Customer Journeys → Create Journey**.
2. Set the **Starting point** to: **Tag added** → select `new-subscriber`.
3. Add a **Send Email** step:
   - Subject: `Welcome — here's your free activity book!`
   - In the body, paste the download link for the first free activity book PDF.
   - To host the PDF: go to **Content → Content Studio → Upload** — after uploading, copy the file URL.
4. **Activate** the journey.

From now on, every new subscriber who hits your Stripe checkout will be tagged `new-subscriber` and automatically receive the welcome email within minutes.

---

## STEP 5 — Monthly Book Sends

Each month when your new activity book is ready:

1. Upload the new PDF to **Mailchimp → Content → Content Studio**.
2. Go to **Campaigns → Create Email → Regular**.
3. Set the audience to your full list (all active subscribers will receive it).
4. Build your email, paste the new download link, and send.

---

## How It Works

```
Stripe checkout completes
        │
        ▼
POST /webhook  ←── Stripe sends signed event
        │
        ├── Verify signature (STRIPE_WEBHOOK_SECRET)
        ├── Extract email, name, price ID
        ├── Map price ID → "monthly-subscriber" or "yearly-subscriber" tag
        ├── PUT contact to Mailchimp (create or update — no duplicates)
        └── Apply tags: [plan-tag, "new-subscriber"]
                              │
                              ▼
                   Mailchimp Customer Journey fires
                              │
                              ▼
                   Welcome email + activity book link sent
```

## Render Logs

Watch your Render logs to confirm each step. Successful output looks like:

```
[Server] Listening on port 10000
[Stripe] Verified event: checkout.session.completed
[Mailchimp] Processing subscriber: jane@example.com, plan price ID: price_abc123
[Mailchimp] Upserting contact jane@example.com (hash: a1b2c3...)
[Mailchimp] Successfully added/updated jane@example.com with tags: yearly-subscriber, new-subscriber
```
