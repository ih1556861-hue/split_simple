# Split Simple

Split Simple is a shared-expense tracker with two editions:

- `docs/` is the public browser edition. It is deployed by GitHub Pages and stores demo data in the visitor's browser.
- The remaining Electron source files are the offline desktop edition, which stores data in the local `data/` directory.

## Publish the browser edition

Push this project to a GitHub repository, then open **Settings → Pages** and choose **GitHub Actions** as the source. The included workflow publishes the `docs/` folder each time changes are pushed to `main`.

The site address will be `https://YOUR-GITHUB-USERNAME.github.io/YOUR-REPOSITORY-NAME/`.

> The browser edition uses `localStorage`, so accounts and expenses are private to each browser and do not sync between devices. A hosted database is required for shared, cross-device data.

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
