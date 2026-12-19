# Google Chrome and Chromium

On Windows, direct requests such as `Open https://www.google.com/` launch installed Google Chrome in a separate temporary profile. Set `BROWSER_HOSTS=google.com,www.google.com` for that example. Restart the backend after editing .env. Run it in your signed-in Windows desktop session.

The app checks page visibility before reporting success. Close the window yourself when finished. Starting another task or stopping the backend closes the temporary session. AURA continues enforcing the host allowlist while the window is open.

The Settings screen shows openInChrome. Set OPEN_IN_CHROME=1 to enable this behavior explicitly or OPEN_IN_CHROME=0 to use the short-lived Chromium session. HEADLESS controls that short-lived session and other automation workflows.

Set BROWSER_HOSTS to exact HTTPS hosts, including necessary resource hosts. Each execution creates an isolated ephemeral Chromium context. Third-party dependencies outside the list can break sites. HTTP, local file URLs, credentials in URLs, custom ports and unapproved hosts are rejected. WebSockets and service workers are blocked. Navigation verifies exact URLs, including slash, query and fragment. Use canonical URLs.

Inspect indexed visible controls before interacting. Names derive from labels, ARIA attributes and visible text. The adapter rechecks the snapshot before using an element handle. Tabs are indexed from zero. Observe after navigation or tab changes. Use select by option value and scroll by signed steps. A Playwright exception causes the runtime to drop the session and request fresh observations.

The controller does not implement arbitrary JavaScript execution, persistent profiles, uploads, authentication flows, iframe traversal or unrestricted downloads. Playwright routing is application-level filtering. Use OS network controls for strong isolation.
