import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const isWin = process.platform === 'win32'
const viteBin = path.join('node_modules', '.bin', isWin ? 'vite.cmd' : 'vite')
const port = 5173

function waitForPort(p, timeout = 30000) {
  const startedAt = Date.now()
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const socket = net.connect({ port: p, host: '127.0.0.1' })
      socket.once('connect', () => {
        socket.destroy()
        resolve()
      })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() - startedAt > timeout) reject(new Error('Vite 启动超时'))
        else setTimeout(tryOnce, 250)
      })
    }
    tryOnce()
  })
}

const vite = spawn(viteBin, ['--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  stdio: 'inherit',
  shell: isWin,
})

let electronProc

async function main() {
  try {
    await waitForPort(port)
  } catch (err) {
    console.error(err.message)
    vite.kill()
    process.exit(1)
  }

  electronProc = spawn(electronPath, ['.'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_SERVER_URL: `http://127.0.0.1:${port}` },
  })

  electronProc.on('exit', () => {
    vite.kill()
    process.exit(0)
  })
}

main()

process.on('SIGINT', () => {
  if (electronProc) electronProc.kill()
  vite.kill()
  process.exit(0)
})
