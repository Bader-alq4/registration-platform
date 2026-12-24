# Registration Platform

A full-stack registration and payment system for youth sports tryouts. Players create an account, verify their email, register for a tryout, and pay online. Admins review registrations, mark attendance, and decide who made the team.

This started as the real system I built for a youth basketball club. This repo is a cleaned-up, public version of that project: all real names, emails, and club branding have been replaced with fake test data so it's safe to run and look through. No real person's information is in this codebase.

![Login page](docs/screenshots/01-login.jpg)

## What it does

- Account creation with email verification (the verification link has to be clicked before you can log in)
- JWT auth with access and refresh tokens, httpOnly cookies, and token rotation
- Tryout registration with a choice of cash or card payment
- Real Stripe Checkout integration (test mode) with webhook handling
- An admin dashboard to review registrations, mark attendance, and set results per player
- Automatic "selected" / "not selected" emails sent from the admin dashboard
- Password reset, also by email
- Rate limiting, Helmet, CORS, and structured logging (Pino) on the backend
- Sentry error tracking, Stripe, and Resend are all wired in for real, but everything degrades gracefully if you don't set up accounts for them (see below)

## Tech stack

**Backend:** Node, Express, PostgreSQL (`pg`), JWT, bcrypt, Stripe, Resend, Pino, Sentry, Helmet
**Frontend:** React (Vite), Tailwind CSS v4, React Router, Axios
**Infra:** Docker Compose for local Postgres, `node-pg-migrate` for schema migrations, Jest for backend tests, GitHub Actions for CI

## Getting started

You'll need Node 18+, Docker, and the Stripe CLI if you want to test payments end to end (optional, see below).

### 1. Clone and install

```bash
git clone git@github.com:Bader-alq4/registration-platform.git
cd registration-platform
cd backend && npm install
cd ../frontend && npm install
```

### 2. Start Postgres

From the repo root:

```bash
docker-compose up -d
```

### 3. Set up your environment files

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

The defaults in `backend/.env.example` already match the Postgres container from step 2, so you shouldn't need to change `DATABASE_URL`. You do need to set `JWT_SECRET` and `REFRESH_TOKEN_SECRET` to any long random string, for example:

```bash
openssl rand -hex 32
```

Everything else (Stripe, Resend, Sentry) is optional for getting the app running. More on that below.

### 4. Run migrations and seed the database

```bash
cd backend
npm run migrate:up
npm run seed
```

The seed script wipes and repopulates the database with fake test accounts and a handful of sample tryout registrations, so the admin dashboard has something to look at right away.

### 5. Run it

In one terminal:

```bash
cd backend
npm run dev
```

In another:

```bash
cd frontend
npm run dev
```

The frontend runs at `http://localhost:5173`, the backend at `http://localhost:5000`.

## Test accounts

The seed script creates these for you:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@example.com` | `AdminPass123!` |
| Player (already registered) | `player@example.com` | `PlayerPass123!` |

You can also register a brand new account through the UI, since that's the main flow this project demonstrates.

## Paying with Stripe (test mode)

Payments run through actual Stripe Checkout in test mode, not a mock. To try it:

1. Get test API keys from the [Stripe dashboard](https://dashboard.stripe.com/test/apikeys) and put the secret key in `backend/.env` as `STRIPE_SECRET_KEY`.
2. To receive webhook events locally, install the [Stripe CLI](https://stripe.com/docs/stripe-cli) and run:
   ```bash
   stripe listen --forward-to localhost:5000/api/payments/webhook
   ```
   It will print a webhook signing secret, paste that into `STRIPE_WEBHOOK_SECRET` in `backend/.env`.
3. On the checkout page, use Stripe's standard test card: `4242 4242 4242 4242`, any future expiry date, any 3-digit CVC, and any postal code.

If you skip the Stripe setup entirely, cash payment still works fine, you just won't be able to test the card flow.

![Stripe test checkout](docs/screenshots/07-stripe-checkout.jpg)

## How email and verification work

There's no mock inbox here. The backend always builds a real HTML email, and what happens to it depends on whether `RESEND_API_KEY` is set in `backend/.env`:

- **Not set (the default):** the full email is printed to the backend's console log instead of being sent anywhere. This is what lets you run the whole flow, including verification, without needing a Resend account.
- **Set:** the email actually goes out through the [Resend](https://resend.com) API.

Account verification works like this: on signup, the backend generates a random token, hashes it, and stores only the hash in the database. The raw token goes out in the verification link. When you click the link, the backend hashes whatever's in the URL and checks it against the stored hash, so the database never holds a usable token on its own. Password reset tokens work the same way, except they expire after an hour. Verification links don't expire.

If you want to see a real email arrive in an inbox, sign up for a free Resend account, drop the API key into `backend/.env`, and register a new account with an email address you control.

![Verification email](docs/screenshots/04-verification-email.jpg)

## Running tests

```bash
cd backend
npm test
```

This spins up a separate test database automatically and runs the full suite (auth, tryouts, admin actions, and the Stripe webhook handler with a signed test payload).

## A quick tour

**Register an account:**

![Register form](docs/screenshots/02-register.jpg)

**Check your email for a verification link:**

![Check your email](docs/screenshots/03-check-email.jpg)

**Click it, and you're verified:**

![Email verified](docs/screenshots/05-email-verified.jpg)

**Once verified, log in and register for tryouts:**

![Dashboard](docs/screenshots/06-dashboard.jpg)

**Pay the tryout fee, then your dashboard updates automatically:**

![Dashboard after payment](docs/screenshots/08-dashboard-paid.jpg)

**Admins see every registration in one table:**

![Admin dashboard](docs/screenshots/09-admin-tryouts.jpg)

**And can drill into a single player to review their details, mark attendance, and set a result:**

![Player details](docs/screenshots/10-admin-player-details.jpg)

## A note on this being a portfolio project

I built the original version of this for a real club, and this repo is a scrubbed, standalone copy meant to show the work, not to run as anyone's actual system. A few things reflect that:

- Seed data and test registrations use obviously fake names and `@example.com` addresses.
- There's no real club name, logo, or branding anywhere in the code.
- Stripe keys in `.env.example` are placeholders; only Stripe's own published test keys and test card numbers are ever referenced.
- Nothing here talks to a real email provider unless you deliberately set one up.

If you want a longer walkthrough, here's a [short demo video](https://www.loom.com/share/a33a5d323d4c44009416b2ebdadb3789).
