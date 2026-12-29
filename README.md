# ✦ Viv's Vault

A personal budget tracker: one place to see where my money comes from and where it goes.
It's built for one person (me), and it's locked behind a password plus Face ID / Touch ID.

> Screenshots use made-up sample data.

![Dashboard](docs/screenshots/dashboard.png)

## What it does

- **Cash flow:** follows each paycheck into taxes, investments and spending.
- **Transactions:** everything from my banks in one list. Each one can be recategorized, split with friends, or left out of the budget.
- **Subscriptions:** finds repeating charges automatically and shows what's due next.
- **Budgets and buckets:** weekly, monthly or yearly budgets, plus yearly pots for travel, concerts and shopping.
- **Savings and net worth:** what I'm investing, and where my net worth is heading.
- **Rules:** renames and categorizes new transactions automatically.
- **Taxes:** estimates taxes from take-home pay.

| Transactions | Subscriptions |
|---|---|
| ![Transactions](docs/screenshots/transactions.png) | ![Subscriptions](docs/screenshots/subscriptions.png) |

| Spending | Budgets |
|---|---|
| ![Spending](docs/screenshots/spending.png) | ![Budgets](docs/screenshots/budgets.png) |

| Savings | Net worth |
|---|---|
| ![Savings](docs/screenshots/savings.png) | ![Net worth](docs/screenshots/net-worth.png) |

## How it stays private

- **Read-only bank access.** Banks connect through [Plaid](https://plaid.com) with read-only access. The app can see balances and transactions but can't move money or place trades.
- **Only I can get in.** Signing in takes a password plus a passkey (Face ID / Touch ID), and there's no sign-up page.
- **No secrets in this repo.** API keys and data live only on the server. A pre-commit check and GitHub secret scanning block accidental commits.

## Built with

React, TypeScript and Vite on the front end; Hono and Postgres on the server. Setup steps are in [DEPLOY.md](DEPLOY.md).
