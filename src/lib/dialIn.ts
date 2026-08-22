import type { GrindAdvice } from './grindAdvice'
import type { MethodId } from './methods'

/**
 * What to change about the grind, and why.
 *
 * The app has recorded `grind_advice` since the beginning: finer, spot on, or
 * coarser, chosen after a brew and read back before the next one of the same
 * method. That loop works, but it has always assumed you already know which
 * way to move — it asks for a conclusion and never explains how to reach one.
 * This module is the missing half: the symptoms that lead to each conclusion.
 *
 * The physics is one sentence. Finer grounds expose more surface and pack
 * tighter, so water takes longer to get through and pulls more out of them;
 * coarser grounds do the opposite. Everything below is that sentence applied
 * to four brewers, and the reason it cannot be one shared card is that the
 * *evidence* differs completely between them.
 *
 * On espresso the grind sets the flow rate, so the shot time is a direct
 * readout of grind size and the strongest signal you have. On a pour-over it
 * is a softer version of the same thing — drawdown drifts rather than
 * doubles. On immersion brewers the water sits in the grounds for however
 * long you decided, so brew time says nothing about the grind at all, and
 * asking "was it fast or slow?" there is asking about a number the user set
 * themselves. Hence `behaviour: null` for French press, and a caveat instead.
 */

export interface DialInCase {
  /** The chip this symptom argues for. */
  advice: GrindAdvice
  /** What it tastes like — the symptom in the cup, which is the honest lead. */
  taste: string
  /**
   * What the brew *did*: flow, time, resistance. Null where the method makes
   * this meaningless, which is any brewer whose contact time you set by hand.
   */
  behaviour: string | null
  /** The one-line mechanism. Why this symptom implies this direction. */
  because: string
}

export interface DialInGuide {
  cases: DialInCase[]
  /**
   * Where this method sits on the coarse-to-fine scale, 0 (coarsest) to 1
   * (finest). Drives the marker on the spectrum, so the advice is anchored to
   * a starting point rather than floating free.
   */
  position: number
  /** The thing about this method that the general rule gets wrong. */
  caveat: string | null
}

/** Shared by every method: nothing to add beyond the taste. */
const SPOT_ON: DialInCase = {
  advice: 'perfect',
  taste: 'Sweet, balanced, nothing sticking out',
  behaviour: null,
  because: 'Leave the grinder where it is and change nothing else either.',
}

const GUIDES: Record<MethodId, DialInGuide> = {
  espresso: {
    position: 0.92,
    caveat:
      'Change the grind or the dose, never both at once — two moves and the next shot cannot tell you which one did it.',
    cases: [
      {
        advice: 'finer',
        taste: 'Sour, sharp, thin, salty',
        behaviour: 'The shot gushed and hit weight early',
        because:
          'Water is escaping before it has taken the sweetness with it. Finer grounds resist more, the shot slows, and the extraction catches up.',
      },
      SPOT_ON,
      {
        advice: 'coarser',
        taste: 'Bitter, ashy, dry and gripping at the finish',
        behaviour: 'The shot dripped, choked, or ran long past target',
        because:
          'Water is sitting in the puck long enough to strip out the harsh end of the bean. Coarser grounds let it move, and the shot stops before that.',
      },
    ],
  },
  pourover: {
    position: 0.62,
    caveat:
      'Pour technique moves the cup as much as the grind does. If the pours were rushed or the bed was left dry at the edges, fix that before touching the grinder.',
    cases: [
      {
        advice: 'finer',
        taste: 'Sour, watery, tea-like, fades fast',
        behaviour: 'The bed drained well before the target time',
        because:
          'The water ran past the grounds instead of through them. Finer grounds hold it in contact for longer and the cup fills out.',
      },
      SPOT_ON,
      {
        advice: 'coarser',
        taste: 'Bitter, drying, astringent, hollow in the middle',
        behaviour: 'Drawdown stalled and the bed was still swamped at target',
        because:
          'The bed has clogged and the last of the water is over-extracting whatever it can still reach. Coarser grounds keep it draining.',
      },
    ],
  },
  aeropress: {
    position: 0.5,
    caveat:
      'Steep time is yours to set here, so it is the other lever: a minute longer is a smaller, gentler change than a step on the grinder.',
    cases: [
      {
        advice: 'finer',
        taste: 'Sour, weak, not much there',
        behaviour: 'The plunger dropped with almost no resistance',
        because:
          'Not enough was pulled out in the time you gave it. Finer grounds extract faster, so the same steep does more.',
      },
      SPOT_ON,
      {
        advice: 'coarser',
        taste: 'Bitter, harsh, muddy',
        behaviour: 'The press fought back and took real effort',
        because:
          'The grounds gave up more than the good part. Coarser grounds slow the extraction down and the press eases with it.',
      },
    ],
  },
  frenchpress: {
    position: 0.08,
    // Immersion is the method where "grind finer" stops being free, and the
    // failure is not a taste — it is silt. Worth saying plainly, because the
    // general sour-means-finer rule walks you straight into it.
    caveat:
      'Full immersion, so brew time is whatever you set and says nothing about the grind. It also has a floor: grind much past medium-coarse and the mesh stops holding the fines back, so a weak cup is usually better fixed with a longer steep than a finer grind.',
    cases: [
      {
        advice: 'finer',
        taste: 'Sour, thin, watery',
        behaviour: null,
        because:
          'The steep did not get enough out. A little finer exposes more of each ground — but try a longer steep first, since that costs you no silt.',
      },
      SPOT_ON,
      {
        advice: 'coarser',
        taste: 'Bitter, muddy, silty, heavy on the tongue',
        behaviour: null,
        because:
          'Too much came out, and the fines that came with it are sitting in the cup. Coarser grounds slow the extraction and leave less behind to sink.',
      },
    ],
  },
}

/**
 * The guide for a method, or null for one this build does not know about.
 *
 * Null rather than a fallback guide on purpose: a made-up method id reaching
 * here means something else is already wrong, and generic advice attached to
 * an unknown brewer would be advice about nothing.
 */
export function dialInFor(method: string): DialInGuide | null {
  return GUIDES[method as MethodId] ?? null
}
