const {contextBridge,ipcRenderer} = require("electron")
contextBridge.exposeInMainWorld("aura", (route, body) => ipcRenderer.invoke("aura",route,body))
