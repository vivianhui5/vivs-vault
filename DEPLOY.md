# Putting Viv's Vault online

The code lives on GitHub. It's public, and that's fine because it contains no secrets.
The app runs on **Render**, and your data lives in a **Neon** Postgres database. Both are free.
You get one https link that works on any device. Anyone can open the sign-in page, but only your
password plus your passkey (Face ID / Touch ID) gets past it.

Why not GitHub Pages: Pages only serves public files. It can't keep Plaid keys secret,
store your data or check a password, so anything it hosted would be readable by anyone.

Secrets are set only in Render's dashboard and in your local `.env`. Git ignores `.env`,
and a pre-commit check blocks it.

## 1. Push the code to GitHub

1. On github.com, create a new **empty** repository (no README), e.g. `vivs-vault`.
2. In Terminal:
   ```bash
   cd ~/Desktop/rocket-money/vivs-vault
   git init
   npm install                      # also turns on the secret-blocking pre-commit check
   git add .
   npm run check-secrets -- --all   # should say no secrets found
   git commit -m "Viv's Vault"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/vivs-vault.git
   git push -u origin main
   ```
3. On GitHub, open the repo's **Settings → Code security**. Turn on **Secret scanning** and **Push protection**.

## 2. Make the database (Neon)

1. Sign up at neon.tech and create a project.
2. Copy the **connection string** (`postgresql://…?sslmode=require`). It's a secret: keep it in your password manager.

## 3. Get Plaid keys

1. Sign up at dashboard.plaid.com.
2. Under **Developers → Keys**, copy your `client_id` and secret.
3. Fill in the dashboard's **Company profile** and **Application profile**. OAuth banks such as
   Bank of America, Capital One and Schwab won't connect until those are done, and some take a few days to approve.
4. Request **Production** access so you can link your real banks. Until it's approved, use the Sandbox secret with `PLAID_ENV=sandbox` to try the app with test banks.

The app only ever asks Plaid for Transactions and Investments. Both are read-only: they can't move money or place trades.

## 4. Make an encryption key

```bash
npm run gen-secret
```
Save the output in your password manager. If you lose it, you have to re-link your banks.

## 5. Deploy on Render

1. Sign in at render.com with GitHub. Choose **New → Blueprint** and pick your repo. Render reads `render.yaml`.
2. Fill in the values it asks for:
   - `APP_ORIGIN`: `https://vivs-vault.onrender.com`, or whatever address Render shows for your service (no trailing slash)
   - `DATABASE_URL`: the Neon connection string
   - `ENCRYPTION_KEY`: the key from step 4
   - `PLAID_CLIENT_ID` and `PLAID_SECRET`
   - `PLAID_REDIRECT_URI`: your `APP_ORIGIN` + `/plaid-oauth`, e.g. `https://vivs-vault.onrender.com/plaid-oauth`.
     In the Plaid dashboard, add this exact address under **Developers → API → Allowed redirect URIs**.
     It lets banks that use their own sign-in page (Bank of America, Capital One, Schwab) send you back
     to the app, which you need when linking from a phone.
   - (`PLAID_ENV` is preset to `production`. Change it to `sandbox` while you're on Sandbox keys.)
3. Deploy. If the final address differs from what you put in `APP_ORIGIN`, fix it under **Environment** and redeploy.

The free plan sleeps after about 15 idle minutes, so the first visit after a break takes up to a minute.

## 6. Create your login

On your laptop, set up the login against the online database:

```bash
cp .env.example .env
```
Open `.env` and paste in `DATABASE_URL` and `ENCRYPTION_KEY`. Git ignores this file, and the commit check blocks it. Then:

```bash
npm run owner:setup
```
Pick a password (8+ characters) and note the one-time setup code it prints.
Within 30 minutes, open your Render link, choose **Set up Face ID**, and enter the password and the code.

## 7. Use it on your other devices

- **iPhone, iPad, other Macs** on the same Apple ID: the passkey syncs through iCloud Keychain. Just sign in.
- **Anything else, or if your passkey doesn't show up** (for example, it was saved in Chrome's Google account rather than iCloud): on a device where you're signed in, open **Accounts → Sign-in → Add another device** for a one-time code. On the new device, tap **New device? Set up Face ID here** and enter your password and the code. The code works once, for 10 minutes.
- Lost a device? Remove it under **Accounts → Sign-in**, or run `npm run owner:setup` again to start over.

## 8. Connect your banks

**Accounts → Connect an account** handles Bank of America, Capital One, Marcus and Schwab. Schwab's brokerage and IRA come along with it.
If a 401(k) site that only holds retirement accounts doesn't show up, use **Can't find your 401(k) provider?** under your accounts.
