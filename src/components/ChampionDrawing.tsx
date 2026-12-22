import type { ReactNode } from 'react'

/**
 * The brewer a champion won with, drawn, for the top of their recipe where
 * there is no photo we are allowed to use (`CHAMPION_PHOTOS` in
 * lib/library.ts). Each is the thing itself, taken from pictures of the real
 * one, doing the step their recipe turns on: the valve shut on Jaafar's, the
 * Melodrip under Wölfl's water, Stanica's AeroPress standing on its head.
 *
 * Nobody is drawn. A face that is nearly someone is worse than none, and it is
 * the brewer that tells the person reading what they will need.
 *
 * In the app's own tokens, and always the dark theme's, because the section
 * `Screen` puts a backdrop in declares them (see `backdrop` there). Everything
 * is laid out in one 360 by 226 box with the table at y = 215; the parts below
 * stand on it, centred on x = 168 unless told otherwise.
 *
 * `z-1` lifts the drawing over the two fades `Screen` lays on a backdrop. They
 * are there to make a photo quiet enough to read on, and nothing here is under
 * the text; left on top they only greyed the feet of the server.
 */
export function ChampionDrawing({ id }: { id: string }) {
  const drawing = DRAWINGS[id]
  if (!drawing) return null
  return (
    <div className="h-full bg-accent-soft">
      <svg
        viewBox="10 0 360 226"
        role="img"
        aria-label={drawing.label}
        className="absolute inset-x-0 z-1 top-[calc(var(--safe-bar-t)+6.25rem)] mx-auto w-full max-w-[24rem] overflow-visible"
      >
        {drawing.art}
      </svg>
    </div>
  )
}

export function hasDrawing(id: string): boolean {
  return id in DRAWINGS
}

const INK = 'var(--ink)'
const GLASS = 'var(--surface)'
const COPPER = 'var(--accent-fill)'
const COFFEE = 'var(--accent)'
const WATER = 'var(--water)'
/** Wet grounds: the same brown in every one, so it is not a token. */
const GROUNDS = '#4a2c1b'

function Shadow({ cx = 168, rx = 78 }: { cx?: number; rx?: number }) {
  return <ellipse cx={cx} cy={217} rx={rx} ry={5} fill={INK} opacity={0.1} />
}

/**
 * The glass server the drippers sit on: a short neck, then straight sides
 * opening to the base, like the ones sold with a V60. It was round at first,
 * and read as a squat teapot. `dripping` is off while a valve is shut.
 */
function Server({ dripping = true }: { dripping?: boolean }) {
  return (
    <>
      <Shadow rx={64} />
      <path d="M139 135H197V143L211 203Q213 215 202 215H134Q123 215 125 203L139 143Z" fill={GLASS} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <path d="M130.8 185H205.2L209.5 203.4Q211 213.5 202 213.5H134Q125 213.5 126.5 203.4Z" fill={COFFEE} />
      {dripping && <path d="M168 128V185" stroke={COFFEE} strokeWidth={3} strokeLinecap="round" />}
      <path d="M200 149H224Q238 149 236 163L232 189Q230 200 213 200" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
    </>
  )
}

/** The collar between dripper and server. */
function Collar() {
  return <rect x={128} y={122} width={80} height={13} rx={6.5} fill={INK} />
}

/**
 * A kettle after the Fellow Stagg EKG: the body flaring to its foot, a flat
 * lid, and the grip hanging off a short arm. The spout leaves low, climbs
 * nearly straight and turns out only at its tip, at (198, 12). It leans out a
 * little more than the real one, and the kettle is held high, so that it
 * passes a dripper's rim (which reaches x = 236 at y = 62) without the arch it
 * had at first, which looked like somebody else's kettle. The lid's knob is
 * copper, or blue for the cooler one.
 */
