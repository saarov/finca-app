// A scale that is really this Mac.
//
//   npm run scale:sim               a Timemore Black Mirror Dot
//   npm run scale:sim -- --lunar    an Acaia Lunar
//   npm run scale:sim -- --pearl    an original Acaia Pearl
//   npm run scale:sim -- --pearl-s  an Acaia Pearl S
//
// Advertises over Bluetooth as the scale would, offers its services, and
// speaks its protocol — the same bytes lib/scale/dot.ts and lib/scale/acaia.ts
// read — so the iOS app, or Chrome, connects to it exactly as it would to the
// real thing. Unlike the fake in check-round41-scale.mjs, nothing in the app
// is replaced: this tests the Bluetooth too, pairing included.
//
// The weight is whatever you tell it. Type a command and press return:
//
//   18.4          put 18.4 g on the scale (replaces what is there)
//   +350          add 350 g (a brewer, a cup)
//   -18           take 18 g off
//   pour 250 60   pour 250 g of water over 60 seconds
//   brew          a whole pour-over: bloom, two pours, drawdown (~2:30)
//   shot          an espresso: 36 g in the cup over about 28 s
//   tare          press the scale's own tare button
//   clear         empty the scale
//   battery 15    set the battery level
//   quiet         stop sending (out of range); type it again to come back
//   q             quit
//
// The Dot, like the real one, will not let the phone subscribe to its
// readings without pairing first, which is the thing most worth testing
// before the scale arrives. `--no-pairing` turns that off. The Lunar needs no
// pairing, but goes quiet five seconds after the phone's last heartbeat, as
// the real one does. The original Pearl is that protocol under a name with no
// "Pearl" in it, on the old service, where one characteristic both notifies
// and takes commands. A Pearl S is the Lunar under another name, plus the
// info message it sends as soon as it is identified.
//
// `--verbose` prints every write the phone makes, in hex.
//
// It does not work with a phone signed in to the same iCloud account as this
// Mac. Tried on 2026-10-03 with the owner's iPhone: the phone recognises the
// Mac's rotating private addresses as the Mac itself, so its list mostly shows
// the Mac's own name instead of the scale's, and the one time the scale did
// appear, connecting timed out — this Mac's Bluetooth log shows no incoming
// connection at all, though the service was registered and advertising. Use
// a phone or a Chrome laptop on a different Apple account, or none.
//
// The first run asks for Bluetooth permission for the terminal app. If the
// phone's list does not show the scale under its name, iOS may be using this
// Mac's own name instead: rename the Mac (System Settings → General → About)
// to something starting TIMEMORE, LUNAR, PEARL or PROCH for the test.

import CoreBluetooth
import Foundation

let args = CommandLine.arguments
let pearl = args.contains("--pearl")
let pearlS = args.contains("--pearl-s")
/// Any Acaia: one protocol, and everything below that is not the Dot's.
let acaia = pearl || pearlS || args.contains("--lunar")
let pairing = !acaia && !args.contains("--no-pairing")
let label = pearl || pearlS ? "Acaia Pearl" : acaia ? "Acaia Lunar" : "Timemore Black Mirror Dot"
/// Every write from the phone, in hex — for finding where a connection stalls.
let verbose = args.contains("--verbose")

func uuid(_ s: String) -> CBUUID { CBUUID(string: s) }

struct Model {
    let name: String
    let service: CBUUID
    let notify: CBUUID
    let command: CBUUID
}

let model = pearl
    ? Model(
        name: "PROCH-SIM001",
        service: uuid("1820"),
        notify: uuid("2A80"),
        command: uuid("2A80"))
    : acaia
    ? Model(
        name: pearlS ? "PEARLS-SIM001" : "LUNAR-SIM001",
        service: uuid("49535343-FE7D-4AE5-8FA9-9FAFD205E455"),
        notify: uuid("49535343-1E4D-4BD9-BA61-23C647249616"),
        command: uuid("49535343-8841-43F4-A8D4-ECBE34729BB3"))
    : Model(
        name: "TIMEMORE_Dot_SIM",
        service: uuid("FFF0"),
        notify: uuid("FFF1"),
        command: uuid("FFF2"))

