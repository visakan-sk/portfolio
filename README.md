# Personal portfolio

A small static portfolio site, built with HTML and CSS and deployed to GitHub Pages.

## Portfolio content

The page is personalized with the name, location, education, skills, contact links, and experience and project details from Visakan's resume. A PDF resume is available from the hero section. Review the public contact details, resume, and project descriptions before sharing.

## Publish with GitHub Pages

1. Push the repository to GitHub, with the site files on the `main` branch.
2. In the repository settings, open **Pages** and set the build and deployment source to **GitHub Actions**.
3. Push a commit to `main`, or run **Deploy portfolio to GitHub Pages** from the Actions tab.
4. Once deployment succeeds, GitHub Pages shows the public URL in the workflow deployment environment and repository **Pages** settings. For this repository it will typically be `https://visakan-sk.github.io/portfolio/`.

The included workflow publishes the repository root on pushes to `main` and can also be run manually.

## Contact form backend

The contact form uses a Supabase Edge Function to validate and store submissions in a private Postgres table, then sends a notification from one authorized Gmail account through the Gmail API. GitHub Pages remains the static frontend host. Until the form is configured, visitors are directed to the existing email link.

### Set up Supabase

1. For a single-owner portfolio, create a new Google Cloud project in [Personal mode](https://console.cloud.google.com/auth/overview/personal) while signed in as the Gmail account that will send notifications. Personal mode is limited to that Google account and cannot be changed to External later. Enable the Gmail API in this project.
2. Request only the `https://www.googleapis.com/auth/gmail.send` scope. The mailbox owner authorizes the app; website visitors do not sign in or grant Gmail access.
3. Create a Web application OAuth client with `https://developers.google.com/oauthplayground` as an authorized redirect URI. Use the OAuth Playground to obtain a refresh token for that Gmail account. Keep the client secret and refresh token private.
4. Link this repository to the hosted Supabase project with `supabase link --project-ref YOUR_PROJECT_REF`.
5. Apply pending migrations to the hosted database with `supabase db push --remote`.
6. Configure the Edge Function secrets in Supabase: `ALLOWED_ORIGINS` (the exact website origin, such as `https://visakan-sk.github.io`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GMAIL_SENDER_EMAIL` (the authorized Gmail account), and `CONTACT_NOTIFICATION_TO`. Separate additional origins with commas; do not include URL paths or trailing slashes.
7. Deploy the function to the hosted project with `supabase functions deploy contact --remote=YOUR_PROJECT_REF --no-verify-jwt`.
8. In `index.html`, set the contact form's `data-endpoint` to `https://YOUR_PROJECT_REF.supabase.co/functions/v1/contact`. This URL is public; never put OAuth credentials or the Supabase service-role key in the website.
9. Test a valid submission and confirm it appears in `contact_submissions` and a notification arrives. Also test invalid input and a request from a disallowed origin.

### Test locally

1. Use `supabase/functions/.env.example` as a reference. Add the Google OAuth settings and `CONTACT_NOTIFICATION_TO` to your existing `supabase/functions/.env`; the `.env` file is ignored by Git.
2. With the local Supabase stack running, serve the function with `supabase functions serve contact --env-file supabase/functions/.env`.
3. Submit a test message from the local site. Local submissions use the configured Gmail account and send a real email to `CONTACT_NOTIFICATION_TO`.

The migration enables row-level security and grants no table access to anonymous or authenticated users. The function validates submissions, checks a hidden honeypot, stores messages in the private table, then sends a notification through Gmail. If notification delivery fails after the database save, the form explains that the message was saved and should not be resubmitted. Submissions are not publicly readable; store only messages you need and follow applicable privacy and retention requirements.

Google classifies `gmail.send` as a sensitive OAuth scope. Personal mode is intended for this single-mailbox use case: only the account that created the Personal mode project can authorize it, and it avoids the seven-day token expiry that applies to External apps left in Testing. If the app must support other Google accounts, create a separate External project and complete Google's domain and verification requirements.