# Chromium

Set BROWSER_HOSTS to exact HTTPS hosts, including necessary resource hosts. Each execution creates an isolated ephemeral Chromium context. Third-party dependencies outside the list can break sites. HTTP, local file URLs, credentials in URLs, custom ports and unapproved hosts are rejected. WebSockets and service workers are blocked. Navigation verifies exact URLs, including slash, query and fragment. Use canonical URLs.

Inspect indexed visible controls before interacting. Names derive from labels, ARIA attributes and visible text. The adapter rechecks the snapshot before using an element handle. Tabs are indexed from zero. Observe after navigation or tab changes. Use select by option value and scroll by signed steps. A Playwright exception causes the runtime to drop the session and request fresh observations.

The controller does not implement arbitrary JavaScript execution, persistent profiles, uploads, authentication flows, iframe traversal or unrestricted downloads. Playwright routing is application-level filtering. Use OS network controls for strong isolation.
