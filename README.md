# LendLoop

**Borrow what you need. Lend what you don't.** A tool library for your street: neighbours list drills, ladders and hedge trimmers, ask to borrow each other's, and track who has what — without sharing an address until a loan is approved.

Stack: **Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Clerk · Convex · n8n**.

---

## 1. Overview & architecture

| Layer | What it does |
|---|---|
| **Next.js** (`app/`) | UI only. Public landing (tool name + category only), signed-in pages, admin dashboard. Hides buttons the user can't use, but never decides permissions. |
| **Clerk** | Sign-in. Issues the JWT Convex verifies. `publicMetadata.role` (`user` \| `admin`) is synced to Convex by a signed webhook. |
| **Convex** (`convex/`) | Database, business rules and permissions. Every public function starts with an auth helper from `convex/lib/auth.ts`. |
| **n8n** (`n8n/`) | Notifications and daily overdue reminders, talking to Convex through HMAC-signed webhooks in both directions. |

### Folder structure

```
app/
  page.tsx                    public landing + read-only list (name + category only)
  (app)/layout.tsx            session check (server) + user bootstrap
  (app)/tools                 browse, search, filter, ask to borrow, report
  (app)/my-tools              "My listings": CRUD for my tools
  (app)/my-requests           loans I asked for (+ pickup details once approved)
  (app)/incoming              requests on my tools: approve / decline / (picked up) / returned
  (app)/admin                 admin dashboard (server-gated): all loans, remove/suspend listings, Trusted Lender, reports, audit log
components/                   UI (shadcn-style primitives in components/ui)
convex/
  schema.ts                   tables, indexes, shared validators
  lib/auth.ts                 requireUser, requireRole, assertOwnerOrAdmin
  lib/hmac.ts                 sign / verify, constant-time compare
  lib/loanState.ts            loan state machine (pure)
  lib/privacy.ts              pickup-instruction projection (pure)
  tools.ts loans.ts users.ts admin.ts
  notifications.ts            outbound webhook (internalAction, retries)
  automation.ts               internal handlers for inbound n8n calls
  http.ts                     POST /webhooks/n8n, POST /webhooks/clerk
n8n/
  lendloop-workflow.json      loan events + daily reminders
  lendloop-error-workflow.json
tests/                        Vitest (+ convex-test)
```

### Data model

| Table | Purpose |
|---|---|
| `users` | Clerk mirror: `clerkId`, `displayName` (first name only), private `email`, `role` (`user`/`admin`), `trustedLender` |
| `tools` | Name, category, condition, description + private `pickupInstructions`, approximate `region`, `status` (`available`/`borrowed`/`unavailable`), `suspended` |
| `loans` | `toolId`, `ownerId` (denormalised), `borrowerId`, ISO dates, `status`, `overdueAt` |
| `reports` | Listing reports and loan disputes, resolved by admins |
| `auditLogs` | Append-only: actor, action, entity id — no personal data |
| `reminders` | `idempotencyKey = loanId:dateKey` → max one reminder per loan per day |
| `automationEvents` | What the automation did for each loan, shown on the loan card |
| `webhookReceipts` | Signatures already used, to drop exact replays inside the 5-minute window |

### Loan state machine

```mermaid
stateDiagram-v2
  [*] --> pending: borrower requests
  pending --> approved: owner approves
  pending --> rejected: owner declines
  pending --> cancelled: borrower cancels
  approved --> picked_up: owner confirms handover (optional)
  approved --> returned: owner marks returned
  picked_up --> returned: owner marks returned
```

A request or approval is refused if its dates overlap a loan that is already `approved` or `picked_up` for the same tool. `overdue` is a flag on a loan that is still out (`approved` or `picked_up`) past its end date (set by n8n or derived from the date), not a separate state, so the machine stays small.

### Convex ⇄ n8n

```mermaid
sequenceDiagram
  autonumber
  participant UI as Next.js
  participant CX as Convex
  participant N8 as n8n
  participant P as Neighbour (email)

  UI->>CX: loans.transition({ loanId, action: "approve" })
  CX->>CX: requireUser → owner? → state machine → write + audit
  CX-->>CX: scheduler.runAfter(0, notifications.send)
  CX->>N8: POST /webhook/lendloop-events<br/>X-LendLoop-Timestamp + X-LendLoop-Signature
  N8->>N8: |now − ts| ≤ 300 s, HMAC-SHA256, timingSafeEqual
  N8->>P: "Your request was approved"
  N8-->>CX: 200 (else retry 10 s / 20 s / 40 s, then notification_failed)

  Note over N8: Daily at 09:00
  N8->>CX: POST /webhooks/n8n { type: "overdue.list" } (signed)
  CX-->>N8: [{ loanId, toolTitle, endDate, borrower{firstName,email} }]
  N8->>P: Return reminder
  N8->>CX: POST /webhooks/n8n { type: "reminder.recorded", loanId, dateKey } (signed)
  CX->>CX: idempotencyKey = loanId:dateKey → insert once
  N8->>CX: POST /webhooks/n8n { type: "loan.overdue", loanId } (signed)
```

