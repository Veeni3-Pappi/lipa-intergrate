
// Mock Transaction History Database
let transactions = [
    { id: "QWE7890RTY", amount: 1500, date: new Date(Date.now() - 3600000 * 2).toISOString(), status: "success" },
    { id: "ASD4560FGH", amount: 250, date: new Date(Date.now() - 3600000 * 24).toISOString(), status: "success" },
    { id: "ZXC1230VBN", amount: 5000, date: new Date(Date.now() - 3600000 * 48).toISOString(), status: "failed" },
];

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

    // Toggle Views
    const toggleView = (viewToShow, viewToHide) => {
        viewToHide.classList.remove("active");
        setTimeout(() => {
            viewToHide.classList.add("hidden");
            viewToShow.classList.remove("hidden");
            // Trigger reflow to restart transition
            void viewToShow.offsetWidth;
            viewToShow.classList.add("active");
        }, 300); // Matches CSS transition duration
    };

    historyButton.addEventListener("click", () => {
        renderTransactions();
        toggleView(historyView, paymentView);
    });

    backButton.addEventListener("click", () => {
        toggleView(paymentView, historyView);
    });

    // Formatting Utilities
    const formatCurrency = (amount) => {
        return new Intl.NumberFormat('en-KE', {
            style: 'currency',
            currency: 'KES',
            minimumFractionDigits: 0
        }).format(amount);
    };

    const formatDate = (dateString) => {
        const options = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' };
        return new Date(dateString).toLocaleDateString('en-KE', options);
    };

    const generateTransactionId = () => {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let id = '';
        for (let i = 0; i < 10; i++) {
            id += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return id;
    };

    // Render Transaction History
    const renderTransactions = () => {
        transactionsContainer.innerHTML = '';
        
        if (transactions.length === 0) {
            transactionsContainer.innerHTML = `
                <div style="text-align: center; color: var(--text-secondary); padding: 32px 0;">
                    No recent transactions found.
                </div>
            `;
            return;
        }

        // Sort descending
        const sortedTransactions = [...transactions].sort((a, b) => new Date(b.date) - new Date(a.date));

        sortedTransactions.forEach(tx => {
            const txElement = document.createElement("div");
            txElement.className = "transaction-card";
            txElement.innerHTML = `
                <div class="transaction-details">
                    <span class="transaction-id">${tx.id}</span>
                    <span class="transaction-date">${formatDate(tx.date)}</span>
                </div>
                <div class="transaction-status">
                    <span class="transaction-amount">${formatCurrency(tx.amount)}</span>
                    <span class="badge ${tx.status}">${tx.status}</span>
                </div>
            `;
            transactionsContainer.appendChild(txElement);
        });
    };

    // Handle Payment Submission
    paymentForm.addEventListener("submit", (e) => {
        e.preventDefault();
        
        const phoneInput = document.getElementById("phone-number").value;
        const amountInput = parseFloat(document.getElementById("amount").value);

        // Reset state
        statusMessage.className = "status-message hidden";
        payButton.classList.add("loading");
        payButton.disabled = true;

        // Show pending
        statusMessage.classList.remove("hidden");
        statusMessage.classList.add("pending");
        statusText.textContent = "Initiating STK Push... Please wait.";

        // Simulate API call and STK Push delay
        setTimeout(() => {
            payButton.classList.remove("loading");
            payButton.disabled = false;
            
            // Randomly succeed or fail for demo purposes (80% success)
            const isSuccess = Math.random() < 0.8;
            const newTx = {
                id: generateTransactionId(),
                amount: amountInput,
                date: new Date().toISOString(),
                status: isSuccess ? "success" : "failed"
            };

            transactions.unshift(newTx); // Add to local mock DB

            statusMessage.className = `status-message ${newTx.status}`;
            if (isSuccess) {
                statusText.textContent = `Success! STK push sent to ${phoneInput}. Enter your PIN to complete.`;
                document.getElementById("amount").value = ""; 
            } else {
                statusText.textContent = "Payment failed. The user cancelled the STK Push or it timed out.";
            }

            // Hide the status message after 6 seconds
            setTimeout(() => {
                statusMessage.className = "status-message hidden";
            }, 6000);

        }, 2500); // 2.5s artificial delay
    });
});
