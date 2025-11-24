# Moar Telegram Bot (mini reference)

A small, no-frills Telegram control layer for the Moar protocol. It focuses on UX and wiring: monitoring, a simple “open position” dialog, a manual rebalance, and a toggle to stop rebalances. Protocol calls are purposefully abstracted into tiny stubs under `src/protocol/` so you can plug in your own logic or SDK.

I originally built this for myself to keep positions under control from the phone, then cleaned it up so others can reuse the idea. It’s intentionally simple, readable, and easy to adapt.

## What’s inside

- **`src/index.ts`** — long‑polling bot with inline buttons, basic dialog, monitoring loop.
- **`src/protocol/*`** — stubs you should replace with real calls:
  - `open.ts` — `executeOpenPosition({ collateralUSDC, leverage })`
  - `rebalance.ts` — `executeRebalance()`, plus a simple stop toggle
  - `monitoring.ts` — `getMonitoringSnapshot(wallet)`
  - `pnl.ts` — `walletAccountPositionPnL(wallet, pool)`
- **`src/config.ts`** — all environment variables in one place.
- **`src/utils/logger.ts`** — tiny logger; WARN/ERRORs can be forwarded to Telegram.

## Requirements

- Node.js 18+ (oh my;) (for global `fetch`)
- A Telegram bot token and a chat ID (bot must be able to DM that chat)

## Quick start

0) Create a Telegram bot (once)

- Open @BotFather in Telegram.
- Send `/newbot`, follow the prompts to set the bot name and username (must end with `bot`).
- Copy the HTTP API token — this is your `TELEGRAM_BOT_TOKEN`.
- Start a chat with your new bot and press “Start” (so it can message you).
- Find your `TELEGRAM_CHAT_ID`:
  - The simplest way is to send any message to the bot and then run:
    ```bash
    TOKEN=YOUR_TOKEN_HERE
    curl -s -X POST https://api.telegram.org/bot$TOKEN/getUpdates | jq .
    ```
  - Look for `message.chat.id` in the output and put that number into `.env`.

1) Install deps

```bash
npm i
# or
yarn
```

2) Prepare environment

Copy `.env.example` to `.env` and fill in the values:

```
TELEGRAM_BOT_TOKEN=...
TELEGRAM_CHAT_ID=123456789   # the chat authorized to operate the bot

RPC_URL=...                  # if your protocol uses an RPC endpoint
APTOS_PRIVATE_KEY=...
APTOS_WALLET_ADDRESS=...

POOL_ADDRESS=...
USD1_ADDRESS=...
USDC_ADDRESS=...
APT_ADDRESS=...

MONITOR_POLL_MS=30000        # default 30s
```

3) Run in dev mode (TypeScript via tsx)

```bash
npm run dev
# the bot starts long‑polling and shows a sync message in the chat
```

4) Build and run JS

```bash
npm run build
npm start
```

## What the bot does

- **Monitoring**
  - Inline buttons: start/stop.
  - Periodic snapshot to chat: PnL, price, APR/leverage, in‑range status, etc. (data comes from your stubs).
- **Open position**
  - Small FSM in chat: amount → leverage → confirm.
- **Rebalance**
  - Manual trigger + a “Stop RB” toggle that blocks calls while enabled.
- **Logging**
  - `logger.setNotifier()` forwards WARN/ERROR messages to Telegram (handy for ops).

## Adapting to real protocol

Replace the stubs in `src/protocol/*` with your actual SDK calls. Signatures are intentionally small and strongly typed so the integration stays straightforward. If you need additional fields — extend the types, then adjust `src/index.ts` messages accordingly.

A common pattern is to keep `src/index.ts` stable and evolve only the protocol layer.

## Notes on safety and ops

- This example authorizes a single chat via `TELEGRAM_CHAT_ID`. For multi‑user access, add your own auth layer or roles.
- The bot never logs secrets, but do treat your `.env` carefully. Don’t commit it.
- If you hit RPC or Telegram rate limits, consider short exponential backoff and/or a provider with an API key. The example already uses small timeouts and basic error handling.
- If you need an emergency‑close: add a new callback button and wire it to your transaction. It’s a small change next to `rebalance`.

## Commands and buttons

- `/start` — shows the control panel.
- Inline buttons:
  - `▶️ Start monitor` / `⏹ Stop monitor`
  - `🟢 Open` — starts the dialog (amount → leverage → confirm)
  - `🔄 Rebalance` — executes `executeRebalance()`
  - `🛑 Stop RB` — toggles a local stop flag

## Project scripts

- `npm run dev` — run TypeScript directly with tsx (fast dev loop)
- `npm run build` — emit JS into `dist/`
- `npm start` — run `dist/index.js`

## FAQ

- “Why long‑polling and not webhooks?” — Long‑polling keeps the example self‑contained and easy to run locally. Switching to webhooks is trivial once you’re ready to deploy behind HTTPS.
- “Can I swap the UI language?” — Absolutely. All user‑facing strings live in `src/index.ts`.
- “How do I extend the monitoring block?” — Enrich the snapshot types in `src/protocol/*` and format the new fields in the message body.

---
If something feels rough around the edges, it’s by design: the goal here is clarity over cleverness. Treat this repo as a starting point — fork, bend, ship.