function Kettle({ cool = false }: { cool?: boolean }) {
  return (
    <>
      <path d="M198 12C208 11 213 15 218 23C225 34 232 48 237 60C240 69 245 74 257 74" fill="none" stroke={INK} strokeWidth={5.5} strokeLinejoin="round" />
      <g transform="translate(-12 -22)">
        <path d="M274 28Q274 26 276 26H314Q316 26 316 28V44C316 62 328 82 328 98Q328 105 320 105H270Q262 105 262 98C262 82 274 62 274 44Z" fill={INK} />
        <path d="M275 32H315" stroke="var(--on-strong)" strokeOpacity={0.35} strokeWidth={1.5} />
        <rect x={285} y={20} width={20} height={5} rx={2} fill={cool ? WATER : COPPER} />
        <path d="M314 43H338" stroke={INK} strokeWidth={9} />
        <path d="M337 30L355 80" stroke={INK} strokeWidth={10.5} strokeLinejoin="round" />
      </g>
    </>
  )
}

function Stream({ to = 63, width = 3.5 }: { to?: number; width?: number }) {
  return <path d={`M190 ${to}V30C190 21 192 15 198 12`} fill="none" stroke={WATER} strokeWidth={width} strokeLinecap="round" />
}

/** The second kettle of the two-temperature recipes, on its base, with its back to the brewer. */
function WaitingKettle() {
  return (
    <>
      <ellipse cx={284} cy={217} rx={44} ry={4} fill={INK} opacity={0.1} />
      <g transform="translate(477.4 144.4) scale(-0.72 0.72)">
        <rect x={240} y={85} width={86} height={13} rx={3} fill={INK} />
        <circle cx={254} cy={91.5} r={3} fill={WATER} />
        <Kettle cool />
      </g>
    </>
  )
}

/** Turns a drawing to face the other way, so that nine in a row are not nine the same. */
function Mirrored({ children }: { children: ReactNode }) {
  return <g transform="translate(380 0) scale(-1 1)">{children}</g>
}

