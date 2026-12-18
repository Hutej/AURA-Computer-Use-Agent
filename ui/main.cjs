const {app, BrowserWindow, ipcMain, session} = require("electron")
const path = require("node:path")
const token = process.env.AURA_TOKEN
delete process.env.AURA_TOKEN
delete process.env.LLM_API_KEY
delete process.env.DATABASE_URL
if (!token) throw Error("Set AURA_TOKEN before starting Electron")

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1260, height: 860, minWidth: 920, minHeight: 650,
    backgroundColor: "#101620",
    webPreferences: {preload: path.join(__dirname,"preload.cjs"),
      sandbox:true, contextIsolation:true, nodeIntegration:false}
  })
  session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false))
  win.webContents.setWindowOpenHandler(() => ({action:"deny"}))
  win.webContents.on("will-navigate", e => e.preventDefault())
  ipcMain.handle("aura", async (event, route, body) => {
    if(event.senderFrame !== win.webContents.mainFrame ||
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
  win.loadFile(path.join(__dirname,"dist","index.html"))
})
app.on("window-all-closed",()=>app.quit())
