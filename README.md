# Expense Tracker

A private expense tracker for Android, built around a weekly cash limit. Your data stays on your phone: the app has no internet permission and no account.

**Status:** in progress. First launch, Home, Add spend and History work. Accounts, Insights, Settings, notifications and statement import are next.

## How it's organised

- `src/rules`: the money rules, such as weekly limits, forecasts and comparisons. Plain functions with no screens or database.
- `src/app`: one file per screen.
- `src/ui`, `src/state`: shared pieces of the screens, and the data they show.
- `src/data`: the database on the phone. Only this folder contains SQL.
- `tests`: checks for both.

## Commands

You need Node.js 22.13 or newer.

```
npm install
npm test
npm run typecheck
```

GitHub builds the APK on every push. To publish one under Releases, push a tag such as `v0.2.0`.

Built with React Native, Expo and SQLite.
