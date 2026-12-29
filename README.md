# Wallet

A private expense tracker for Android, built around a weekly limit. Your data stays on your phone: the app has no internet permission and no account.

## What it does

- Log cash and UPI spends in a few taps, and see what's left of the week's limit.
- Bills and subscriptions with reminders, weekly and monthly insights, and warnings before the limit.
- Import your bank's PDF statement. It's read on the phone, and only what's missing is added.
- A home screen widget, app lock, and backups you keep yourself.

## Install

Open [Releases](https://github.com/ezhilan404/expense-tracker/releases/latest) on an Android phone, download `wallet.apk` and open it. Android asks once whether to allow apps from your browser.

## How it's organised

- `src/rules`: the money rules, such as weekly limits, forecasts and comparisons. Plain functions with no screens or database.
- `src/app`: one file per screen.
- `src/ui`, `src/state`: shared pieces of the screens, and the data they show.
- `src/phone`, `modules`: notifications, lock, files, the widget and the PDF reader.
- `src/data`: the database on the phone. Only this folder contains SQL.
- `tests`: checks for both.

## Commands

You need Node.js 22.13 or newer.

```
npm install
npm test
npm run typecheck
```

GitHub builds the APK on every push. To publish one under Releases, push a tag such as `v1.1.0`.

Releases need a signing key. Make it once with `docs/make-signing-key.ps1`, then add it to the repository secrets as `SIGNING_KEY` and `SIGNING_PASSWORD`. Never commit it.

Built with React Native, Expo and SQLite.
