import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

const host = '127.0.0.1'
const port = 4178
const baseUrl = `http://${host}:${port}/tests/browser/babylon-smoke.html`
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', host, '--port', String(port), '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe']
})
let serverOutput = ''
server.stdout.on('data', chunk => { serverOutput += chunk.toString() })
server.stderr.on('data', chunk => { serverOutput += chunk.toString() })

let browser
try {
  let ready = false
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      const response = await fetch(baseUrl)
      if (response.ok) {
        ready = true
        break
      }
    } catch {}
    if (server.exitCode !== null) break
    await delay(250)
  }
  if (!ready) throw new Error(`Vite did not become ready.\n${serverOutput}`)

  browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--headless=new',
      '--enable-webgl',
      '--enable-unsafe-webgpu',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--enable-features=Vulkan',
      '--use-angle=vulkan',
      '--use-vulkan=swiftshader',
      '--use-webgpu-adapter=swiftshader',
      '--disable-vulkan-surface'
    ]
  })

  const results = []
  for (const backend of ['webgpu', 'webgl']) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
    const pageErrors = []
    page.on('pageerror', error => pageErrors.push(error.stack || error.message))
    page.on('console', message => {
      if (message.type() === 'error') pageErrors.push(message.text())
    })

    await page.goto(`${baseUrl}?backend=${backend}`, { waitUntil: 'networkidle', timeout: 30000 })
    await page.waitForFunction(() => window.__babylonSmoke?.done === true, undefined, { timeout: 45000 })
    const result = await page.evaluate(() => window.__babylonSmoke)

    if (!result?.ok) throw new Error(`Babylon ${backend} browser smoke failed: ${result?.error || 'no result'}`)
    if (result.errors?.length) throw new Error(`Babylon ${backend} cleanup errors: ${result.errors.join('\n')}`)
    if (result.backend !== backend) {
      throw new Error(`Requested ${backend}, but Babylon selected ${result.backend || 'no backend'}`)
    }
    if (backend === 'webgl' && (!result.prepass || !result.temporalReprojection)) {
      throw new Error('Babylon WebGL did not enable temporal velocity reprojection')
    }
    if (backend === 'webgpu' && !result.temporalFallback) {
      throw new Error('Babylon WebGPU did not activate the safe TAA fallback for missing MRT support')
    }
    if (!result.depthTexture) {
      throw new Error(`Babylon ${backend} did not expose a depth texture for depth of field`)
    }
    if (backend === 'webgl' && !result.webgl2) {
      throw new Error('Babylon WebGL fallback did not create a WebGL 2 context')
    }

    const shaderErrors = pageErrors.filter(message => /shader|compil|linker|webgl error|webgpu error|babylon/i.test(message))
    if (shaderErrors.length) {
      throw new Error(`Babylon ${backend} browser reported rendering errors:\n${shaderErrors.join('\n')}`)
    }

    results.push({
      backend: result.backend,
      webgl2: result.webgl2,
      prepass: result.prepass,
      temporalReprojection: result.temporalReprojection,
      temporalFallback: result.temporalFallback,
      depthTexture: result.depthTexture,
      stages: result.stages,
      consoleErrors: pageErrors.length
    })
    await page.close()
  }

  process.stdout.write(JSON.stringify({ ok: true, results }, null, 2) + '\n')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
