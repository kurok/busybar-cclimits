# Claude Code Limits privacy policy

The native BUSY Bar app starts in demo mode with synthetic percentages and
reset times. It uses the device’s local API to read app settings and draw the
display. Demo mode does not contact a companion or any internet service.

In live mode, the app sends the companion token in a request header to the
private IPv4 address you configure. The Python companion reads the local
statusline feed and sends only 5-hour and weekly usage percentages and reset
times. The app keeps the returned values in memory while it runs. It does not
process prompts, conversation text, project or model names, spend amounts,
account identifiers, or Anthropic or BUSY Cloud credentials.

Your settings, including the companion token, are stored by the BUSY Bar.
Generate a separate random companion token. Traffic between the bar and host
uses HTTP and can be observed on the network, so both devices should be on a
trusted LAN. The companion does not log requests or send analytics. There is
no cloud relay or server operated by this project.

To end live access, stop the companion. To remove the endpoint and token from
the device, clear both app settings. To stop collecting statusline data, run
`busybar-cclimits hook uninstall`. You can delete your local feed separately.
Its default location is `~/.cache/busybar-cclimits/limits.json`.

This policy covers the native app and its optional local companion. The
repository’s separate Python display service has additional data source and
device connection options described in the [README](README.md#python-service).
