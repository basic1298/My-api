import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";

const app = new Hono();
const facilitator = "https://x402.org/facilitator";

// 1. REPLACE with your own payout wallet (the one you will prove by signature)
const payTo = "0x00C5622be2Cfdf6F4A6979b4b83b81e849Ddd768";

// 2. Your public HTTPS URL. Set PUBLIC_URL on your host, or edit the fallback.
const baseUrl = process.env.PUBLIC_URL || "http://localhost:4242";

const quotes = [
  "Small steps still move you forward.",
  "Done is better than perfect.",
  "Start where you are, use what you have.",
  "Every expert was once a beginner.",
  "Progress, not perfection.",
  "A good plan today beats a perfect plan tomorrow.",
  "Curiosity is the engine of learning.",
];

const offer = {
  x402Version: 2,
  error: "Payment required",
  resource: {
    url: `${baseUrl}/quote`,
    description: "Returns a random motivational quote.",
    mimeType: "application/json",
    serviceName: "Random Quote API",
  },
  accepts: [
    {
      scheme: "exact",
      network: "eip155:8453",
      amount: "5000", // 0.005 USDC (USDC has 6 decimals)
      asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      payTo,
      maxTimeoutSeconds: 120,
      extra: { name: "USD Coin", version: "2" },
    },
  ],
};

app.use(
  "*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "PAYMENT-SIGNATURE"],
    exposeHeaders: ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE"],
  })
);

app.get("/openapi.json", (c) =>
  c.json({
    openapi: "3.0.3",
    info: { title: "Random Quote API", version: "1.0.0" },
    paths: {
      "/quote": {
        post: {
          summary: "Get a random quote",
          "x-payment-info": offer.accepts[0],
          responses: {
            200: { description: "A random quote" },
            402: { description: "Payment required" },
          },
        },
      },
    },
  })
);

app.post("/quote", async (c) => {
  const encoded = c.req.header("PAYMENT-SIGNATURE");
  if (!encoded) {
    return c.json(offer, 402, { "PAYMENT-REQUIRED": btoa(JSON.stringify(offer)) });
  }

  let payment;
  try {
    payment = JSON.parse(atob(encoded));
  } catch {
    return c.json({ error: "Invalid payment" }, 400);
  }

  const body = {
    x402Version: 2,
    paymentPayload: payment,
    paymentRequirements: offer.accepts[0],
  };
  const headers = { "content-type": "application/json" };

  const verify = await fetch(`${facilitator}/verify`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const verified = await verify.json();
  if (!verify.ok || !verified.isValid) {
    return c.json({ error: "Payment verification failed" }, 402);
  }

  const settle = await fetch(`${facilitator}/settle`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const settlement = await settle.json();
  if (!settle.ok || !settlement.success) {
    return c.json({ error: "Payment settlement failed" }, 502);
  }

  // Your API's real work happens here
  const quote = quotes[Math.floor(Math.random() * quotes.length)];
  return c.json({ quote }, 200, {
    "PAYMENT-RESPONSE": btoa(JSON.stringify(settlement)),
  });
});

serve({ fetch: app.fetch, port: Number(process.env.PORT) || 4242 });
