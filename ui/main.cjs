const {app, BrowserWindow, ipcMain, session, screen} = require("electron")
const path = require("node:path")
const token = process.env.AURA_TOKEN
delete process.env.AURA_TOKEN
delete process.env.LLM_API_KEY
delete process.env.OPENAI_API_KEY
delete process.env.DATABASE_URL
if (!token) throw Error("Set AURA_TOKEN before starting Electron")
// The full-screen (transparent) agent-cursor window counts as covering the pill, and Chromium would
// then throttle the pill as hidden: its status freezes mid-animation. Turn occlusion tracking off.
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion")

const prefs = {preload: path.join(__dirname,"preload.cjs"), sandbox:true, contextIsolation:true, nodeIntegration:false,
  backgroundThrottling:false} // keeps polling the run while the main window is hidden behind the pill
let win, pill = null

function guard(w) {
  w.webContents.setWindowOpenHandler(() => ({action:"deny"}))
  // Block every navigation except reloading the page already shown (the header's reload button).
  w.webContents.on("will-navigate", (e, url) => { if (url !== w.webContents.getURL()) e.preventDefault() })
}

// While AURA works on the desktop, the control center steps aside: the main window hides and a small
// always-on-top pill with Stop shows at the bottom of the screen. It never takes focus, so the app
// AURA is driving stays in front.
function showPill() {
  if (pill) return
  // A notch hanging from the top edge, centred, like a phone's Dynamic Island.
  const {workArea} = screen.getPrimaryDisplay()
  const width = 440, height = 60
  pill = new BrowserWindow({
    width, height, x: Math.round(workArea.x + (workArea.width - width) / 2), y: workArea.y,
    frame:false, transparent:true, resizable:false, movable:true, alwaysOnTop:true, skipTaskbar:true, focusable:false,
    hasShadow:false, show:false, webPreferences: prefs,
  })
  pill.setAlwaysOnTop(true, "screen-saver")
  guard(pill)
  pill.loadFile(path.join(__dirname,"dist","index.html"), {query:{pill:"1"}})
  pill.once("ready-to-show", () => pill && pill.showInactive())
  pill.on("closed", () => { pill = null })
  showCursor()
  win.hide()
}

// The agent cursor: a click-through, transparent window over the whole primary display that draws
// AURA's own pointer where the real pointer is (the backend glides the real one), so you can see
// what the agent is doing. Mouse events pass straight through it to the app underneath.
let cursor = null, follow = 0
function showCursor() {
  if (cursor) return
  const {bounds} = screen.getPrimaryDisplay()
  cursor = new BrowserWindow({
    ...bounds, frame:false, transparent:true, resizable:false, movable:false, alwaysOnTop:true, skipTaskbar:true,
    focusable:false, hasShadow:false, show:false, webPreferences: prefs,
  })
  cursor.setIgnoreMouseEvents(true)
  cursor.setAlwaysOnTop(true, "screen-saver")
  guard(cursor)
  cursor.loadFile(path.join(__dirname,"dist","index.html"), {query:{cursor:"1"}})
  cursor.once("ready-to-show", () => cursor && cursor.showInactive())
  let last = ""
  follow = setInterval(() => {
    if (!cursor) return
    const p = screen.getCursorScreenPoint()
    const key = p.x + "," + p.y
    if (key !== last) { last = key; cursor.webContents.send("aura-cursor", {x: p.x - bounds.x, y: p.y - bounds.y}) }
  }, 16)
  cursor.on("closed", () => { cursor = null; clearInterval(follow) })
}
function showFull() {
  if (cursor) { cursor.close(); cursor = null }
  if (pill) { pill.close(); pill = null }
  if (!win.isVisible()) win.show()
}

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1260, height: 860, minWidth: 920, minHeight: 650,
    backgroundColor: "#ffffff", icon: path.join(__dirname,"dist","icon.png"),
    webPreferences: prefs,
  })
  session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false))
  guard(win)
  const trusted = event => event.senderFrame === win.webContents.mainFrame || (pill && event.senderFrame === pill.webContents.mainFrame)
    || (cursor && event.senderFrame === cursor.webContents.mainFrame)
  ipcMain.handle("aura-window", (event, mode) => {
    if (!trusted(event)) throw Error("Invalid sender")
    if (mode === "pill") showPill()
    else showFull()
  })
  ipcMain.handle("aura", async (event, route, body) => {
    if(!trusted(event) ||
       !/^\/(run|live|history|memory|settings|screen|(steps|versions|stop)\/[a-f0-9]{32}|approve\/[a-f0-9]{32}\/[a-f0-9]{32})$/.test(route))
      throw Error("Invalid route")
    const response = await fetch("http://127.0.0.1:8765"+route, {
      method: /^\/(run|approve|stop)/.test(route) ? "POST" : "GET",
      redirect:"error", signal:AbortSignal.timeout(5000),
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body: body ? JSON.stringify(body) : undefined
    })
    if(!response.ok) throw Error("AURA backend returned "+response.status)
    if(route==="/screen") return "data:image/png;base64,"+Buffer.from(await response.arrayBuffer()).toString("base64")
    return response.json()
  })
  win.on("closed", () => { if (pill) pill.close(); if (cursor) cursor.close(); app.quit() })
  win.loadFile(path.join(__dirname,"dist","index.html"))
})
app.on("window-all-closed",()=>app.quit())
