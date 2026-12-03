# Wishlist

A small personal wishlist web app: paste a product link, fill in the name, price and picture, tick items off when bought, and install it on your phone as a PWA. Typing a lower price later shows the drop (old price struck through, −N% badge). Stores block automated page reads, so details are entered by hand.

**Stack:** Vite, React, TypeScript, Vitest, Supabase (auth, Postgres), GitHub Pages.

## Run locally

```sh
npm install
cp .env.example .env   # fill in your Supabase URL and anon key
npm run dev            # http://localhost:5173/TaskList/
npm test
```

## One-time setup

**Supabase**
1. Create a project and run each file in `supabase/migrations/` in order in the SQL editor.
   Existing project: run `supabase/migrations/0003_library.sql` in the SQL editor before pushing this version (0001 and 0002 first if you have not run them).
   Then run `supabase/migrations/0004_summary.sql` (adds the book summary column) before pushing the book-details version.
   Then run `supabase/migrations/0005_games_vinyl.sql` (allows the game and vinyl collections and moves matching wishlist items into them) before pushing the games & vinyl version.
2. Under Authentication > URL Configuration, set the Site URL to your GitHub Pages URL and add `http://localhost:5173/TaskList/` and the Pages URL to the redirect URLs.
3. Sign-in is by emailed code. Set up custom SMTP (Authentication > Emails > SMTP Settings), then make the Magic Link template body show only the code: `<p>Your sign-in code: <strong>{{ .Token }}</strong></p>`.
4. Optional, for a personal app: Authentication > Sign In / Providers > turn off "Allow new users to sign up" once your own account exists.

**GitHub Pages**
1. Make the repository public.
2. Settings > Pages > Source: "GitHub Actions".
3. Settings > Secrets and variables > Actions > Variables: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (both are public by design).
4. Push to `main`; the workflow tests, builds and deploys. Then open the URL on your phone and choose Add to Home Screen.

**AI lookup (optional)**

**Find details** also asks Gemini, with Google Search (books and manga: together with Google Books and Open Library, top 5 merged; games and vinyl: the AI alone). The key never reaches the app: it lives in the Supabase Edge Function `supabase/functions/ask-ai`, which only answers logged-in users listed in `ALLOWED_EMAILS`.
1. Create a free API key at https://aistudio.google.com (Get API key), in a Google Cloud project with no billing account. Restrict it to the Gemini API; application restrictions can stay "None".
2. Install the Supabase CLI (https://supabase.com/docs/guides/cli), then from this folder: `supabase login` and `supabase link --project-ref <your project ref>`.
3. `supabase secrets set GEMINI_API_KEY=<key> ALLOWED_EMAILS=<your login email>`
4. `supabase functions deploy ask-ai`
Until then books still get database results; games and vinyl say "AI lookup isn't set up yet". Optional secret `GEMINI_MODEL` pins a model (default `gemini-flash-latest`).

Free tier: about 15 requests a minute and a daily cap on searches; Google may use free-tier prompts to improve its products. AI results are tagged "AI"; a book whose ISBN Google Books or Open Library confirms is verified, everything else says "unverified — check before saving".

**Notion import (one time)**
1. Optional, for covers: create a public Storage bucket `covers` and upload the images from the Notion export zip.
2. Generate the SQL: `node scripts/notion-import.mjs path/to/Library_all.csv [https://<project>.supabase.co/storage/v1/object/public/covers/] > import.sql` (the URL argument is only for covers).
3. Paste `import.sql` into the SQL editor and run it once. Do not commit the CSV or `import.sql`.