/** A crimped edge seen from a little above: an ellipse whose rim goes in and out. */
function crimped(cx: number, cy: number, rx: number, ry: number, folds: number, depth: number): string {
  const steps = folds * 8
  const points = Array.from({ length: steps }, (_, i) => {
    const turn = (i / steps) * Math.PI * 2
    const out = 1 + depth * Math.cos(turn * folds)
    return `${(cx + rx * out * Math.cos(turn)).toFixed(1)} ${(cy + ry * out * Math.sin(turn)).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
}

/** The Origami: a cone folded into pleats, with the filter's edge following them. */
function Origami({ children }: { children?: ReactNode }) {
  const pleats = [-64, -54, -39, -20, 0, 20, 39, 54, 64]
  return (
    <>
      <path d="M100 62A68 14 0 0 0 236 62L185 124Q168 130 151 124Z" fill={COPPER} />
      {pleats.map((x) => (
        <path
          key={x}
          d={`M${168 + x} ${(62 + 13.7 * Math.sqrt(1 - (x / 68) ** 2)).toFixed(1)}L${168 + x * 0.25} ${127 - Math.abs(x) * 0.03}`}
          stroke="var(--on-accent)"
          strokeOpacity={0.38}
          strokeWidth={2}
          strokeLinecap="round"
        />
      ))}
      <path d={crimped(168, 62, 66, 13.5, 20, 0.045)} fill={GLASS} stroke={COPPER} strokeWidth={3} strokeLinejoin="round" />
      {children ?? <ellipse cx={168} cy={64} rx={50} ry={8} fill={GROUNDS} />}
    </>
  )
}

/** The straight-sided jug an AeroPress is pressed into; its rim is at y = 147. */
function Jug({ children }: { children?: ReactNode }) {
  return (
    <>
      <Shadow rx={64} />
      <path d="M128 147H208L204 207Q203 215 196 215H140Q133 215 132 207Z" fill={GLASS} />
      {children}
      <path d="M128 147H208L204 207Q203 215 196 215H140Q133 215 132 207Z" fill="none" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <path d="M208 159H222Q235 159 234 172L232 190Q231 200 206 200" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
    </>
  )
}

/** An AeroPress's chamber the right way up, on the jug: tube, the wide flange, the ribbed cap. */
function Chamber({ filledFrom }: { filledFrom: number }) {
  return (
    <>
      <rect x={144} y={56} width={48} height={74} rx={3} fill={GLASS} />
      <rect x={144} y={filledFrom} width={48} height={130 - filledFrom} fill={GROUNDS} />
      <rect x={144} y={56} width={48} height={74} rx={3} fill="none" stroke={COPPER} strokeWidth={3.5} />
      <Marks y={72} />
      <rect x={122} y={128} width={92} height={6} rx={3} fill={COPPER} />
      <rect x={140} y={134} width={56} height={13} rx={3} fill={INK} />
      {[148, 156, 164, 172, 180, 188].map((x) => (
        <path key={x} d={`M${x} 137V144`} stroke="var(--on-strong)" strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
      ))}
    </>
  )
}

/** The four rings down the side of the chamber that say how full it is, clear of the water going in. */
function Marks({ y }: { y: number }) {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={155} cy={y + i * 14} r={3.2} fill="none" stroke={COPPER} strokeWidth={1.8} />
      ))}
    </>
  )
}

const DRAWINGS: Record<string, { label: string; art: ReactNode }> = {
  // Nas Jaafar: a wide glass cone on the Switch's base, valve shut, so nothing drips.
  '55259fc1-2aef-445d-8288-bf9152323a23': {
    label: 'A wide glass cone on a Hario Switch base, steeping with the valve shut',
    art: (
      <>
        <Server dripping={false} />
        <path d="M150 100H186C186 110 190 114 206 116V124H130V116C146 114 150 110 150 100Z" fill={INK} strokeLinejoin="round" />
        <rect x={118} y={115} width={100} height={9} rx={4.5} fill={INK} />
        <rect x={146} y={123} width={44} height={12} rx={3} fill={INK} />
        <path d="M196 113L230 106" stroke={COPPER} strokeWidth={7} strokeLinecap="round" />
        <path d="M98 58A70 13 0 0 0 238 58L188 101H148Z" fill={GLASS} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <path d="M109 66Q168 82 227 66L187 99.5H149Z" fill={GROUNDS} />
        {[-46, -24, 0, 24, 46].map((x) => (
          <path key={x} d={`M${168 + x} ${74 - Math.abs(x) * 0.05}L${168 + x * 0.32} 98`} stroke={INK} strokeOpacity={0.3} strokeWidth={2} strokeLinecap="round" />
        ))}
        <ellipse cx={168} cy={58} rx={70} ry={13} fill={GLASS} stroke={INK} strokeWidth={3} />
        <ellipse cx={168} cy={61} rx={58} ry={8.5} fill={GROUNDS} />
        <Stream to={60} />
        <Kettle />
      </>
    ),
  },
  // George Peng: the Solo, ridged round like a pot, and a cooler kettle for the last pour.
  '1ec527f0-b495-4653-904b-e8467137c21b': {
    label: 'A ridged Solo dripper over a glass server, with a second, cooler kettle waiting',
    art: (
      <>
        <g transform="translate(-42 0)">
          <Server />
          <Collar />
          <ellipse cx={168} cy={119} rx={52} ry={7} fill={COPPER} />
          <path d="M112 60A56 11 0 0 0 224 60L198 117Q168 124 138 117Z" fill={COPPER} />
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={`M${120.5 + i * 3.7} ${79 + i * 8}Q168 ${92 + i * 7.4} ${215.5 - i * 3.7} ${79 + i * 8}`} fill="none" stroke="var(--on-accent)" strokeOpacity={0.38} strokeWidth={2} strokeLinecap="round" />
          ))}
          <ellipse cx={168} cy={60} rx={56} ry={11} fill={GLASS} stroke={COPPER} strokeWidth={3} />
          <ellipse cx={168} cy={62} rx={44} ry={7} fill={GROUNDS} />
          <Stream to={61} />
          <Kettle />
        </g>
        <WaitingKettle />
      </>
    ),
  },
  // Martin Wölfl: the OREA, and a Melodrip breaking the stream into drops.
  '1d4063f7-758d-41a9-b554-aea740e17428': {
    label: 'A flat-bottomed OREA dripper, with a Melodrip turning the water into drops',
    art: (
      <>
        <Server />
        <path d="M112 121C126 113 136 125 150 121H186C200 125 210 113 224 121C214 131 202 127 190 128H146C134 127 122 131 112 121Z" fill={INK} />
        <path d="M118 72A50 10 0 0 0 218 72L200 122Q168 129 136 122Z" fill={COPPER} />
        <path d="M142 128H194L190 136H146Z" fill={COPPER} />
        <ellipse cx={168} cy={72} rx={50} ry={10} fill={GLASS} stroke={COPPER} strokeWidth={3} />
        <ellipse cx={168} cy={74} rx={39} ry={6} fill={GROUNDS} />
        {[148, 158, 168, 178, 188].map((x, i) => (
          <path key={x} d={`M${x} ${56 + (i % 2) * 3}V${70 + (i % 2) * 2}`} stroke={WATER} strokeWidth={2.6} strokeLinecap="round" strokeDasharray="3 5" />
        ))}
        <path d="M142 48L72 37" stroke={INK} strokeWidth={6} strokeLinecap="round" />
        <path d="M140 46H196V50Q196 55 190 55H146Q140 55 140 50Z" fill={INK} />
        <ellipse cx={168} cy={46} rx={28} ry={4.5} fill={GLASS} stroke={INK} strokeWidth={2.5} />
        <g transform="translate(-10 0)">
          <Stream to={46} />
          <Kettle />
        </g>
      </>
    ),
  },
  // Carlos Medina.
  '3e15bf63-6e96-42b6-8bce-cfbceb8ae8af': {
    label: 'A pleated Origami dripper over a glass server',
    art: (
      <>
        <Server />
        <Collar />
        <Origami />
        <Stream />
        <Kettle />
      </>
    ),
  },
  // Matt Winton: a V60 poured from higher up, and a cooler kettle after the bloom.
  'c2315683-b41f-4b15-95ff-c4ad0280d7be': {
    label: 'A V60 over a glass server, with a second, cooler kettle waiting',
    art: (
      <Mirrored>
        <g transform="translate(-42 0)">
          <Server />
          <rect x={120} y={120} width={96} height={9} rx={4.5} fill={COPPER} />
          <path d="M114 86C92 84 94 114 128 112" fill="none" stroke={COPPER} strokeWidth={7} strokeLinecap="round" />
          <path d="M106 70A62 11 0 0 0 230 70L186 121H150Z" fill={COPPER} strokeLinejoin="round" />
          {[-44, -26, -8, 10, 28].map((x) => (
            <path key={x} d={`M${168 + x} ${84 - Math.abs(x) * 0.06}Q${176 + x * 0.6} 104 ${172 + x * 0.3} 118`} fill="none" stroke="var(--on-accent)" strokeOpacity={0.38} strokeWidth={2} strokeLinecap="round" />
          ))}
          <ellipse cx={168} cy={70} rx={62} ry={11} fill={GLASS} stroke={COPPER} strokeWidth={3} />
          <ellipse cx={168} cy={72} rx={49} ry={7} fill={GROUNDS} />
          <Stream to={71} />
          <Kettle />
        </g>
        <WaitingKettle />
      </Mirrored>
    ),
  },
  // Du Jianing: the Origami again, but with a flat-bottomed wave filter standing up out of it.
  '64299e42-fda6-48a4-830a-92da49c7970a': {
    label: 'An Origami dripper with a flat-bottomed wave filter, over a glass server',
    art: (
      <Mirrored>
        <Server />
        <Collar />
        <Origami>
          <path d="M116 48L124 68Q168 80 212 68L220 48Z" fill={INK} />
          {[-40, -30, -20, -10, 0, 10, 20, 30, 40].map((x) => (
            <path key={x} d={`M${168 + x * 1.12} 55L${168 + x} ${73 - Math.abs(x) * 0.08}`} stroke="var(--on-strong)" strokeOpacity={0.3} strokeWidth={2} strokeLinecap="round" />
          ))}
          <path d={crimped(168, 48, 52, 9.5, 20, 0.05)} fill={INK} stroke="var(--on-strong)" strokeOpacity={0.35} strokeWidth={1.5} strokeLinejoin="round" />
          <ellipse cx={168} cy={50} rx={40} ry={6} fill={GROUNDS} />
        </Origami>
        <Stream to={50} width={5} />
        <Kettle />
      </Mirrored>
    ),
  },
  // Derlin Roa: upright, with the flow control cap holding the water in.
  '1b3eddf7-22e1-4d4e-a2a8-91a195522f8d': {
    label: 'An AeroPress standing upright on a glass jug, being filled',
    art: (
      <>
        <Jug />
        <Chamber filledFrom={84} />
        <g transform="translate(-12 0)">
          <Stream to={83} />
          <Kettle />
        </g>
      </>
    ),
  },
  // Némo Pop: pressed onto the water already in the jug.
  'b226a640-b25b-4205-857f-f728918bdec0': {
    label: 'An AeroPress being pressed into a jug that already holds water',
    art: (
      <g transform="translate(18 0)">
        <Jug>
          <path d="M130.2 180H205.8L204 207Q203 215 196 215H140Q133 215 132 207Z" fill={WATER} />
          <path d="M150 180C152 194 160 188 162 201C166 190 172 203 176 192C180 196 184 187 186 180Z" fill={COFFEE} />
          <path d="M160 147V182M168 147V184M176 147V182" stroke={COFFEE} strokeWidth={3} strokeLinecap="round" />
        </Jug>
        <Chamber filledFrom={104} />
        <rect x={150} y={18} width={36} height={78} fill={GLASS} stroke={INK} strokeWidth={3} />
        <rect x={147} y={92} width={42} height={12} rx={3} fill={INK} />
        <rect x={136} y={11} width={64} height={9} rx={4.5} fill={INK} />
      </g>
    ),
  },
  // George Stanica: upside down on its plunger, the cap waiting beside it.
  '4a7652db-eb38-461a-80af-1af251f5105b': {
    label: 'An AeroPress upside down on its plunger, being filled, with its cap beside it',
    art: (
      <Mirrored>
        <Shadow rx={56} />
        <rect x={150} y={146} width={36} height={62} fill={GLASS} stroke={INK} strokeWidth={3} />
        <rect x={134} y={206} width={68} height={9} rx={4.5} fill={INK} />
        <rect x={144} y={66} width={48} height={98} rx={3} fill={GLASS} />
        <rect x={144} y={86} width={48} height={52} fill={GROUNDS} />
        <rect x={147} y={136} width={42} height={12} rx={3} fill={INK} />
        <rect x={144} y={66} width={48} height={98} rx={3} fill="none" stroke={COPPER} strokeWidth={3.5} />
        <Marks y={90} />
        <rect x={122} y={76} width={92} height={6} rx={3} fill={COPPER} />
        <g transform="translate(-12 0)">
          <Stream to={85} />
          <Kettle />
        </g>
        <ellipse cx={274} cy={217} rx={36} ry={4} fill={INK} opacity={0.1} />
        <rect x={246} y={202} width={56} height={13} rx={3} fill={INK} />
        {[254, 262, 270, 278, 286, 294].map((x) => (
          <path key={x} d={`M${x} 205V212`} stroke="var(--on-strong)" strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
        ))}
      </Mirrored>
    ),
  },
}
