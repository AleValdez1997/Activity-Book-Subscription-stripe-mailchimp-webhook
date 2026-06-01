require("dotenv").config();
const express = require("express");
const Stripe = require("stripe");
const mailchimp = require("@mailchimp/mailchimp_marketing");
const crypto = require("crypto");

const app = express();

mailchimp.setConfig({
  apiKey: process.env.MAILCHIMP_API_KEY,
  server: process.env.MAILCHIMP_SERVER_PREFIX,
});

// Stripe requires the raw body for signature verification — do NOT use express.json() here
app.post("/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  const sig = req.headers["stripe-signature"];

  let event;
  try {
    event = Stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
    console.log(`[Stripe] Verified event: ${event.type}`);
  } catch (err) {
    console.error(`[Stripe] Signature verification failed: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type !== "checkout.session.completed") {
    console.log(`[Stripe] Ignoring event type: ${event.type}`);
    return res.json({ received: true });
  }

  try {
    const session = event.data.object;
    const email = session.customer_details?.email || session.customer_email;
    const name = session.customer_details?.name || "";
    const priceId =
      session.metadata?.price_id ||
      session.line_items?.data?.[0]?.price?.id ||
      null;

    console.log(`[Mailchimp] Processing subscriber: ${email}, price ID: ${priceId}`);

    const planTag = resolvePlanTag(priceId);
    const tags = [planTag, "new-subscriber"];

    await upsertMailchimpContact({ email, name, tags });

    console.log(`[Mailchimp] Successfully added/updated ${email} with tags: ${tags.join(", ")}`);
    res.json({ received: true });
  } catch (err) {
    console.error(`[Server] Error processing event: ${err.message}`);
    res.status(500).send("Internal server error");
  }
});

// Health check so Render confirms the service is up
app.get("/", (req, res) => res.send("Stripe → Mailchimp webhook server is running."));

function resolvePlanTag(priceId) {
  if (priceId === process.env.STRIPE_MONTHLY_PRICE_ID) return "monthly-subscriber";
  if (priceId === process.env.STRIPE_YEARLY_PRICE_ID) return "yearly-subscriber";
  console.warn(`[Stripe] Unknown price ID "${priceId}" — defaulting tag to "monthly-subscriber"`);
  return "monthly-subscriber";
}

async function upsertMailchimpContact({ email, name, tags }) {
  const audienceId = process.env.MAILCHIMP_AUDIENCE_ID;

  // Mailchimp uses an MD5 hash of the lowercase email as the subscriber ID for PUT
  const subscriberHash = crypto
    .createHash("md5")
    .update(email.toLowerCase())
    .digest("hex");

  const [firstName, ...rest] = (name || "").trim().split(" ");
  const lastName = rest.join(" ");

  console.log(`[Mailchimp] Upserting contact ${email} (hash: ${subscriberHash})`);

  // PUT creates or updates — safe to call for both new and existing subscribers
  await mailchimp.lists.setListMember(audienceId, subscriberHash, {
    email_address: email,
    status_if_new: "subscribed",
    merge_fields: {
      FNAME: firstName || "",
      LNAME: lastName || "",
    },
  });

  // Tags must be applied in a separate call
  await mailchimp.lists.updateListMemberTags(audienceId, subscriberHash, {
    tags: tags.map((name) => ({ name, status: "active" })),
  });
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`[Server] Listening on port ${PORT}`));
