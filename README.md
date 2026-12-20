# BioPulse Full-Stack Company Portal

Premium White + Blue responsive company portal built with React, Vite and Supabase.

## Included
- Email/password authentication using Supabase Auth
- Join With Us registration and pending approval profile state
- Equal `admin` role design for Founder, Co-Founder and CEO
- Member dashboard and team directory
- Project list and admin project creation
- Private document bucket upload and signed download
- Direct message insert to Supabase
- Analytics chart UI (currently illustrative sample values)
- Digital member ID card print / Save as PDF
- PostgreSQL schema and baseline RLS policies

## Important implementation status
This is a full-stack application starter with a public website and functional Supabase-connected dashboard flows. Connect your own Supabase project and bootstrap the three admin accounts. Email confirmation, SMTP, storage buckets, QR verification routes, and public deployment settings must be configured in Supabase and your hosting provider before production use.

## Requirements
- Windows 10/11
- Node.js 20 LTS or later
- A Supabase account
- VS Code or Google Antigravity IDE

## Run locally
1. Extract the ZIP.
2. Open this folder in Antigravity / VS Code.
3. Open the terminal in this folder.
4. Run:
   ```bash
   npm install
   ```
5. Copy `.env.example` to `.env`.
6. Add your Supabase Project URL and anon/publishable key:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
   ```
7. In Supabase Dashboard, open SQL Editor and run the complete `supabase/schema.sql`.
   If the app reports `PGRST205` for `public.profiles`, run `supabase/reload_schema.sql` in SQL Editor. That script checks the existing table and asks PostgREST to refresh its schema cache; it does not create another table.
8. Run:
   ```bash
   npm run dev
   ```
9. Open the local URL shown in the terminal.

## Bootstrap the three equal administrators
1. In Supabase Authentication, create the three accounts using the real email addresses for Founder, Co-Founder and CEO.
2. Each account must sign in once or be created in Auth so the profile trigger creates a `profiles` row.
3. In Supabase SQL Editor, copy the commented admin bootstrap UPDATE block at the bottom of `supabase/schema.sql`.
4. Replace `founder@example.com`, `cofounder@example.com`, and `ceo@example.com` with the three exact email addresses.
5. Run the UPDATE block.
6. Verify all three show `role=admin` and `approval_status=approved`.

All three admins use the same `is_admin()` authorization policy. Designation is informational only; it does not grant different permissions.

## Security notes
- Never put Supabase `service_role` key in `.env` variables exposed to the browser.
- Keep only the anon/publishable key in Vite frontend environment.
- The schema includes baseline RLS. Have a Supabase developer/security reviewer audit it before public production use.
- The current starter does not include a secure admin approval interface or protected Edge Function; do not expose direct approval updates to ordinary users.
- Configure Supabase Auth email confirmation, password policy, SMTP and redirect URLs.
- Review storage MIME types and size limit for your organization's needs.

## Suggested next development tasks
- Secure Edge Function for admin approval/rejection and member notifications.
- Realtime chat subscriptions and conversation membership model.
- Notification triggers and UI.
- Admin member approval screen.
- Live SQL analytics views.
- Profile image bucket and ID-card photo upload.
- PDF/PNG ID card export and QR verification.
- Project assignment and per-project document access.
- Automated tests and deployment pipeline.

## Deployment
Build using `npm run build`. Deploy the generated `dist/` folder to Vercel, Netlify, or another static hosting service. Set the same VITE environment variables in the hosting provider. Configure Supabase Auth Site URL and allowed redirect URLs to your deployed domain.