---

## 2. Running locally

Requirements: Node 20.9+, Docker (for n8n), a free [Clerk](https://clerk.com) app and a free [Convex](https://convex.dev) account.

```bash
git clone https://github.com/<you>/lendloop && cd lendloop
npm install
cp .env.example .env.local
```

### 2.1 Convex

```bash
npx convex dev          # logs in, creates a dev deployment, writes CONVEX_DEPLOYMENT + NEXT_PUBLIC_CONVEX_URL
```

Leave it running; it pushes functions and regenerates `convex/_generated` on every save.

### 2.2 Clerk

1. Create an application in the Clerk dashboard and copy the **Publishable** and **Secret** keys into `.env.local`.
2. Open **Integrations → Convex** and activate it (this creates the `convex` JWT template; without it signed-in pages show "couldn't connect your account"). Copy the **Frontend API URL**, then:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
   ```
3. **Sessions → Customize session token** → add the claims Convex reads for the display name and notification email (Clerk's native Convex token carries neither by default):
   ```json
   { "given_name": "{{user.first_name}}", "email": "{{user.primary_email_address}}" }
   ```
4. **Webhooks → Add endpoint**: `https://<deployment>.convex.site/webhooks/clerk`, events `user.created`, `user.updated`, `user.deleted`. Copy the signing secret:
   ```bash
   npx convex env set CLERK_WEBHOOK_SECRET whsec_...
   ```
5. **Make yourself an admin**: in Clerk → Users → (you) → Metadata, set public metadata to `{ "role": "admin" }`. The webhook syncs it. Without the webhook configured you can use the internal fallback:
   ```bash
   npx convex run users:setRole '{"clerkId":"user_...","role":"admin"}'
   ```

### 2.3 n8n

```bash
openssl rand -hex 32   # → N8N_WEBHOOK_SECRET (and again for N8N_ENCRYPTION_KEY)
# put N8N_ENCRYPTION_KEY, N8N_WEBHOOK_SECRET and CONVEX_SITE_URL in .env
docker compose up -d   # http://localhost:5678
```

1. In n8n: **Import from file** → `n8n/lendloop-error-workflow.json`, then `n8n/lendloop-workflow.json`.
2. Open the main workflow → **Settings → Error workflow** → *LendLoop – Error handler*, then **Publish** it (n8n 2.x). Check that the *Convex loan event* node's production URL ends in `/webhook/lendloop-events`.
3. Convex cloud cannot reach `localhost`, so start the bundled tunnel (`docker compose --profile tunnel up -d`), read its URL with `docker compose logs tunnel` (look for `https://….trycloudflare.com`) and tell Convex where to send events:
   ```bash
   npx convex env set N8N_WEBHOOK_SECRET <same value as .env>
   npx convex env set N8N_WEBHOOK_URL https://<tunnel>/webhook/lendloop-events
   ```

The "Compose notification" and "Send reminder" nodes are **mocks** that build the email; swap them for a *Send Email* / Slack node when you have credentials.

### 2.4 Start

```bash
npm run dev            # Next.js + convex dev in parallel → http://localhost:3000
```

### 2.5 Quality checks

```bash
npm run lint
npm run typecheck      # app + Convex functions (separate tsconfig)
npm test               # 36 tests: HMAC, state machine, RBAC, privacy, idempotency, HTTP endpoint
```

### 2.6 Deploy (Vercel)

1. Import the repo in Vercel. `vercel.json` sets the build command to `npx convex deploy --cmd 'npm run build'`, which pushes Convex functions to production and then builds Next.js with the production `NEXT_PUBLIC_CONVEX_URL`.
2. In Vercel → Environment Variables add `CONVEX_DEPLOY_KEY` (Convex dashboard → Settings → Deploy key, **production**), `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`.
3. Set the production Convex env vars (`npx convex env set --prod ...`) and point a production Clerk webhook at the production `.convex.site` URL.

---

## 3. Security & Privacy Decisions

Written as *what I did → why*.

### 3.1 RBAC and ownership are enforced in Convex, not in the UI

- **Every public query and mutation starts with `requireUser` or `requireRole`** (`convex/lib/auth.ts`). They read identity only from `ctx.auth.getUserIdentity()`, i.e. the Clerk JWT that Convex verifies against `CLERK_JWT_ISSUER_DOMAIN`. → The UI can be bypassed with a script; the server can't.
- **No function accepts `userId` or `role` as an argument.** Loan transitions take `{ loanId, action }`; the server works out whether the caller is the owner or the borrower. → A client can't claim to be someone else.
- **Ownership rules live next to the data**: a `user` creates, edits and deletes only their own listings, and acts only on loans where they are the owner or the borrower; only the borrower cancels, and only while `pending` (`convex/lib/loanState.ts`). An `admin` can remove any listing, view all loans and mark Trusted Lenders through `convex/admin.ts`, every call audited.
- **Roles can't be self-assigned.** `role` is written only by the Svix-verified Clerk webhook (from `publicMetadata.role`, which only Clerk's backend can change) or by an `internalMutation` run from the CLI. `users.ensureCurrent` always creates `user`.
- **The admin page is also gated server-side** (`app/(app)/admin/page.tsx` → `notFound()`), but that is UX: every `admin.*` function re-checks the role.
- **Tests prove it** (`tests/rbac.test.ts`): strangers can't edit, approve or cancel; users get `FORBIDDEN` from admin functions; anonymous calls get `UNAUTHENTICATED`.

