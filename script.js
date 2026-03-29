/**
 * Lipa na M-Pesa — Secure Frontend
 *
 * Security features:
 *  • Input sanitization (strip non-digits, normalize phone)
 *  • XSS prevention (no innerHTML with user data — uses textContent + createElement)
 *  • Client-side rate limiting (debounce, max 1 request per 5 seconds)
 *  • Strict validation before any API call
 */

// ─── Transaction history (local, in-memory) ─────────────────────
let transactions = [];

document.addEventListener("DOMContentLoaded", () => {
  // DOM Elements
  const paymentView = document.getElementById("payment-view");
  const historyView = document.getElementById("history-view");
  const paymentForm = document.getElementById("payment-form");
  const payButton = document.getElementById("pay-button");
  const historyButton = document.getElementById("history-button");
  const backButton = document.getElementById("back-button");
  const transactionsContainer = document.getElementById("transactions-container");
  const statusMessage = document.getElementById("status-message");
  const statusText = document.querySelector(".status-text");
  const phoneInput = document.getElementById("phone-number");
  const amountInput = document.getElementById("amount");

  // ─── View toggling ───────────────────────────────────────────
  const toggleView = (viewToShow, viewToHide) => {
    viewToHide.classList.remove("active");
    setTimeout(() => {
      viewToHide.classList.add("hidden");
      viewToShow.classList.remove("hidden");
      void viewToShow.offsetWidth; // trigger reflow
      viewToShow.classList.add("active");
    }, 300);
  };

  historyButton.addEventListener("click", () => {
    renderTransactions();
    toggleView(historyView, paymentView);
  });

  backButton.addEventListener("click", () => {
    toggleView(paymentView, historyView);
  });

  // ─── Formatting utilities ────────────────────────────────────
  const formatCurrency = (amount) =>
    new Intl.NumberFormat("en-KE", {
      style: "currency",
      currency: "KES",
      minimumFractionDigits: 0,
    }).format(amount);

  const formatDate = (dateString) => {
    const options = {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    };
    return new Date(dateString).toLocaleDateString("en-KE", options);
  };

  const generateTransactionId = () => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let id = "";
    for (let i = 0; i < 10; i++) {
      id += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return id;
  };

  // ─── Input sanitization ──────────────────────────────────────
  /**
   * Strip everything except digits, +, and spaces from phone input.
   * This runs on every keystroke to prevent injection of special chars.
   */
  phoneInput.addEventListener("input", () => {
    phoneInput.value = phoneInput.value.replace(/[^\d+\s]/g, "");
  });

  /**
   * Prevent non-numeric keys in amount field (extra defense on top of type="number").
   */
  amountInput.addEventListener("input", () => {
    const raw = amountInput.value;
    // Remove anything non-numeric (e.g. if pasted)
    const cleaned = raw.replace(/[^\d]/g, "");
    if (raw !== cleaned) {
      amountInput.value = cleaned;
    }
  });

  /**
   * Normalize a phone number to 254XXXXXXXXX format.
   */
  function normalizePhone(raw) {
    let phone = String(raw).replace(/\D/g, "");
    if (phone.startsWith("0")) {
      phone = "254" + phone.slice(1);
    }
    if (phone.length === 9 && /^[17]/.test(phone)) {
      phone = "254" + phone;
    }
    return phone;
  }

  /**
   * Validate phone and amount before sending.
   * Returns an error string or null if valid.
   */
  function validateInputs(phone, amount) {
    const PHONE_REGEX = /^254[17]\d{8}$/;
    const normalizedPhone = normalizePhone(phone);

    if (!PHONE_REGEX.test(normalizedPhone)) {
      return "Invalid M-Pesa number. Use format: 07XXXXXXXX or 254XXXXXXXXX.";
    }

    const amountNum = parseInt(amount, 10);
    if (isNaN(amountNum) || amountNum < 10) {
      return "Amount must be at least KES 10.";
    }
    if (amountNum > 150000) {
      return "Amount cannot exceed KES 150,000.";
    }
    if (!Number.isInteger(amountNum)) {
      return "Amount must be a whole number.";
    }

    return null;
  }

  // ─── XSS-safe transaction rendering ──────────────────────────
  /**
   * Renders transaction history using safe DOM APIs (no innerHTML with user data).
   */
  const renderTransactions = () => {
    // Clear container safely
    while (transactionsContainer.firstChild) {
      transactionsContainer.removeChild(transactionsContainer.firstChild);
    }

    if (transactions.length === 0) {
      const emptyDiv = document.createElement("div");
      emptyDiv.style.cssText =
        "text-align: center; color: var(--text-secondary); padding: 32px 0;";
      emptyDiv.textContent = "No recent transactions found.";
      transactionsContainer.appendChild(emptyDiv);
      return;
    }

    const sortedTransactions = [...transactions].sort(
      (a, b) => new Date(b.date) - new Date(a.date)
    );

    sortedTransactions.forEach((tx) => {
      const txCard = document.createElement("div");
      txCard.className = "transaction-card";

      // Left side: details
      const details = document.createElement("div");
      details.className = "transaction-details";

      const idSpan = document.createElement("span");
      idSpan.className = "transaction-id";
      idSpan.textContent = tx.id; // textContent = safe, no XSS

      const dateSpan = document.createElement("span");
      dateSpan.className = "transaction-date";
      dateSpan.textContent = formatDate(tx.date);

      details.appendChild(idSpan);
      details.appendChild(dateSpan);

      // Right side: amount + badge
      const statusDiv = document.createElement("div");
      statusDiv.className = "transaction-status";

      const amountSpan = document.createElement("span");
      amountSpan.className = "transaction-amount";
      amountSpan.textContent = formatCurrency(tx.amount);

      const badge = document.createElement("span");
      badge.className = `badge ${tx.status}`;
      badge.textContent = tx.status;

      statusDiv.appendChild(amountSpan);
      statusDiv.appendChild(badge);

      txCard.appendChild(details);
      txCard.appendChild(statusDiv);
      transactionsContainer.appendChild(txCard);
    });
  };

  // ─── Rate limiting (client-side debounce) ────────────────────
  let lastSubmitTime = 0;
  const SUBMIT_COOLDOWN_MS = 5000; // 5 seconds between submissions

  // ─── Status message helper ───────────────────────────────────
  function showStatus(type, message, autoDismissMs = 6000) {
    statusMessage.className = `status-message ${type}`;
    statusText.textContent = message;

    if (autoDismissMs > 0) {
      setTimeout(() => {
        statusMessage.className = "status-message hidden";
      }, autoDismissMs);
    }
  }

  // ─── Payment submission ──────────────────────────────────────
  paymentForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    // Client-side rate limiting
    const now = Date.now();
    if (now - lastSubmitTime < SUBMIT_COOLDOWN_MS) {
      const waitSec = Math.ceil(
        (SUBMIT_COOLDOWN_MS - (now - lastSubmitTime)) / 1000
      );
      showStatus(
        "error",
        `Please wait ${waitSec} second${waitSec > 1 ? "s" : ""} before retrying.`
      );
      return;
    }

    const rawPhone = phoneInput.value.trim();
    const rawAmount = amountInput.value.trim();

    // Validate inputs
    const validationError = validateInputs(rawPhone, rawAmount);
    if (validationError) {
      showStatus("error", validationError);
      return;
    }

    const normalizedPhone = normalizePhone(rawPhone);
    const amount = parseInt(rawAmount, 10);

    // Lock the button and record submit time
    lastSubmitTime = Date.now();
    payButton.classList.add("loading");
    payButton.disabled = true;

    // Show pending status
    showStatus("pending", "Initiating STK Push… Please wait.", 0); // no auto-dismiss

    try {
      const response = await fetch("/api/stk-push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: normalizedPhone, amount }),
      });

      const data = await response.json();

      if (!response.ok) {
        // Handle rate limit from server
        if (response.status === 429) {
          showStatus(
            "error",
            "Too many payment requests. Please wait a minute."
          );
        } else {
          showStatus(
            "error",
            data?.error || "Payment request failed. Please try again."
          );
        }

        // Record failed transaction
        transactions.unshift({
          id: generateTransactionId(),
          amount,
          date: new Date().toISOString(),
          status: "failed",
        });
        return;
      }

      // Success
      const txId =
        data?.transactionId || data?.data?.transactionId || generateTransactionId();

      transactions.unshift({
        id: txId,
        amount,
        date: new Date().toISOString(),
        status: "success",
      });

      showStatus(
        "success",
        `STK Push sent to ${rawPhone}. Check your phone and enter your M-Pesa PIN.`
      );
      amountInput.value = "";
    } catch (err) {
      console.error("Payment error:", err);
      showStatus(
        "error",
        "Network error. Please check your connection and try again."
      );

      transactions.unshift({
        id: generateTransactionId(),
        amount,
        date: new Date().toISOString(),
        status: "failed",
      });
    } finally {
      payButton.classList.remove("loading");
      payButton.disabled = false;
    }
  });
});