// MARK: - Protocols

/// The Dot: A5 5A | class | type | len (2, BE) | payload | trailer (2).
/// The trailer is not checked by anything, so it is sent as zeros.
func dotFrame(_ cls: UInt8, _ type: UInt8, _ payload: [UInt8]) -> [UInt8] {
    [0xA5, 0x5A, cls, type, UInt8(payload.count >> 8), UInt8(payload.count & 0xFF)] + payload + [0, 0]
}

func dotWeight(_ grams: Double) -> [UInt8] {
    let raw = UInt32(bitPattern: Int32((grams * 10).rounded()))
    return dotFrame(0x01, 0x01, [UInt8(raw >> 24 & 0xFF), UInt8(raw >> 16 & 0xFF), UInt8(raw >> 8 & 0xFF), UInt8(raw & 0xFF), 0, 0, 0, 0, 0])
}

func dotBattery(_ percent: Int) -> [UInt8] { dotFrame(0x01, 0x05, [0x02, UInt8(percent)]) }

/// Timemore's published protocol: opcode 03 (write), command 0D (tare), no payload.
let DOT_TARE: [UInt8] = [0xA5, 0x5A, 0x03, 0x0D, 0x00, 0x00, 0x64, 0xD1]

/// Acaia: EF DD | type | payload (first byte is its own length) | two sums.
func acaiaMessage(_ type: UInt8, _ payload: [UInt8]) -> [UInt8] {
    var even: UInt8 = 0, odd: UInt8 = 0
    for (i, b) in payload.enumerated() {
        if i % 2 == 0 { even &+= b } else { odd &+= b }
    }
    return [0xEF, 0xDD, type] + payload + [even, odd]
}

func acaiaWeight(_ grams: Double) -> [UInt8] {
    let raw = Int((abs(grams) * 10).rounded())
    return acaiaMessage(0x0C, [8, 0x05, UInt8(raw & 0xFF), UInt8(raw >> 8 & 0xFF), 0, 0, 1, grams < 0 ? 0x02 : 0])
}

func acaiaStatus(_ percent: Int) -> [UInt8] { acaiaMessage(0x08, [7, UInt8(percent), 2, 0, 0, 0, 1]) }

/// What a Pearl S says on connecting. The contents are not read by anything.
let ACAIA_INFO = acaiaMessage(0x07, [9, 1, 2, 3, 4, 5, 6, 7, 8])

// MARK: - The scale

final class Scale: NSObject, CBPeripheralManagerDelegate {
    var manager: CBPeripheralManager!
    var notifyCharacteristic: CBMutableCharacteristic!
    var subscribers: [CBCentral] = []

    /// What is physically on the platform, and what the last tare took off.
    var onPlatform = 0.0
    var offset = 0.0
    var battery = 82
    var quiet = false

    // The Lunar talks only once identified and asked, and only while it hears heartbeats.
    var identified = false
    var asked = false
    var lastHeartbeat = Date.distantPast
    var wasQuiet = false

    /// A pour in progress: grams per tick until `remaining` runs out.
    var pours: [(perTick: Double, remaining: Int)] = []
    var script: [(at: Double, action: () -> Void)] = []
    var scriptStart: Date?

    var pending: [Data] = []
    var ticks = 0

    override init() {
        super.init()
        manager = CBPeripheralManager(delegate: self, queue: .main)
    }

    var reading: Double { ((onPlatform - offset) * 10).rounded() / 10 }

