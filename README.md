# Braiins-Lean V1 💎

Advanced Orchestrator for **Braiins Spot Mining** and **BTCPay Greenfield** settlements. This v1 release focuses on capital efficiency, automated hashrate acquisition, and robust revenue tracking for premium mining operations.

## 🚀 Key Features

*   **Braiins Spot Mining Engine**: Advanced client with hashrate conversion (EH/PH/TH/GH), automatic price adjustment, and Vercel KV caching for market settings.
*   **BTCPay Greenfield Integration**: Complete invoice lifecycle management, secure HMAC webhook verification, and real-time settlement tracking.
*   **Aureo Referral System**: Multi-tier commission structure (Bronze to Platinum) with automated link generation and HMAC signature validation.
*   **Global State Management**: Centralized `StateService` with Vercel KV persistence, event logging, and state snapshots for backup/restore.
*   **LEDN Capital Optimizer**: CLI manager for BTC/LTV optimization based on smart money price zones (Accumulation, Neutral, Distribution).
*   **Premium Web Interface**: Next.js 14 `app` router architecture with:
    *   **AuthProvider**: Role-based access control (Admin, Operator, Viewer).
    *   **Dynamic Navigation**: Responsive layout with glassmorphism and real-time status indicators.
    *   **Toaster Notifications**: Feedback for all system operations.

## 📁 Project Structure

*   `/app`: Next.js 14 App Router (Layouts, Pages, API Routes).
    *   `/app/api`: HTTP endpoints for webhooks (BTCPay/Aureo) and system crons.
*   `/components`:
    *   `/layout`: Main UI components like `Navigation`.
    *   `/providers`: `AuthProvider` and other React contexts.
*   `/lib`: Core business logic and API clients.
    *   `braiins-client.ts`: Enhanced Braiins Spot Mining client.
    *   `btcpay-client.ts`: Advanced BTCPay Server interface.
    *   `aureo-referral.ts`: Referral tracking and commission service.
    *   `state.ts`: Global system state service with KV persistence.
*   `/scripts`:
    *   `ledn-manager.ts`: Powerful CLI tool for capital management.

## 🛠️ Installation & Setup

1.  **Environment Variables**:
    Copy `.env.example` to `.env.local` and configure your credentials.
    ```bash
    cp .env.example .env.local
    ```
    *   **Braiins**: `BRAIINS_API_KEY`, `BRAIINS_API_URL`
    *   **BTCPay**: `BTCPAY_API_KEY`, `BTCPAY_STORE_ID`, `BTCPAY_WEBHOOK_SECRET`
    *   **Aureo**: `AUREO_API_KEY`, `AUREO_API_SECRET`, `AUREO_WEBHOOK_SECRET`
    *   **Storage**: `KV_URL` (Vercel KV)

2.  **Install Dependencies**:
    ```bash
    npm install
    ```

3.  **Run Development Server**:
    ```bash
    npm run dev
    ```

## 📊 LEDN Manager CLI

The system includes a command-line tool for managing capital and monitoring market conditions:

*   `npm run ledn:analyze` — Market analysis and LTV recommendation.
*   `npm run ledn:monitor` — Real-time price tracking and zone alerts.
*   `npm run ledn:position` — Check current debt, collateral, and health factor.
*   `npm run ledn:borrow` — Borrow against collateral at optimal LTV.
*   `npm run ledn:deposit` / `npm run ledn:withdraw` — Manual capital movements.

## 🛡️ License

Proprietary - Aureo-Braiins Integration Lab
