# Ajo

A digital **ajo**, also called a rotating savings circle. Members top up a simulated naira wallet, form a circle with other users, and each pay a fixed amount every round. Each round, one member takes the whole pot.

I built this for the Abbey FullStack Engineer Challenge. The stack is React + Express + PostgreSQL, in TypeScript throughout.

| Requirement | In this app |
|---|---|
| Authentication | Register, log in and log out, with server-side sessions stored in Postgres |
| Accounts | Each user has a profile, a naira wallet and a transaction history |
| Relationships | Circles: invite users, accept or decline, organizer and member roles, a shared payout order |

## Demo videos

- **Browser demo:** https://cap.so/s/v2mbwk7j5ms8qz8
- **API demo (Postman):** https://cap.so/s/qrpgwxhcw3b1zjf

---

## Run it

**You need:** Docker Desktop.

```bash
git clone https://github.com/richardsaseun14/ajo-abbeybank.git
cd ajo-abbeybank
docker compose up --build
```

The first build takes a few minutes. Once the containers are healthy:

- **App:** http://localhost:5173
- **API:** http://localhost:4000/api. The health check is at `/api/health`.

The API applies migrations and seeds demo data on start. The seed only runs if the database is empty.

To start again from a clean database:

```bash
docker compose down -v && docker compose up --build
```

## Log in

All demo accounts use the password **`Password123!`**.

| Email | Who | What is waiting for them |
|---|---|---|
| `ada@demo.ng` | Ada | Organizer of **Office Ajo** (active, round 2 open, Ada has not paid yet). She also has an invite to **Family Savings** |
| `tunde@demo.ng` | Tunde | Received the round 1 payout. Organizer of **Family Savings** (forming) |
| `chioma@demo.ng` | Chioma | Member of Office Ajo, has not paid round 2 yet |
| `bola@demo.ng` | Bola | Has joined Family Savings |

**A quick tour:**
1. Log in as Ada. Top up the wallet, accept the Family Savings invite, and pay her share in Office Ajo.
2. In a private window, log in as Chioma and pay her share.
3. Back as Ada, click **Release payout**. Round 3 opens.

## Postman

1. Import `postman/ajo.postman_collection.json` and `postman/ajo.postman_environment.json`.
2. Select the **Ajo local** environment.
3. Run the folders in order: Auth, Wallet, Users, Circles, Rounds. Postman keeps the session cookie between requests.

The Rounds folder changes data. Reset the database before running it a second time.

---

## Local development (optional)

To run with hot reload, use **Node.js 22 or later**. Postgres still runs in Docker.

```bash
npm install
cp .env.example .env                    # the defaults work as-is
docker compose up -d --wait postgres    # Postgres on localhost:5433
npm run db:migrate && npm run db:seed
npm run dev                             # API on :4000, web on :5173
```

If the full Docker stack is running, stop it first (`docker compose stop api web`) to free ports 4000 and 5173.

| Command | What it does |
|---|---|
| `npm test` | Unit and integration tests in every workspace. Needs Postgres running |
| `npm run typecheck` | TypeScript checks in every workspace |
| `npm run e2e` | Playwright browser journey. Run `npx playwright install chromium` once first |
| `npm run db:reset` | Wipes the database, then migrates and seeds again |

All tests currently pass: 156 API tests (93% line coverage), 24 web tests and 27 shared tests.

## Learn more

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how it is built and why. Covers the system diagram, repository layout, circle and round rules, the double-entry ledger, locking and idempotency, security, testing, trade-offs, and what I would do next.
- [docs/API.md](docs/API.md): every endpoint, the error format and status codes, and what each Postman folder demonstrates.
