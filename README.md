# Split Simple

Split Simple is a shared-expense tracker with two editions:

- `docs/` is the public browser edition. It is deployed by GitHub Pages and stores demo data in the visitor's browser.
- The remaining Electron source files are the offline desktop edition, which stores data in the local `data/` directory.

## Browser edition database setup

The browser edition uses Supabase for secure email/password accounts and online data syncing. Before using it for the first time — and again after pulling database updates — open your Supabase project’s **SQL Editor**, create a new query, paste the full contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**. The script is safe to rerun; it creates or upgrades the required tables, join-code function, and Row Level Security policies.

The public `docs/supabase-config.js` file contains only the project URL and publishable client key. Do not add a Supabase secret or `service_role` key to a public website.

## Publish the browser edition

Push this project to a GitHub repository, then open **Settings → Pages** and choose **GitHub Actions** as the source. The included workflow publishes the `docs/` folder each time changes are pushed to `main`.

The site address will be `https://YOUR-GITHUB-USERNAME.github.io/YOUR-REPOSITORY-NAME/`.

> Every group has a Group ID such as `SS-ABC12345`. The creator shares it with signed-in users, who use **Groups → Join a group**. Joined users can view and record expenses, dues, payments, and settlements for that group.

## Run it

1. Install [Node.js](https://nodejs.org/).
2. In this folder, run `npm install`.
3. Start the desktop app with `npm start`.

Create an account on the first launch, then make a group, add an expense, and view settlement and analytics screens.

## Features

- Local account registration, password hashing, login, session restore, and logout.
- Groups with ad-hoc named members.
- Equal, percentage, or exact-amount expense splits.
- Debt simplification into the smallest practical set of payments.
- Settlement recording and a daily reminder check for overdue payment records.
- Dashboard and group/month spending analytics.
