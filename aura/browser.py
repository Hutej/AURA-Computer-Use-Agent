import os
import time
from urllib.parse import urlsplit, urljoin
from .process import child_environment
from .contracts import Observation, Denied, Stale

HOSTS = set(filter(None, os.getenv("BROWSER_HOSTS", "").lower().split(",")))
SELECTOR = 'a,button,input,textarea,select,[role],[contenteditable=true]'


def allowed(url):
    u = urlsplit(url)
    return (u.scheme == "https" and (u.hostname in HOSTS or ("*" in HOSTS and bool(u.hostname)))
            and u.port in (None, 443)
            and not u.username and not u.password and "\\" not in url)


class Browser:
    def __init__(self, *, visible_chrome=False):
        from playwright.sync_api import sync_playwright
        self.driver = sync_playwright().start()
        try:
            proxy = os.getenv("BROWSER_PROXY") or os.getenv("HTTPS_PROXY")
            self.browser = self.driver.chromium.launch(
                env=child_environment(), channel="chrome" if visible_chrome else None,
                headless=False if visible_chrome else os.getenv("HEADLESS", "1") == "1",
                proxy={"server": proxy} if proxy else None)
            self.navigating = False
            self.failure = None
            self.context = self.browser.new_context(accept_downloads=False, service_workers="block")
            self.context.set_default_timeout(5000)
            self.context.route("**/*", self.route)
            self.context.route_web_socket("**/*", lambda ws: ws.close())
            self.context.on("page", lambda p: p.on("download", lambda d: d.cancel()))
            self.page = self.context.new_page()
        except Exception:
            self.driver.stop()
            raise

    def route(self, route):
        from playwright.sync_api import Error
        request = route.request
        if not allowed(request.url):
            return route.abort()
        try:
            response = route.fetch(max_redirects=0, timeout=20000)
        except Error as error:
            if request.is_navigation_request() and request.frame == self.page.main_frame:
                self.failure = error
            return route.abort("failed")
        location = response.headers.get("location")
        if location and not allowed(urljoin(request.url, location)):
            return route.abort()
        if (location and response.status in (301, 302, 303, 307, 308)
                and request.is_navigation_request() and request.method == "GET"
                and request.frame == self.page.main_frame and self.navigating):
            # Playwright routes only the first request of a redirect chain.
            self.redirect = urljoin(request.url, location)
            return route.fulfill(status=200, content_type="text/html", body="<body></body>")
        return route.fulfill(response=response)

    def observe(self, path=""):
        p = self.page
        if p.is_closed():
            self.page = p = next(iter(self.context.pages), None) or self.context.new_page()
        if p.url != "about:blank" and not allowed(p.url):
            raise Denied("blocked origin")
        elements = p.locator(SELECTOR).evaluate_all("""nodes => nodes.slice(0,150).flatMap((e,i)=>{
          if (!e.getClientRects().length || e.type==='password' || e.type==='file'
              || e.type==='hidden' || e.autocomplete?.startsWith('cc-')) return [];
          return [{id:String(i),role:e.getAttribute('role')||e.type||e.tagName,
            name:(e.getAttribute('aria-label')||e.labels?.[0]?.innerText||
                  e.placeholder||e.innerText||'').slice(0,120),
            value:(e.value||'').slice(0,1000), href:e.href||'', disabled:!!e.disabled}];
        })""")
        return Observation(adapter="browser", state=dict(
            title=p.title(), url=p.url, tabs=[t.url for t in self.context.pages],
            tab=str(self.context.pages.index(p)), text=p.locator("body").inner_text()[:10000],
            elements=elements, scroll=p.evaluate("window.scrollY")))

    def execute(self, a, before):
        p = self.page
        if a.op == "navigate":
            if not allowed(a.value):
                raise Denied("blocked origin")
            from playwright.sync_api import Error
            self.failure = None
            try:
                self.navigating = True
                destination = a.value
                deadline = time.monotonic() + 30
                for _ in range(8):
                    self.redirect = None
                    remaining = max(1, int((deadline - time.monotonic()) * 1000))
                    response = p.goto(destination, wait_until="commit", timeout=remaining)
                    if self.redirect is None:
                        break
                    destination = self.redirect
                else:
                    raise Denied("redirect limit")
            except Error:
                if self.failure:
                    raise self.failure from None
                raise
            finally:
                self.navigating = False
            if response and response.status >= 400:
                raise RuntimeError("HTTP failure")
            p.locator("body").wait_for(state="attached", timeout=10000)
        elif a.op == "tab":
            self.page = self.context.new_page()
        elif a.op == "switch":
            if not a.target.isdecimal():
                raise Denied()
            self.page = self.context.pages[int(a.target)]
            self.page.bring_to_front()
        elif a.op == "close":
            if len(self.context.pages) < 2:
                raise Denied()
            p.close()
        elif a.op == "scroll":
            p.mouse.wheel(0, int(a.value)*240)
            p.wait_for_timeout(350)
        elif a.op in ("fill", "select", "click"):
            target = next((x for x in before.state["elements"] if x["id"] == a.target), None)
            if not target or target["disabled"]:
                raise Stale()
            node = p.locator(SELECTOR).nth(int(a.target)).element_handle()
            if not node or self.observe().fingerprint != before.fingerprint:
                raise Stale()
            if a.op == "click":
                node.click()
            elif a.op == "select":
                node.select_option(value=a.value)
            else:
                node.fill(a.value)
            p.wait_for_timeout(250)
        elif a.op == "screenshot":
            return p.screenshot(timeout=5000)

    def show_window(self):
        self.page.bring_to_front()
        session = self.context.new_cdp_session(self.page)
        try:
            window = session.send("Browser.getWindowForTarget")
            if window["bounds"]["windowState"] == "minimized":
                session.send("Browser.setWindowBounds", {
                    "windowId": window["windowId"], "bounds": {"windowState": "normal"}})
            self.page.bring_to_front()
            if self.page.evaluate("document.visibilityState") != "visible":
                raise RuntimeError("Chrome window unavailable")
        finally:
            session.detach()

    def keep_open(self, stop):
        from playwright.sync_api import Error
        # Pump Playwright events on the owning thread so host checks keep working.
        while not stop.is_set() and self.browser.is_connected() and self.context.pages:
            try:
                self.context.pages[0].wait_for_timeout(200)
            except Error:
                break

    def close(self):
        try:
            self.browser.close()
        finally:
            self.driver.stop()
