# BYOC email system: setup

The code is built: forms save to the database, emails queue and send through Amazon SES, and the private admin area lives at **byoc.global/admin**. These are the one-time steps to switch it on.

## What it does

| When | Email | Timing |
|---|---|---|
| Someone requests an invite | "Thank you, {name}." (request received) | Immediately |
| You approve them in /admin | "You're in, {name}." (invitation and house rules) | Immediately |
| You decline ("Not this round") | A kind "not this round, not a no" | 2 hours later (you can tick "don't email them") |
| Someone joins the platform waitlist | "You're on the list." | Immediately |
| | "Why we're building it" | 5 days later |
| Someone signs up for "a coffee near you" | "Noted." | Immediately |
| You import attendees of a gathering | "Thanks for coming to BYOC {city}" | The morning after |
| | "Did you follow up?" | 6 days after |
| You send a broadcast from /admin | Your message, per city or audience | Batched over a few minutes |

Every email has a one-click unsubscribe. People who unsubscribe, bounce or mark as spam are never emailed again.

**Admin area (byoc.global/admin):**
- **Requests:** approve or decline, with their answers and LinkedIn.
- **Send an email:** compose with a live preview, send yourself a test, then send to everyone, members, the waitlist or one city.
- **Contacts:** import a CSV (email, name, linkedin, whatsapp, city, gathered_on, tags) and see the latest sign-ups.
- **QR codes:** PNG or SVG codes that link to the invite form with a source tag (for example `riyadh-poster`), so each request shows where it came from.

---

## Step 1: Database (Supabase)

1. **Done:** the BYOC project is created, and `0001_email_system.sql`, `0002_outbox_recovery.sql` and `0004_matching.sql` are applied.
2. Nothing to do here.
3. In Supabase → Project Settings → API keys, copy the **Project URL** and the **secret (service role) key** for Vercel.
4. **Every-5-minutes sending (free).** After you've chosen your `CRON_SECRET` (step 3 below), open Supabase → SQL Editor. Paste `byoc-website/supabase/migrations/0003_scheduler.sql`, replace `PASTE_CRON_SECRET` with that same value, and run it once. Scheduled sends and follow-ups then go out within 5 minutes of their time.

## Step 2: Amazon SES

1. Create an AWS account at aws.amazon.com.
2. In the AWS console, open **Amazon SES** and pick one region, for example **eu-west-1 (Ireland)**. Use that same region everywhere below.
3. **Verify the domain.** Go to SES → Identities → Create identity → Domain → enter `mail.byoc.global`.
   - Tick **Easy DKIM** (RSA 2048) and add the 3 CNAME records it shows to your DNS.
   - Under **Custom MAIL FROM domain**, use `bounce.mail.byoc.global` and add the MX and TXT records it shows.
4. **Add DMARC.** Add this TXT record on `_dmarc.byoc.global`:
   `v=DMARC1; p=none; rua=mailto:usman.fiaz@byoc.global`
5. **Leave the sandbox.** Go to SES → Account dashboard → Request production access. Suggested wording:
   > BYOC (byoc.global) is an invite-only community of founders and executives that meets over coffee. We send transactional emails (invitation confirmations, gathering reminders) and a monthly letter to people who requested an invitation or joined our waitlist on our website. Every email has a one-click unsubscribe (List-Unsubscribe headers), and we automatically suppress bounces and complaints via SNS. Expected volume: about 15,000 emails per month.
6. **Create sending credentials.** Go to IAM → Users → Create user `byoc-ses-sender` → attach the policy **AmazonSESFullAccess**, or a narrower one allowing `ses:SendEmail`. Then Security credentials → Create access key → "Application running outside AWS". Copy the key ID and secret.
7. **Set up bounce protection** (after deploy):
   - SES → Configuration sets → Create `byoc`. Event destinations → Add → choose Bounce and Complaint → SNS → create a topic `byoc-ses-events`.
   - SNS → that topic → Create subscription → HTTPS → `https://www.byoc.global/api/ses/events?key=YOUR_SES_WEBHOOK_SECRET`. It confirms itself automatically.

## Step 3: Vercel environment variables

In Vercel → the BYOC project → Settings → Environment Variables (Production), add:

