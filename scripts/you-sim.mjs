#!/usr/bin/env node
/**
 * This Mac as a Sanremo YOU's Wi-Fi module, for trying the iOS app's machine
 * support without the machine: HTTP on port 80 and the shot's WebSocket on
 * port 81, on every interface, so the app in the iOS Simulator (which shares
 * this Mac's network) or on a phone on the same Wi-Fi can reach it at this
 * Mac's address. Unlike the Bluetooth scale sim, this works with the owner's
 * own iPhone: it is plain Wi-Fi, and iCloud has no opinion about it.
 *
 * It speaks what `src/lib/machine/you.ts` expects, which is what the Home
 * Assistant integrations and Beanconqueror say the real module speaks:
 *
 * - `POST /ajax/post` with `key=105` (who it is) and `key=150` (the status
 *   and setpoint arrays).
 * - `GET /api/runtime`, `/api/action/{p1|p2|p3|man}/{start|stop}`,
 *   `/api/action/on`, `/api/action/standby`.
 * - A socket message five times a second, and the stop as
 *   `{"key":220,"id":<group>,"value":0}` on the socket.
 *
 * A shot: three bar of pre-infusion for three seconds, up to nine by five,
 * 2.2 ml/s; P1–P3 end themselves at 45 ml of water through, Manual runs until
 * stopped or a minute. Every command is logged with the time since the shot
 * began, which is the number to read when looking at how early the stop
 * arrives.
 *
 * Nothing here is installed: the WebSocket is the few lines of RFC 6455 a
 * server needs for text messages, so the sim needs no package.
 *
 *     node scripts/you-sim.mjs [--http 80] [--ws 81] [--off] [--busy] [--many]
 *
 * `--off` starts it switched off; `--busy` goes quiet on the socket after a
 * second, which is what another app taking the machine looks like; `--many`
 * keeps every socket open rather than only the newest.
 */
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { networkInterfaces } from 'node:os'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name)
  return i > -1 ? Number(process.argv[i + 1]) : fallback
}
const HTTP_PORT = arg('--http', 80)
const WS_PORT = arg('--ws', 81)
const BUSY = process.argv.includes('--busy')
const MANY = process.argv.includes('--many')

const PROGRAMS = ['p1', 'p2', 'p3', 'man']
const you = {
  power: process.argv.includes('--off') ? 0 : 1,
  group: 0,
  shotAt: 0,
  vol: 0,
}

const since = () => (you.shotAt ? `+${((Date.now() - you.shotAt) / 1000).toFixed(2)}s` : '')
const log = (what) => console.log(`${new Date().toISOString().slice(11, 23)} ${since().padEnd(8)} ${what}`)

function startShot(group) {
  if (you.power !== 1) return log(`start ignored: machine is ${you.power ? 'not on' : 'off'}`)
  if (you.group !== 0) return log('start ignored: a shot is running')
  you.group = group
  you.shotAt = Date.now()
  you.vol = 0
  log(`shot started: ${PROGRAMS[group - 1]}`)
}

function endShot(why) {
  if (you.group === 0) return
  log(`shot ended (${why}) at ${you.vol.toFixed(1)} ml`)
  you.group = 0
}

// The shot runs on one clock of its own, five times a second, whatever is
// listening. It used to advance with each message sent, so every extra socket
// made the shot run faster: six open sockets ended a P1 in three seconds.
setInterval(() => {
  if (you.group === 0) return
  you.vol += 0.44
  const t = (Date.now() - you.shotAt) / 1000
  if (you.group <= 3 && you.vol >= 45) endShot('programmed volume')
  else if (t > 60) endShot('a minute')
}, 200)

function frame() {
  const t = (Date.now() - you.shotAt) / 1000
  const bar = you.group !== 0 ? (t < 3 ? 3 : Math.min(9, 3 + (t - 3) * 3)) : 1
  return JSON.stringify({
    status: you.power,
    description: ['OFF', 'ON', 'ECO', 'SLEEP'][you.power],
    groupStatus: you.group,
    statusPhase: you.group !== 0 ? 1 : 0,
    alarms: 0,
    warnings: 0,
    tempBoilerCoffe: 93,
    tempBolierService: 121,
    pumpServicesPress: 118,
    pumpPress: Math.round(bar * 10),
    counterVol: Math.round(you.vol * 10),
    realtimeFlow: you.group !== 0 ? 22 : 0,
    setPressPaddle: 0,
    doses: { key1: 45, key2: 60, key3: 80, keyTea: 0 },
  })
}

/* HTTP --------------------------------------------------------------------- */