### 3.2 Data minimisation and the pickup address

- **Visitors get name + category only** (`tools.publicList`), as the brief asks: no owner, area, status or description. A test asserts the returned object has exactly `_id`, `name`, `category`.
- **Signed-in users get a fixed projection** (`PublicTool` in `convex/tools.ts`): adds availability, condition, owner **first name**, **approximate area** and the trusted-lender badge. Never email, phone, Clerk id or address — a test serialises it and asserts none of those strings appear.
- **`pickupInstructions` is projected per viewer** (`convex/lib/privacy.ts`): the owner always sees it; a borrower only while their loan is `approved` or `picked_up`. Before approval it is `null`, and after return it disappears again.
- **Emails are read in one place** (`notifications.payloadFor` / `automation.overdueForReminders`, both internal), and only the recipient's own address goes into a webhook payload — never the counterpart's.
- **Audit logs and server logs hold ids and action names only**, no names, emails or message bodies.
- **Deleted Clerk users are anonymised**, not hard-deleted, so loan history stays consistent without keeping personal data.

### 3.3 HMAC-SHA256 webhooks with replay protection

- **Outbound (Convex → n8n)**: `notifications.send` is an `internalAction` scheduled *after* the mutation commits, so an n8n outage never rolls back a loan. It sends
  `X-LendLoop-Timestamp` (unix seconds) and `X-LendLoop-Signature = hex(HMAC-SHA256(N8N_WEBHOOK_SECRET, "${timestamp}.${rawBody}"))`. Failed deliveries retry with backoff (10/20/40 s) through the scheduler and end as a visible `notification_failed` event.
- **Inbound (n8n → Convex)**, `POST /webhooks/n8n`:
  1. read the **raw body** (signatures are over exact bytes; 16 KB cap),
  2. reject if `Math.abs(now − timestamp) > 300` → a captured request is useless after 5 minutes,
  3. recompute the HMAC and compare in **constant time** (`timingSafeEqual` in `convex/lib/hmac.ts`; Node's version isn't available in Convex's HTTP runtime, so it is the same XOR-fold algorithm),
  4. record the signature in `webhookReceipts`; an exact replay inside the window is acknowledged but does nothing,
  5. answer the same `401` for every failure so an attacker can't tell which check failed.
  The timestamp is inside the signed string, so it can't be swapped without breaking the signature.
- **Idempotent write-backs**: reminders use `idempotencyKey = loanId:dateKey`; the overdue flag is set once. n8n retries are safe.
- **Clerk webhook** (`POST /webhooks/clerk`) is verified with **Svix** (`svix-id`, `svix-timestamp`, `svix-signature`).
- **Secrets stay out of Git**: Convex env vars, Vercel env vars and n8n container env vars. The exported workflow JSON contains no secret, URL or email (n8n reads `$env.N8N_WEBHOOK_SECRET`).

### 3.4 Other hardening

- Every argument is validated with Convex `v.*` validators, then with length/format checks (ISO dates, https-only image URLs, 1–60 day loans).
- Security headers (`X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`), `poweredByHeader: false`.
- User-supplied images render with `referrerPolicy="no-referrer"`.
- n8n is bound to `127.0.0.1` and Code nodes may only load Node's `crypto` built-in.

---

## 4. Brief coverage & extras

Everything in the take-home brief is implemented: public page with name + category only; list/edit/delete own tools (name, category, condition, description); request a date range; approve/decline; mark returned; catalogue with availability and category filter; *My listings*, *My requests*, *Incoming requests*; `admin` (remove any listing, view all loans, Trusted Lender) and `user` roles enforced in Convex; request-notification (on creation and every status change) and daily overdue-reminder workflows, HMAC in both directions, idempotent write-backs, retries and an error workflow; and the bonus automation activity on each loan.

Extras beyond the brief, each small: private pickup instructions revealed only after approval, an optional "picked up" step, listing reports and loan disputes, reversible suspension next to removal, and an append-only audit log.

> Roles were renamed from an earlier `member`/`moderator` draft. `users:migrateRoles` (internal, idempotent) converts existing rows; the schema still accepts the old values only so that migration can run.

See [`PRODUCTION.md`](PRODUCTION.md) for what I'd change before real users.
