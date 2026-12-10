# LINK F.L.A.M Communication Portal

## Setup
1. **Logos:** already included. Unzip this folder.
2. **GitHub:** create a new repository and upload everything inside this folder (keep the `api` and `public` folders).
3. **Vercel:** Add New > Project > import the repository. Framework preset: Other. Deploy.
4. **Database (holds the chat):** in the project, open Storage, add **Upstash for Redis** (free plan) and connect it to this project. It adds its own variables.
5. **Environment variables** (Settings > Environment Variables):
   - `BREVO_API_KEY`: your Brevo API key
   - `SENDER_EMAIL`: a sender verified in Brevo, e.g. founder@getlinked.co.za
   - `ADMIN_KEY`: a long secret password that you make up, for creating links
6. **Redeploy** (Deployments > ⋯ > Redeploy).
7. **Domain:** Settings > Domains > add `portal.getlinked.co.za` and follow Vercel's DNS instructions. Do not move `flam.getlinked.co.za` here, or this portal will replace your main F.L.A.M website.

## Using it
Go to `portal.getlinked.co.za/new`, enter your admin key, and send the link to both people.
Make a new link for every project.

## Test first
Create a link, open it in a normal window (Seeker) and a private window (Freelancer), using two of your own emails.

## Good to know
- Links expire after 30 days.
- The first email used on each side is locked to that link. If someone mistypes it, make a new link.
- Brevo may block unknown server addresses: if emails fail, check Brevo's "Authorised IPs" setting and the Vercel logs.