| Name | Value |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role / secret key |
| `AWS_REGION` | e.g. `eu-west-1` (same as step 2) |
| `AWS_ACCESS_KEY_ID` | from step 2.6 |
| `AWS_SECRET_ACCESS_KEY` | from step 2.6 |
| `EMAIL_FROM` | `BYOC <hello@mail.byoc.global>` |
| `EMAIL_REPLY_TO` | `usman.fiaz@byoc.global` (replies come to you) |
| `SES_CONFIGURATION_SET` | `byoc` |
| `SES_WEBHOOK_SECRET` | any long random string (also used in the SNS URL) |
| `CRON_SECRET` | any long random string |
| `ADMIN_PASSWORD` | a strong password (at least 10 characters) for /admin |
| `EMAIL_DAILY_CAP` | optional warm-up limit per 24 hours, e.g. `500` in week one, `2000` in week two; remove once the domain is established |

Then redeploy. The checklist at the top of /admin turns green item by item.

**Sending speed:**
- **Instant emails:** emails triggered by a person (request received, invitation, waitlist) go out immediately.
- **Big sends:** run continuously at about 10 emails per second until done, so about 3,200 people takes about 6 minutes.
- **Scheduled sends and follow-ups:** go out via the Supabase scheduler (step 1.4) every 5 minutes, with Vercel's daily run at 07:00 UTC as a backup.

**Nothing gets lost:**
- Emails wait in a queue until they're sent, with 3 retries.
- An email interrupted mid-send is picked up again after 10 minutes.
- Unsubscribes, bounces and complaints are honoured before every send.
- No email contents or addresses are written to server logs.

**Staying out of spam and avoiding blocks (built in):**
- **Pacing:** sends run at 80% of Amazon's per-second limit for the account, read live from Amazon. Bursts are never sent.
- **Daily allowance:** the system checks how many sends are left in Amazon's rolling 24 hours (and `EMAIL_DAILY_CAP`, if set), then stops and resumes automatically as the allowance frees up. Big lists simply take longer; nothing errors.
- **Personal emails first:** confirmations, invitations and introductions always go before bulk, and a reserve of the daily allowance is kept for them.
- **Auto-pause:** if bounces in the last 24 hours exceed 3%, or spam complaints exceed 0.1%, bulk sending pauses on its own (personal emails continue). Amazon reviews accounts at about 5% and 0.1%, so it stops well before that. The /admin page tells you why.
- **"Slow down" from Amazon:** the email and the rest of its batch wait a minute and retry. This is not counted as a failure.
- **List hygiene:** permanent bounces and complaints mark the contact and are never emailed again. One-click unsubscribe headers satisfy Gmail's and Yahoo's bulk-sender rules.
- **Also do in AWS:** SES → Configuration → Suppression list → enable for *Bounces and complaints* (account level), and keep DKIM, custom MAIL FROM and DMARC from step 2 in place.
- **Warm-up:** for the first big send on a new domain, set `EMAIL_DAILY_CAP=500` and raise it weekly. Send to your most engaged people (members, recent attendees) first.

## Introductions (matching)

Desk → **Matches** pairs members by what they wrote when they requested an invite:
- **Matching:** each person's *Who would you like to meet?* is matched against everyone else's *What could you help someone with?* and *What are you building?*.
- **Ranking:** it runs inside Postgres with indexed full-text search, so it stays fast with thousands of members.
- **Scoring:** a match scores higher when it works **both ways**, or when both people are in the **same city**.
- **Shortlist:** each person gets at most three suggestions per run.
- **Run it:** matching runs automatically when you approve someone. **Find new matches** reruns it for everyone.
- **Reasons:** each suggestion shows why, with the matching words highlighted.
- **Ask both:** this emails each person separately with what the other person is looking for or can help with, without names. Names, emails and LinkedIn are shared only if **both** say yes, honouring the site's promise: *every introduction is one you asked for*. If either says no, nobody is told.
- **Previously suggested pairs** are never suggested again.

## Cost

- Amazon SES: about $0.10 per 1,000 emails, roughly $1–3 a month at BYOC's size.
- Supabase: free tier, or your Pro organization.
- Vercel: unchanged.
