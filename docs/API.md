# API reference

Every route is under `/api`. In Docker, the API is at `http://localhost:4000/api`. Bodies are JSON.

- Routes marked **auth** require a session cookie, which you get from register or login.
- Routes marked **idem** require an `Idempotency-Key: <uuid>` header. Sending the same key again returns the first response and moves no money.

To understand why the API behaves this way, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Auth and profile

| Method | Path | | Description |
|---|---|---|---|
| GET | `/health` | | Liveness check |
| POST | `/auth/register` | | `{ email, username, displayName, password }`. Creates the user and wallet and starts a session (201) |
| POST | `/auth/login` | | `{ email, password }`. Starts a new session |
| POST | `/auth/logout` | | Destroys the session (204) |
| GET | `/auth/me` | auth | The current user, or 401 |
| PATCH | `/me` | auth | `{ displayName }` |

## Wallet

| Method | Path | | Description |
|---|---|---|---|
| GET | `/wallet` | auth | Balance |
| POST | `/wallet/topups` | auth, idem | `{ amountKobo }`, from NGN 100 to NGN 1,000,000 (201) |
| GET | `/wallet/transactions?cursor=` | auth | Paginated ledger history for this wallet |

All amounts are integers in kobo (NGN 1 = 100 kobo).

## Users

| Method | Path | | Description |
|---|---|---|---|
| GET | `/users/search?q=` | auth | Username prefix or exact email. At most 10 results, never includes you, never returns emails |

## Circles and rounds

| Method | Path | | Who | Description |
|---|---|---|---|---|
| GET | `/circles` | auth | | My circles and pending invites |
| POST | `/circles` | auth | | `{ name, contributionKobo, memberCount, frequency }`. The creator becomes organizer, in position 1 (201) |
| GET | `/circles/:id` | auth | member | Members, statuses, payout order, rounds, current round contributions |
| POST | `/circles/:id/invites` | auth | organizer, forming | `{ usernameOrEmail }` (201) |
| POST | `/circles/:id/invites/accept` | auth | invitee | Accept an invite |
| POST | `/circles/:id/invites/decline` | auth | invitee | Decline an invite (204) |
| POST | `/circles/:id/leave` | auth | member, forming | Leave the circle (204) |
| PUT | `/circles/:id/payout-order` | auth | organizer, forming | `{ userIds }`: every accepted member, in payout order |
| POST | `/circles/:id/start` | auth | organizer | Needs every seat accepted. Opens round 1 |
| POST | `/circles/:id/cancel` | auth | organizer, forming | Cancel the circle |
| POST | `/circles/:id/rounds/current/contributions` | auth, idem | member | Pay my share of the open round (201) |
| POST | `/circles/:id/rounds/current/payout` | auth, idem | organizer | Release a funded round to its recipient |

## Errors

Every error uses one shape:

```json
{ "error": { "code": "ROUND_NOT_FUNDED", "message": "Human readable message", "details": {} } }
```

| Status | Meaning | Example codes |
|---|---|---|
| 400 | Validation failed | `VALIDATION_FAILED`, `INVALID_JSON`, `IDEMPOTENCY_KEY_REQUIRED` |
| 401 | Not logged in, or wrong credentials | `UNAUTHORIZED`, `INVALID_CREDENTIALS` |
| 403 | Not allowed (for example, a non-organizer releasing a payout) | `FORBIDDEN` |
| 404 | Not found, or not a member of the circle | `NOT_FOUND` |
| 409 | Wrong state | `ALREADY_CONTRIBUTED`, `ROUND_NOT_FUNDED`, `CIRCLE_NOT_READY`, `ALREADY_MEMBER`, `EMAIL_TAKEN` |
| 422 | Business rule broken | `INSUFFICIENT_FUNDS`, `IDEMPOTENCY_KEY_REUSED` |
| 429 | Too many login or register attempts | `RATE_LIMITED` |

## Postman collection

`postman/ajo.postman_collection.json` runs through the API as a story. Run the folders in order:

| Folder | What it shows |
|---|---|
| **Auth** | Health check. `GET /auth/me` returns 401 before login. Log in as Ada. Read and update the profile, including a 400 validation error |
| **Wallet** | Balance and a top-up. **The same top-up is retried with the same key, and no money moves twice.** Also a too-small top-up (400) and the transaction history |
| **Users** | Search people to invite |
| **Circles** | List circles. The Office Ajo id is saved into a collection variable. Create a circle, invite Bola, try to start before the seats are filled (409), then cancel |
| **Rounds** | Ada pays (201), then pays again (409). Release before everyone has paid (409). Chioma pays, then tries to release (403, organizer only). Ada releases the payout. Log out, then `/auth/me` returns 401 |

The Rounds folder changes data. To run it a second time, reset the database first (see the README).
