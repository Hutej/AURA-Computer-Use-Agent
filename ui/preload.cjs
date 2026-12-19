const {contextBridge,ipcRenderer} = require("electron")
contextBridge.exposeInMainWorld("aura", (route, body) => ipcRenderer.invoke("aura",route,body))
contextBridge.exposeInMainWorld("auraWindow", mode => ipcRenderer.invoke("aura-window", mode === "pill" ? "pill" : "full"))
// Pointer positions for the agent-cursor overlay. Only plain {x, y} numbers cross the bridge.
contextBridge.exposeInMainWorld("auraCursor", fn => {
  const listener = (_, p) => fn({x: Number(p.x), y: Number(p.y)})
  ipcRenderer.on("aura-cursor", listener)
  return () => ipcRenderer.removeListener("aura-cursor", listener)
})
