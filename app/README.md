# Claude Code Limits for BUSY Bar

![Native display with sample data](screenshots/front-1@8x.png)


The native app shows 5-hour and weekly Claude Code usage. It opens with a
synthetic demo. See the [setup guide](../README.md#native-busy-bar-app) for live
usage with the optional Python companion, and the [privacy policy](../PRIVACY.md)
for details about what the companion serves.

## Build and test

Use Node.js 24.

```sh
npm ci
npm test
npm run typecheck
npm run build
```

The archive is `dist/io.github.kurok.cclimits.tgz`. Install and run it over USB
with `npm run app:install` and `npm run app:run`. To target a BUSY Bar over
Wi-Fi, append `-- --addr <ip>` and, if needed, `--password <password>` to the
install and run commands. Use Back on the device to exit the app.
