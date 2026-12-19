const { _electron: electron } = require("playwright-core")
const assert = require("node:assert/strict")

async function smoke(){
  const app = await electron.launch({args:["--no-sandbox","."], timeout:30000})
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(20000)
    await page.getByText("Backend connected",{exact:true}).waitFor()
    await page.getByRole("textbox").fill("/inspect .")
    await page.getByRole("button",{name:"Send",exact:true}).click()
    await page.getByText("Path exists.",{exact:false}).waitFor()
    await page.getByRole("button",{name:"Memory",exact:true}).click()
    await page.getByText("UPDATE_MEMORY",{exact:false}).first().waitFor()
    assert.equal(await page.evaluate(()=>typeof window.require),"undefined")
    console.log("Electron inspection and memory dashboard verified")
  } finally {
    await app.close()
  }
}
smoke().catch(e=>{console.error(e);process.exitCode=1})
