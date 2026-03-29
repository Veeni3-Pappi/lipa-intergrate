#!/usr/bin/env node
/**
 * Lipa na M-Pesa — Secure Express Backend
 *
 * Features:
 *  • Helmet security headers (CSP, X-Frame-Options, HSTS, etc.)
 *  • Rate limiting to mitigate DDoS / brute-force
 *  • Server-side input validation & sanitization
 *  • Lipana API proxy (keeps secret key off the client)
 */

import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import cors from "cors";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Lipana config ────────────────────────────────────────────────
const LIPANA_SECRET_KEY = process.env.LIPANA_SECRET_KEY;
const LIPANA_ENV = process.env.LIPANA_ENV || "sandbox";
const LIPANA_BASE =
  LIPANA_ENV === "production"
    ? "https://api.lipana.dev/v1"
    : "https://api-sandbox.lipana.dev/v1";

// ─── Security: Helmet HTTP headers ───────────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false, // allow Google Fonts
  })
);

// ─── Security: CORS — same-origin only ───────────────────────────
app.use(cors({ origin: false }));

// ─── Security: Parse JSON with a size cap ────────────────────────
app.use(express.json({ limit: "1kb" }));

// ─── Security: Global rate limit (100 req/min per IP) ────────────
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please try again later." },
});
app.use(globalLimiter);

// ─── Security: Strict STK push rate limit (5 req/min per IP) ────
const stkLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many payment requests. Please wait a minute before retrying.",
  },
});

// ─── Serve static frontend ──────────────────────────────────────
app.use(express.static(join(__dirname, "."), { index: "index.html" }));

// ─── Validation helpers ─────────────────────────────────────────
const PHONE_REGEX = /^254[17]\d{8}$/;
const MIN_AMOUNT = 10;
const MAX_AMOUNT = 150000;

function normalizePhone(raw) {
  // Strip all non-digit characters
  let phone = String(raw).replace(/\D/g, "");

  // Handle leading 0 → 254
  if (phone.startsWith("0")) {
    phone = "254" + phone.slice(1);
  }
  // Handle leading +254 (already stripped +)
  if (phone.length === 12 && phone.startsWith("254")) {
    return phone;
  }
  // Handle 7XXXXXXXX or 1XXXXXXXX (9 digits, Kenya)
  if (phone.length === 9 && /^[17]/.test(phone)) {
    return "254" + phone;
  }
  return phone; // return as-is; validation will catch bad formats
}

function validatePayload(body) {
  const errors = [];

  if (!body || typeof body !== "object") {
    return ["Request body is required."];
  }

  // Phone
  if (!body.phone) {
    errors.push("Phone number is required.");
  } else {
    const normalized = normalizePhone(body.phone);
    if (!PHONE_REGEX.test(normalized)) {
      errors.push(
        "Invalid phone number. Must be a valid Kenyan number (e.g. 0712345678 or 254712345678)."
      );
    }
  }

  // Amount
  const amount = Number(body.amount);
  if (!body.amount && body.amount !== 0) {
    errors.push("Amount is required.");
  } else if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
    errors.push("Amount must be a whole number.");
  } else if (amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
    errors.push(`Amount must be between ${MIN_AMOUNT} and ${MAX_AMOUNT} KES.`);
  }

  return errors;
}

// ─── API: STK Push ──────────────────────────────────────────────
app.post("/api/stk-push", stkLimiter, async (req, res) => {
  // Check API key is configured
  if (!LIPANA_SECRET_KEY) {
    console.error("LIPANA_SECRET_KEY is not set in environment variables.");
    return res.status(500).json({
      error: "Payment service is not configured. Please contact the administrator.",
    });
  }

  // Validate input
  const errors = validatePayload(req.body);
  if (errors.length > 0) {
    return res.status(400).json({ error: errors.join(" ") });
  }

  const phone = normalizePhone(req.body.phone);
  const amount = parseInt(req.body.amount, 10);

  try {
    const response = await fetch(`${LIPANA_BASE}/transactions/push-stk`, {
      method: "POST",
      headers: {
        "x-api-key": LIPANA_SECRET_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ phone, amount }),
    });

    let data;
    try {
      data = await response.json();
    } catch {
      data = { message: await response.text() };
    }

    if (!response.ok) {
      console.error(`Lipana API error ${response.status}:`, data);
      return res.status(response.status >= 500 ? 502 : response.status).json({
        error:
          data?.message ||
          data?.error ||
          "Payment request failed. Please try again.",
      });
    }

    // Return sanitized success response
    return res.json({
      success: true,
      message:
        data?.message || "STK push sent successfully. Check your phone.",
      transactionId: data?.transactionId || data?.CheckoutRequestID || null,
      data: {
        phone,
        amount,
        status: data?.status || "pending",
      },
    });
  } catch (err) {
    console.error("STK push request failed:", err.message);
    return res.status(502).json({
      error: "Unable to reach payment service. Please try again later.",
    });
  }
});

// ─── 404 for unknown API routes ─────────────────────────────────
app.use("/api/*", (req, res) => {
  res.status(404).json({ error: "Not found." });
});

// ─── Start server ───────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🟢 Lipa na M-Pesa server running on http://localhost:${PORT}`);
  console.log(`   Environment: ${LIPANA_ENV}`);
  console.log(
    `   Lipana key:  ${LIPANA_SECRET_KEY ? "✓ configured" : "✗ MISSING — set LIPANA_SECRET_KEY in .env"}`
  );
});