createServer((req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  let raw = ''
  req.on('data', (chunk) => (raw += chunk))
  req.on('end', () => {
    const path = (req.url ?? '/').split('?')[0]
    // A probe page in the app can post what it saw, to be read here.
    if (req.method === 'POST' && path === '/report') {
      log(`report:\n${raw}`)
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*' })
      return res.end()
    }
    if (req.method === 'POST' && path === '/ajax/post') {
      const key = new URLSearchParams(raw).get('key')
      log(`POST key=${key}`)
      if (key === '105') {
        return send(200, { key: 105, status: 5, mac: 'AABBCCDDEEFF', ssid: 'sim', rssi: -50, fwVer: '0.14.000', name: 'YOU-SIM' })
      }
      if (key === '150') {
        const status = Array(32).fill(0)
        status[12] = you.power
        status[15] = 928
        status[16] = 931
        status[17] = 121
        status[18] = 118
        status[19] = you.group ? 90 : 10
        status[23] = 1
        return send(200, { key: 150, status, settings: [1210, 930, 930, 12] })
      }
      return send(200, { key: Number(key), result: false })
    }
    log(`GET ${path}`)
    if (path === '/') {
      res.writeHead(302, { Location: '/you.html' })
      return res.end()
    }
    if (path === '/api/runtime') return send(200, { result: true })
    if (path === '/api/doses') return send(200, { key1: 45, key2: 60, key3: 80, keyTea: 0 })
    const action = path.match(/^\/api\/action\/(p1|p2|p3|man)\/(start|stop)$/)
    if (action) {
      if (action[2] === 'start') startShot(PROGRAMS.indexOf(action[1]) + 1)
      else endShot('HTTP stop')
      return send(200, { result: true })
    }
    if (path === '/api/action/on') return (you.power = 1), log('power on'), send(200, { result: true })
    if (path === '/api/action/standby') return (you.power = 0), endShot('standby'), log('standby'), send(200, { result: true })
    // The real module drops unknown paths; a 404 is kinder to a person with curl.
    return send(404, {})
  })
}).listen(HTTP_PORT, '0.0.0.0', () => log(`HTTP on :${HTTP_PORT}`))

/* WebSocket ---------------------------------------------------------------- */

const sockets = new Set()

function textFrame(text) {
  const payload = Buffer.from(text)
  const length = payload.length
  const head =
    length < 126
      ? Buffer.from([0x81, length])
      : Buffer.from([0x81, 126, (length >> 8) & 255, length & 255])
  return Buffer.concat([head, payload])
}

/** Client messages are masked; only short text, close and ping are expected. */
function readFrames(buffer, onText, onClose) {
  let offset = 0
  while (offset + 2 <= buffer.length) {
    const opcode = buffer[offset] & 0x0f
    let length = buffer[offset + 1] & 0x7f
    let at = offset + 2
    if (length === 126) {
      length = buffer.readUInt16BE(at)
      at += 2
    } else if (length === 127) {
      return buffer.length
    }
    const mask = buffer.subarray(at, at + 4)
    at += 4
    if (at + length > buffer.length) break
    const data = Buffer.from(buffer.subarray(at, at + length).map((b, i) => b ^ mask[i % 4]))
    if (opcode === 0x1) onText(data.toString())
    else if (opcode === 0x8) onClose()
    offset = at + length
  }
  return offset
}

const wsServer = createServer((_req, res) => {
  res.writeHead(426)
  res.end()
})
wsServer.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key']
  const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  )
  // One socket at a time, the newest: what Beanconqueror reports of the real
  // module (an app that connects takes the machine, and the one before stops
  // hearing from it). `--many` keeps them all, to see what an app does with
  // sockets it has forgotten about.
  if (!MANY) {
    for (const older of sockets) {
      log('an earlier socket is dropped: the module serves the newest')
      older.destroy()
    }
  }
  sockets.add(socket)
  log(`socket opened (${sockets.size} open)`)
  const openedAt = Date.now()
  let pending = Buffer.alloc(0)
  const ticker = setInterval(() => {
    if (BUSY && Date.now() - openedAt > 1000) return
    socket.write(textFrame(frame()))
  }, 200)
  socket.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk])
    const used = readFrames(
      pending,
      (text) => {
        if (text === '{}') return
        log(`socket: ${text}`)
        try {
          const message = JSON.parse(text)
          if (message.key === 220 && message.value === 0) {
            if (message.id === 0) log('!! a stop naming group 0: the real machine would switch off')
            else if (message.id === you.group) endShot('socket stop')
          }
        } catch {
          // Not JSON: logged above, ignored.
        }
      },
      () => socket.end(Buffer.from([0x88, 0x00])),
    )
    pending = pending.subarray(used)
  })
  const close = () => {
    clearInterval(ticker)
    if (sockets.delete(socket)) log(`socket closed (${sockets.size} open)`)
  }
  socket.on('close', close)
  socket.on('error', close)
})
wsServer.listen(WS_PORT, '0.0.0.0', () => {
  log(`WebSocket on :${WS_PORT}`)
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n.address)
  log(`In Finca → Settings → Espresso machine, use ${addresses[0] ?? 'this Mac’s address'}`)
})
