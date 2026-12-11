# Happy Roost · Family Rooster Rescues

A make-believe rooster rescue that helps children feel okay when a rooster leaves the family flock.
Parents sign up their rooster and add their children; the "farm" accepts him; each child gets a private
rooster page with farm news, his flock, and a place to write letters that the "caretaker" answers.
Everything is pretend, and the site says so on the **For parents** page.

English and Norwegian (EN/NO switch).

## Stack

- **Static site**: `index.html`, `config.js`, `img/` (no build step)
- **Supabase**: email sign-in for parents, Postgres with row-level security, analytics events
- **Netlify**: hosting, deploys from this repo

## Data and privacy

| Table | Who can read/write |
| --- | --- |
| `roosters`, `kids`, `updates`, `letters` | Only the signed-in parent who owns them |
| Children's pages | Through a private link token (`#kid-<token>`), via `kid_page()` and `kid_send_letter()` |
| `events` | Anyone can add an anonymous event; nobody can read them through the API |

Analytics stores no names or emails: just the page/route, language and a random per-tab id.
See daily numbers in Supabase with `select * from daily_stats;`.

## Set up

1. **Supabase**: create a project, then run `supabase/migrations/001_init.sql` and `002_analytics.sql`
   in the SQL editor (or `supabase db push`).
2. **Auth**: in Supabase → Authentication → URL Configuration, set the Site URL to your Netlify URL and
   add it to Redirect URLs.
3. **Config**: put the project URL and anon (publishable) key in `config.js`.
4. **Netlify**: "Add new site → Import from Git", pick this repo. No build command; publish directory is `.`.

## Using it

1. Grown-ups sign in (footer link) with an email link.
2. **Sign up a rooster** and add the children's first names.
3. **Farm office** (footer): accept the sign-up, answer letters (a friendly reply is pre-written), post news,
   mark a rooster as adopted.
4. **My roosters**: approval letter and each child's private page link.

## Images

Farm and rooster photos and the logo mark were generated with Figma AI. They are illustrations, not real animals or places.