    func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        switch peripheral.state {
        case .poweredOn:
            setUp()
        case .unauthorized:
            say("Bluetooth permission was refused. Allow it for this terminal in System Settings → Privacy & Security → Bluetooth, then run again.")
            exit(1)
        case .poweredOff:
            say("Bluetooth is off on this Mac.")
        default:
            break
        }
    }

    func setUp() {
        var properties: CBCharacteristicProperties = [.notify]
        if pairing { properties.insert(.notifyEncryptionRequired) }
        // An original Pearl has one characteristic for both directions.
        let shared = model.notify == model.command
        if shared { properties.formUnion([.write, .writeWithoutResponse]) }
        var permissions: CBAttributePermissions = pairing ? [.readEncryptionRequired] : [.readable]
        if shared { permissions.insert(.writeable) }
        notifyCharacteristic = CBMutableCharacteristic(type: model.notify, properties: properties, value: nil, permissions: permissions)
        let service = CBMutableService(type: model.service, primary: true)
        if shared {
            service.characteristics = [notifyCharacteristic]
        } else {
            // The Dot's command characteristic is write-without-response only,
            // by Timemore's own table, so a write that asks for a response is
            // refused here as it is by the real scale.
            let commandProperties: CBCharacteristicProperties = acaia ? [.write, .writeWithoutResponse] : [.writeWithoutResponse]
            let command = CBMutableCharacteristic(type: model.command, properties: commandProperties, value: nil, permissions: [.writeable])
            service.characteristics = [notifyCharacteristic, command]
        }
        manager.add(service)
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didAdd service: CBService, error: Error?) {
        if let error {
            say("Could not add the service: \(error.localizedDescription)")
            exit(1)
        }
        manager.startAdvertising([
            CBAdvertisementDataLocalNameKey: model.name,
            CBAdvertisementDataServiceUUIDsKey: [model.service],
        ])
    }

    func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
        if let error {
            say("Could not advertise: \(error.localizedDescription)")
            exit(1)
        }
        say("Advertising as \(model.name)\(pairing ? " (pairing required, like the real Dot)" : ""). In Finca: Settings → Scale → \(label).")
        Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in self?.tick() }
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didSubscribeTo characteristic: CBCharacteristic) {
        subscribers.append(central)
        say("Phone subscribed\(acaia ? ", waiting for it to identify itself" : ""): sending weights.")
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didUnsubscribeFrom characteristic: CBCharacteristic) {
        subscribers.removeAll { $0.identifier == central.identifier }
        identified = false
        asked = false
        say("Phone disconnected.")
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveRead request: CBATTRequest) {
        say("Phone read \(request.characteristic.uuid).")
        request.value = Data()
        manager.respond(to: request, withResult: .success)
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveWrite requests: [CBATTRequest]) {
        for request in requests {
            if verbose, let value = request.value {
                say("Phone wrote \(value.map { String(format: "%02X", $0) }.joined(separator: " "))")
            }
            guard let value = request.value else { continue }
            received(Array(value))
        }
        if let first = requests.first { manager.respond(to: first, withResult: .success) }
    }

    func received(_ bytes: [UInt8]) {
        if acaia {
            guard bytes.count >= 3, bytes[0] == 0xEF, bytes[1] == 0xDD else { return }
            switch bytes[2] {
            case 0x0B:
                if !identified {
                    say("Phone identified itself.")
                    if pearlS {
                        send(ACAIA_INFO)
                        say("Sent the info message a Pearl S opens with.")
                    }
                }
                identified = true
            case 0x0C:
                if identified && !asked { say("Phone asked for weights.") }
                asked = asked || identified
                lastHeartbeat = Date()
            case 0x00:
                lastHeartbeat = Date()
            case 0x04:
                offset = onPlatform
                say("Tared from the phone.")
            default:
                break
            }
        } else {
            if bytes == DOT_TARE {
                offset = onPlatform
                send(dotFrame(0x03, 0x0D, [0x01]))
                say("Tared from the phone.")
            }
        }
    }

    func tick() {
        ticks += 1

        // Scripted brews, then pours in progress.
        if let start = scriptStart {
            let elapsed = Date().timeIntervalSince(start)
            while let next = script.first, next.at <= elapsed {
                script.removeFirst()
                next.action()
            }
            if script.isEmpty { scriptStart = nil }
        }
        if !pours.isEmpty {
            for i in pours.indices {
                onPlatform += pours[i].perTick
                pours[i].remaining -= 1
            }
            pours.removeAll { $0.remaining <= 0 }
        }

        guard !subscribers.isEmpty, !quiet else { return }

        if acaia {
            guard identified, asked else { return }
            let silent = Date().timeIntervalSince(lastHeartbeat) > 5
            if silent != wasQuiet {
                say(silent ? "No heartbeat for 5 s: going quiet, as an Acaia does." : "Heartbeat back: talking again.")
                wasQuiet = silent
            }
            if silent { return }
            send(acaiaWeight(reading))
            if ticks % 50 == 0 { send(acaiaStatus(battery)) }
        } else {
            send(dotWeight(reading))
            if ticks % 300 == 0 { send(dotBattery(battery)) }
        }
    }

    func send(_ bytes: [UInt8]) {
        let data = Data(bytes)
        if !pending.isEmpty || !manager.updateValue(data, for: notifyCharacteristic, onSubscribedCentrals: nil) {
            // The queue is full; keep the newest few and send when there is room.
            pending.append(data)
            if pending.count > 5 { pending.removeFirst(pending.count - 5) }
        }
    }

    func peripheralManagerIsReady(toUpdateSubscribers peripheral: CBPeripheralManager) {
        while let data = pending.first, manager.updateValue(data, for: notifyCharacteristic, onSubscribedCentrals: nil) {
            pending.removeFirst()
        }
    }

    // MARK: Commands

    func pour(_ grams: Double, over seconds: Double) {
        let ticks = max(1, Int(seconds * 10))
        pours.append((grams / Double(ticks), ticks))
    }

    func run(_ steps: [(Double, () -> Void)], _ description: String) {
        script = steps.map { (at: $0.0, action: $0.1) }
        scriptStart = Date()
        say(description)
    }

    func command(_ line: String) {
        let parts = line.split(separator: " ").map(String.init)
        guard let word = parts.first else { return }
        switch word {
        case "q", "quit", "exit":
            exit(0)
        case "tare", "t":
            offset = onPlatform
            say("Tared from the scale's button.")
        case "clear":
            onPlatform = 0
            offset = 0
            pours = []
            script = []
            say("Scale empty.")
        case "battery":
            battery = Int(parts.dropFirst().first ?? "") ?? battery
            say("Battery \(battery)%.")
        case "quiet":
            quiet.toggle()
            say(quiet ? "Gone quiet, as if out of range." : "Back in range.")
        case "pour":
            let grams = Double(parts.dropFirst().first ?? "") ?? 50
            let seconds = Double(parts.dropFirst(2).first ?? "") ?? grams / 4
            pour(grams, over: seconds)
            say("Pouring \(grams) g over \(seconds) s.")
        case "brew":
            run([
                (0, { self.pour(45, over: 8) }),
                (45, { self.pour(105, over: 20) }),
                (75, { self.pour(100, over: 20) }),
            ], "Pour-over: bloom 45 g now, to 150 g at 0:45, to 250 g at 1:15. Press Start in Finca first, then this.")
        case "shot":
            run([(6, { self.pour(36, over: 22) })], "Espresso: first drops in 6 s, 36 g over 22 s.")
        default:
            if let value = Double(word) {
                if word.hasPrefix("+") || word.hasPrefix("-") {
                    onPlatform += value
                } else {
                    onPlatform = value + offset
                }
                say("On the scale it reads \(reading) g.")
            } else {
                say("Not a command. Try: 18.4, +350, pour 250 60, brew, shot, tare, clear, battery 15, quiet, q")
            }
        }
    }
}

func say(_ text: String) {
    print("  \(text)")
    fflush(stdout)
}

let scale = Scale()
print("Finca scale simulator — \(label)")
print("Commands: 18.4, +350, -18, pour 250 60, brew, shot, tare, clear, battery 15, quiet, q")

// Commands come in on their own thread; the scale lives on the main one.
Thread {
    while let line = readLine() {
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        DispatchQueue.main.async { scale.command(trimmed) }
    }
    DispatchQueue.main.async { exit(0) }
}.start()

RunLoop.main.run()
