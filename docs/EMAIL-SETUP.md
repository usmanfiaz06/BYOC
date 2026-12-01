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

1. Create the project (I'll do this once you confirm which Supabase account to use).
2. I apply `byoc-website/supabase/migrations/0001_email_system.sql`.
3. In Supabase → Project Settings → API, copy the **Project URL** and the **service_role / secret key**.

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

Then redeploy. The checklist at the top of /admin turns green item by item.

**Scheduled sending:** `vercel.json` runs the sender once a day at 07:00 UTC, which works on every Vercel plan. Emails triggered by a person (requests, approvals, waitlist) go out immediately anyway. On Vercel Pro, change the schedule to every 15 minutes (`*/15 * * * *`) so delayed follow-ups land closer to their exact time.

## Cost

- Amazon SES: about $0.10 per 1,000 emails, roughly $1–3 a month at BYOC's size.
- Supabase: free tier, or your Pro organization.
- Vercel: unchanged.
