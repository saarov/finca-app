/**
 * The first Work lineup: Unico's specialty coffees as the shop listed them on
 * 2026-11-16, and three V60 recipes for each, written by hand.
 *
 * By hand rather than through suggest-brew so that the first fill spends
 * nothing on the API; every coffee added after this comes from the admin
 * screen through the function, as any suggestion does. To make the two
 * indistinguishable to the app, each recipe here is written in the
 * function's own answer shape (the pour-over tool with reasons: see
 * suggest-brew/index.ts and brewing.ts), and the app reads both through
 * `toSetup` and `guideFrom` in src/lib/brewSuggest.ts and brewGuide.ts.
 *
 * The rules the function's prompt sets were kept as if they applied here,
 * because the overview shows these the same way and credits the same
 * sources:
 *
 * - Every reason names the line of brewing.ts's reference it rests on, and
 *   says only what that line supports. A reason given once is not repeated
 *   on the pours that share it.
 * - Nothing about a coffee the shop does not say. Freshness is never claimed
 *   (no roast date is known), and where the shop gives no roast level
 *   (Monsoon Malabar) no reason leans on one.
 * - The plans are the named techniques in techniques.ts, scaled to the house
 *   dose of 15 g, which the owner chose so that every recipe is one
 *   cup:
 *     Clarity   — Hoffmann's V60 at 1:16.5: bloom, to 60%, to 100%, stir and swirl.
 *     Sweetness — Kasuya's 4:6 at 1:16, the first two fifths split small-then-large.
 *     Body      — Hoffmann's one-cup at 1:15: a bloom and four equal pours.
 *     Double bloom — Standout Coffee's, which is written for 15 g to 250 g
 *                 already: 50 g, 50 g more at 0:30, the rest in one pour at
 *                 1:00, done around 3:00. Added the same day at the owner's
 *                 asking, as a fourth recipe beside the three cups.
 *     Iced      — Japanese style, as the suggester's own iced request asks:
 *                 brewed hot straight onto ice, 30% of the water as ice in
 *                 the carafe (the owner's choice, at the low end of the usual
 *                 30 to 40), at 1:16 counting it. The hot part is a bloom
 *                 and two pours in Hoffmann's manner, done by about 2:45. Added the day after, like the
 *                 double bloom, at the owner's asking.
 *     2 cups    — Hoffmann's V60 as he wrote it, 30 g to 500 g, added on
 *                 2026-11-19 in place of a cups stepper, since the bar never
 *                 makes one V60 for more than two. The Clarity temperature,
 *                 half a step coarser for the deeper bed.
 *   What changes per coffee is the temperature, the grind and the words.
 *
 * Temperatures were brought down on 2026-11-19, after a look at what is
 * brewed now (brewing.ts, temperature): the heavily fermented coffees
 * (anaerobic, thermal shock) to about 90–92, since they dissolve readily and
 * run harsh hot; the honey and the plain natural to 93–94; Kasuya's 4:6 to his
 * own 93 on the light roasts; the medium roast to about 89–90. Washed light
 * roasts stay near boiling, as Hoffmann and Barista Hustle brew them. Each
 * grind lowered by two degrees or more went half a step finer, to keep the
 * time: temperature is a lever on extraction, not a taste (UC Davis).
 *   The iced recipe takes the Clarity temperature and half a step finer,
 *   since less water has to extract as much (brewing.ts,
 *   grind). Its reasons say nothing about ice itself: the reference has no
 *   line on it, and a reason with no line is not given.
 *   The double bloom takes the Clarity cup's temperature and grind, since it
 *   is the same gentle shape (few pours, one of them long) and Standout's
 *   only advice on grind is to hit the times.
 *
 * Grinds are EK43 dial numbers, from the usual V60 range on its standard
 * burrs (about 9 to 11.5): coarser for the 4:6, which is a coarse method,
 * finer for the five-pour body recipe, and half a step finer for the dense,
 * high-grown washed coffees (Kenya, Yirgacheffe). Each one says it is a
 * starting point, because a café EK43's dial is only as true as its last
 * alignment.
 */

export const DOSE_G = 15

/** Shop products, in the order the list shows them. */
export const COFFEES = [
  {
    shop_id: 955,
    name: 'Yirgacheffe Chelchel',
    origin: 'Ethiopia',
    process: 'Washed',
    roast: 'Light',
    flavours: 'Jasmine, lemon, peach, tea, bergamot',
    link: 'https://unicoffee.co.il/product/ethiopia-yirgacheffe/',
    temps: { clarity: 97, sweetness: 93, body: 96 },
    grinds: { clarity: '9.5', sweetness: '9.5', body: '9' },
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, so the jasmine, lemon and bergamot stay clean and easy to pick apart.',
      sweetness:
        'Kasuya’s 4:6 with a small first pour, to bring the peach forward and soften the lemon.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a fuller, tea-like cup with more weight.',
    },
  },
  {
    shop_id: 75295,
    name: 'Thirikwa Gakuyu-ini PB',
    origin: 'Kenya',
    process: 'Washed',
    roast: 'Light',
    flavours: 'Red fruit, biscuit',
    link: 'https://unicoffee.co.il/product/specialty-coffee-kenya-pb-thirikwa-gakuyuini/',
    temps: { clarity: 97, sweetness: 93, body: 96 },
    grinds: { clarity: '9.5', sweetness: '9.5', body: '9' },
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, to keep this Kenya juicy and bright, the red fruit up front.',
      sweetness:
        'Kasuya’s 4:6 with a small first pour, to round the acidity and bring out the biscuit sweetness.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a dense, juicy cup with more weight to it.',
    },
  },
  {
    shop_id: 87474,
    name: 'Las Flores Caturra Chiroso',
    origin: 'Colombia',
    process: 'Two-stage fermentation, thermal shock',
    roast: 'Light',
    flavours: 'Mandarin, yellow fruit, rose tea',
    link: 'https://unicoffee.co.il/product/specialty-coffee-colombia-las-flores-caturra-chiroso/',
    temps: { clarity: 92, sweetness: 91, body: 91 },
    grinds: { clarity: '9.5', sweetness: '10', body: '9' },
    fermented: true,
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, so the rose and mandarin read clearly over the sweetness.',
      sweetness:
        'Kasuya’s 4:6 with a small first pour, leaning into the yellow fruit and the sweetness under it.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a rounder, heavier cup of the same fruit.',
    },
  },
  {
    shop_id: 80542,
    name: 'La Esperanza Aji Bourbon',
    origin: 'Colombia',
    process: 'Honey',
    roast: 'Light',
    flavours: 'Guava, caramel, floral, cinnamon, maple',
    link: 'https://unicoffee.co.il/product/colombia-la-esperanza-aji-bourbon/',
    temps: { clarity: 94, sweetness: 93, body: 93 },
    grinds: { clarity: '9.5', sweetness: '10', body: '9.5' },
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, to separate the guava and florals from the caramel.',
      sweetness:
        'Kasuya’s 4:6 with a small first pour, for the caramel and maple side of this honey coffee.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a heavier cup with the cinnamon and maple deeper.',
    },
  },
  {
    shop_id: 85375,
    name: 'El Diviso Ombligón',
    origin: 'Colombia',
    process: 'Natural anaerobic, thermal shock',
    roast: 'Light',
    flavours: 'Vanilla, marzipan, orange, cranberry, lavender',
    link: 'https://unicoffee.co.il/product/colombia-el-diviso-ombligon/',
    temps: { clarity: 92, sweetness: 91, body: 90 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9' },
    fermented: true,
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, so this very aromatic coffee stays clear, the orange and lavender distinct.',
      sweetness:
        'Kasuya’s 4:6 with a small first pour, for the vanilla, marzipan and candy-like sweetness.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a rich, heavy cup of a very intense coffee.',
    },
  },
  {
    shop_id: 78042,
    name: 'Guji Shakiso',
    origin: 'Ethiopia',
    process: 'Natural anaerobic',
    roast: 'Light',
    flavours: 'Blueberry, raspberry, red wine, floral',
    link: 'https://unicoffee.co.il/product/specialty-coffee-ethiopia-guji-shakiso-natural-anaerobic/',
    temps: { clarity: 92, sweetness: 91, body: 90 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9' },
    fermented: true,
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, so the berries and florals stay bright rather than jammy.',
      sweetness:
        'Kasuya’s 4:6 with a small first pour, leaning into the blueberry and rounding the winey edge.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a jammy, red-wine cup with real weight.',
    },
  },
  {
    shop_id: 81017,
    name: 'Caballero Bomba de Fruta',
    origin: 'Honduras',
    process: 'Natural',
    roast: 'Light',
    flavours: 'Dried fruit, apple, brown sugar',
    link: 'https://unicoffee.co.il/product/honduras-caballero-bomba-de-fruta/',
    temps: { clarity: 94, sweetness: 93, body: 93 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9.5' },
    light: true,
    summaries: {
      clarity: 'A gentle Hoffmann V60 with plenty of water, to bring the apple up bright and clean.',
      sweetness:
        'Kasuya’s 4:6 with a small first pour, for the brown sugar and dried fruit.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a full, syrupy cup of dried fruit.',
    },
  },
  {
    shop_id: 87481,
    name: 'Kigasali',
    origin: 'Rwanda',
    process: 'Fully washed',
    roast: 'Medium',
    flavours: 'Roasted nuts, cocoa, tobacco, caramel',
    link: 'https://unicoffee.co.il/product/specialty-coffee-rwanda-kigasali-fully-washed/',
    temps: { clarity: 90, sweetness: 89, body: 89 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9.5' },
    light: false,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, for a lighter, cleaner cup of nuts and cocoa.',
      sweetness: 'Kasuya’s 4:6 with a small first pour, to bring the caramel forward.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a cocoa-heavy cup with a full body.',
    },
  },
  {
    shop_id: 420,
    name: 'Monsoon Malabar AA',
    origin: 'India',
    process: 'Monsooned',
    roast: null,
    flavours: 'Spice, low acidity, heavy body',
    link: 'https://unicoffee.co.il/product/indian-monsooned/',
    temps: { clarity: 92, sweetness: 91, body: 91 },
    grinds: { clarity: '11', sweetness: '11.5', body: '10.5' },
    light: false,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, for the lightest, cleanest take on a heavy, spicy coffee.',
      sweetness: 'Kasuya’s 4:6 with a small first pour, to find the sweetness under the spice.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for the heavy, spicy cup this coffee is known for.',
    },
  },
  // Added 2026-11-27, the two coffees Unico listed after the first fill,
  // written by hand like the rest at the owner's asking rather than through
  // the admin screen's suggester. At the end of the list, so a seed of only
  // these (`--only`) puts them after the coffees already on the bar.
  {
    shop_id: 89702,
    name: 'Bensa Bombe',
    origin: 'Ethiopia',
    process: 'Natural',
    roast: 'Light',
    flavours: 'Plum, red grape, sugar cane, floral',
    link: 'https://unicoffee.co.il/product/specialty-coffee-ethiopia-bensa-bombe/',
    // A plain natural, so the natural's 93–94, as the Bomba de Fruta; the
    // grind as that coffee's too.
    temps: { clarity: 94, sweetness: 93, body: 93 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9.5' },
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, so the florals lead and the plum and grape stay clean.',
      sweetness: 'Kasuya’s 4:6 with a small first pour, for the sugar-cane sweetness and the jammy finish.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a winey, jammy cup with more weight.',
    },
  },
  {
    shop_id: 89695,
    name: 'Descanso La Palma',
    origin: 'Colombia',
    process: 'Natural, aerobic fermentation',
    roast: 'Light',
    flavours: 'Red fruit, mandarin, caramel, chocolate',
    link: 'https://unicoffee.co.il/product/specialty-coffee-colombia-descanso-la-palma/',
    // A natural fermented with the air let in, which is a gentler thing than
    // the sealed, anaerobic tanks and thermal shocks the fermented coffees
    // above went through, so not `fermented`: the low end of the natural's
    // range rather than down at 90–92.
    temps: { clarity: 93, sweetness: 92, body: 92 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9.5' },
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, to keep the mandarin and red fruit bright over the caramel.',
      sweetness: 'Kasuya’s 4:6 with a small first pour, for the caramel and the panela at the finish.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a rounder cup with the chocolate deeper.',
    },
  },
  // Added 2026-12-03, the two coffees Unico listed since, by hand like the
  // rest at the owner's asking. Cuba's Turquino (out of stock) and the Jamaica
  // Blue Mountain (100 g only, roasted to order) were in the category when the
  // bar was first filled and were not put on it then, so they are not now.
  {
    shop_id: 90963,
    name: 'Santuário Sul Geisha',
    origin: 'Brazil',
    process: 'Natural, fermented',
    roast: 'Light',
    flavours: 'Floral, peach, plum, green grape, biscuit',
    link: 'https://unicoffee.co.il/product/brazil-santuario-sul-geisha-natural/',
    // A natural given a fermentation timed for the profile, not a sealed tank
    // or a thermal shock, so not `fermented`: Descanso's 93/92/92 and grind,
    // the low end of the natural's range, which also spares the florals a
    // Geisha is bought for.
    temps: { clarity: 93, sweetness: 92, body: 92 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9.5' },
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, so the Geisha’s florals lead and the peach and green grape stay clean.',
      sweetness: 'Kasuya’s 4:6 with a small first pour, for the plum and the biscuit-like sweetness under it.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a rounder, riper cup of the same stone fruit.',
    },
  },
  {
    shop_id: 90947,
    name: 'Finca Monte Azul',
    origin: 'Mexico',
    process: 'Washed',
    roast: 'Medium',
    flavours: 'Chocolate, cocoa, nuts, honey',
    link: 'https://unicoffee.co.il/product/mexico-finca-monte-azul/',
    // A washed medium roast, like Kigasali, and brewed as that one is. Unico
    // roasts it with espresso and the moka pot in mind; at the bar it is a
    // V60 like everything else.
    temps: { clarity: 90, sweetness: 89, body: 89 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9.5' },
    light: false,
    summaries: {
      clarity: 'A gentle Hoffmann V60 with plenty of water, for a lighter, cleaner cup of cocoa and nuts.',
      sweetness: 'Kasuya’s 4:6 with a small first pour, to bring the honey sweetness forward.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a chocolatey cup with a full body.',
    },
  },
  // Added 2026-12-09 for a team cupping that day, at the owner's asking. Not
  // a specialty coffee: Unico's house blend, from the blends category, put on
  // the bar because the Cupping tab sets its table from the Work lineup and
  // nothing else. The owner wanted it in Cupping only and agreed to the bar
  // too rather than wait for a column and a deploy; it can be hidden from
  // Admin → Work afterwards, which also takes it out of Cupping.
  //   Five Arabicas from Central and South America and 10% washed Indian
  // Robusta, medium roast, so brewed as Monte Azul is.
  {
    shop_id: 354,
    name: 'Toscana Gold',
    origin: 'Central and South America, India',
    process: 'Blend, with 10% washed Robusta',
    roast: 'Medium',
    flavours: 'Gentle fruit, bright acidity, velvety body',
    link: 'https://unicoffee.co.il/product/toscana-gold/',
    temps: { clarity: 90, sweetness: 89, body: 89 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9.5' },
    light: false,
    summaries: {
      clarity: 'A gentle Hoffmann V60 with plenty of water, so the blend’s fruit and fresh acidity come through.',
      sweetness: 'Kasuya’s 4:6 with a small first pour, for a rounder, sweeter cup of the house blend.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for the full, velvety body the Robusta gives it.',
    },
  },
  // Added 2026-12-18, the one coffee Unico listed since, by hand like the
  // rest at the owner's asking. Unico calls the process Winey and, after
  // Sucafina, a natural with anaerobic fermentation; its notes are Sucafina's
  // as Unico quotes them. Fermented like Guji Shakiso, so brewed as that one
  // is: 92/91/90 and its grind.
  {
    shop_id: 93115,
    name: 'Sumatra Sesongot',
    origin: 'Indonesia',
    process: 'Winey natural, anaerobic',
    roast: 'Light',
    flavours: 'Fruity, winey, grapefruit, dark chocolate',
    link: 'https://unicoffee.co.il/product/indonesia-sumatra-sesongot-winey/',
    temps: { clarity: 92, sweetness: 91, body: 90 },
    grinds: { clarity: '10', sweetness: '10.5', body: '9' },
    fermented: true,
    light: true,
    summaries: {
      clarity:
        'A gentle Hoffmann V60 with plenty of water, so the grapefruit stays bright and the winey fruit clean.',
      sweetness: 'Kasuya’s 4:6 with a small first pour, to round the winey edge and bring the fruit’s sweetness forward.',
      body: 'Hoffmann’s one-cup in five pours at a stronger ratio, for a heavier cup with the dark chocolate deeper.',
    },
  },
]

const GRIND_NOTE =
  'A starting point on the EK43. Finer if it drains well before the time, coarser if it runs long.'

const r = (why, basis) => ({ why, basis })
const none = { why: '', basis: 'none' }

/**
 * What temperature is doing, for this coffee and this cup. Each says only
 * what brewing.ts's temperature line supports: hot for a light roast; below
 * boiling for Kasuya's 4:6, as he brews it; cooler for a heavily fermented
 * coffee, which gives up its flavour readily; cooler again for a medium roast.
 */
function tempReason(coffee, cup) {
  if (coffee.fermented)
    return r('A fermented coffee gives up its flavour readily, so cooler water keeps it from running harsh.', 'temperature')
  if (coffee.roast === 'Medium')
    return r('A medium roast gives up its flavour more easily than a light one, so it can take cooler water.', 'temperature')
  if (coffee.light && cup === 'sweetness')
    return r('Kasuya brews his 4:6 a little below boiling, which keeps the sweet side from turning bitter.', 'temperature')
  if (coffee.light) return r('Hot water extracts more and faster, which a light roast needs to open up.', 'temperature')
  return r('Hotter water extracts more and faster; a little under boiling keeps the extraction in hand.', 'temperature')
}

/** The three cups, each a named technique scaled to the house dose. */
const SHAPES = {
  // Hoffmann's V60 at the size he wrote it for, 30 g to 500 g, which is two
  // cups: the bar's only batch bigger than one, since a V60 is never made for
  // more than two there. Its own recipe rather than the 1-cup ones doubled,
  // because a bed twice as deep drains slower: a touch coarser (brewing.ts,
  // grind) and Hoffmann's own times, done by about 3:30.
  two: (coffee) => ({
    name: '2-cup V60',
    summary:
      'Hoffmann’s V60 at its own size, 30 g to 500 g: a bloom and two pours, a stir and a swirl, for two cups.',
    dose_g: 30,
    ratio: 16.7,
    target_s: 210,
    drawdown_at_s: 105,
    pours: [
      { at_s: 0, water_g: 60, how: 'Swirl at once so all of it is wet, then rest',
        ...r('A bloom of twice the coffee lets the gas out, so the pours after it run through evenly.', 'bloom') },
      { at_s: 45, water_g: 300, how: 'A steady pour, a little agitation',
        ...r('Fewer, larger pours stir the bed less, for a lighter, cleaner cup.', 'pours') },
      { at_s: 75, water_g: 500, how: 'Slower and gentler, keep the cone topped up',
        ...r('A grind a touch coarser lets the deeper bed drain in about the same time, so it extracts no further.', 'grind') },
    ],
    drawdown_how: 'Stir once each way, then a gentle swirl',
    reasons: {
      drawdown: r('The stir frees grounds from the paper, and the swirl leaves a flat bed that drains evenly.', 'drawdown'),
      ratio: r('About 1:16.7 is a middling strength, neither thin nor heavy.', 'strength'),
      temp: tempReason(coffee, 'two'),
    },
  }),
  iced: (coffee) => ({
    name: 'Iced V60',
    summary: `Iced, Japanese style: ice in the carafe, 30% of the water, and the hot water poured straight onto it in a bloom and two pours.`,
    ratio: 16,
    iced: true,
    ice_pct: 30,
    target_s: 165,
    drawdown_at_s: 110,
    pours: [
      { at_s: 0, water_g: 30, how: 'Swirl at once so all of it is wet, then rest',
        ...r('A bloom of twice the coffee lets the gas out, so the pours after it run through evenly.', 'bloom') },
      { at_s: 45, water_g: 100, how: 'A steady pour, a little agitation',
        ...r('A grind a little finer than usual extracts more, which the smaller amount of hot water needs.', 'grind') },
      { at_s: 75, water_g: 168, how: 'Gently, to the top', ...none },
    ],
    drawdown_how: 'A gentle swirl, then swirl the carafe to melt the last ice',
    reasons: {
      drawdown: r('A swirl levels the bed, so it drains evenly to the end.', 'drawdown'),
      ratio: r('Counting the ice, 1:16 is a middling strength; the hot part alone is strong, and the ice brings it down as it melts.', 'strength'),
      temp: tempReason(coffee, 'iced'),
    },
  }),
  double: (coffee) => ({
    name: 'Double bloom',
    summary:
      'Standout Coffee’s double bloom: two short blooms, then the rest in one steady pour. Most worth it when the bag is only days off roast.',
    ratio: 16.7,
    target_s: 180,
    drawdown_at_s: 100,
    pours: [
      { at_s: 0, water_g: 50, how: 'Swirl so all of it is wet, then rest',
        ...r('The bloom wets every grain and lets the gas out, so the water after it runs through evenly.', 'bloom') },
      { at_s: 30, water_g: 100, how: 'A second bloom: pour, then rest',
        ...r('A second small pour before the main one lets more gas out first, which is the case for it with very fresh coffee.', 'bloom') },
      { at_s: 60, water_g: 250, how: 'One steady pour to the top',
        ...r('One long pour stirs the bed less than several, for a lighter, cleaner cup.', 'pours') },
    ],
    drawdown_how: 'A gentle swirl, then let it drain',
    reasons: {
      drawdown: r('A swirl levels the bed, so it drains evenly to the end.', 'drawdown'),
      ratio: r('About 1:16.7 is a middling strength, neither thin nor heavy.', 'strength'),
      temp: tempReason(coffee, 'double'),
    },
  }),
  clarity: (coffee) => ({
    name: 'Clean V60',
    ratio: 16.5,
    target_s: 195,
    drawdown_at_s: 105,
    pours: [
      { at_s: 0, water_g: 30, how: 'Swirl at once so all of it is wet, then rest',
        ...r('A bloom of twice the coffee lets the gas out, so the pours after it run through evenly.', 'bloom') },
      { at_s: 45, water_g: 149, how: 'A steady pour, a little agitation',
        ...r('Fewer, larger pours stir the bed less, for a lighter, cleaner cup.', 'pours') },
      { at_s: 75, water_g: 248, how: 'Slower and gentler, keep the cone topped up', ...none },
    ],
    drawdown_how: 'Stir once each way, then a gentle swirl',
    reasons: {
      drawdown: r('The stir frees grounds from the paper, and the swirl leaves a flat bed that drains evenly.', 'drawdown'),
      ratio: r('More water to each gram makes a lighter brew, which tastes cleaner and more tea-like.', 'strength'),
      temp: tempReason(coffee, 'clarity'),
    },
  }),
  sweetness: (coffee) => ({
    name: '4:6, sweet side',
    ratio: 16,
    target_s: 225,
    drawdown_at_s: 205,
    pours: [
      { at_s: 0, water_g: 40, how: 'Wet all of it, a gentle swirl',
        ...r('A smaller first pour of the opening two leans the cup toward sweetness.', 'split') },
      { at_s: 45, water_g: 96, how: '', ...none },
      { at_s: 90, water_g: 144, how: '',
        ...r('Three separate pours after the first two build the strength back up.', 'pours') },
      { at_s: 135, water_g: 192, how: '', ...none },
      { at_s: 180, water_g: 240, how: '', ...none },
    ],
    drawdown_how: '',
    reasons: {
      drawdown: none,
      ratio: r('A slightly weaker brew tastes sweeter and rounder, which is what this cup is after.', 'strength'),
      temp: tempReason(coffee, 'sweetness'),
    },
  }),
  body: (coffee) => ({
    name: 'Five-pour one-cup',
    ratio: 15,
    target_s: 180,
    drawdown_at_s: 125,
    pours: [
      { at_s: 0, water_g: 45, how: 'Swirl so all of it is wet, then rest',
        ...r('The bloom lets the gas out first, so the four pours after it extract evenly.', 'bloom') },
      { at_s: 45, water_g: 90, how: '',
        ...r('More, smaller pours stir the bed each time, for a stronger, heavier cup.', 'pours') },
      { at_s: 70, water_g: 135, how: '', ...none },
      { at_s: 90, water_g: 180, how: '', ...none },
      { at_s: 110, water_g: 225, how: '', ...none },
    ],
    drawdown_how: 'A gentle swirl, then let it drain',
    reasons: {
      drawdown: r('A swirl levels the bed, so it drains evenly to the end.', 'drawdown'),
      ratio: r('Less water to each gram makes a stronger brew, heavier in the mouth.', 'strength'),
      temp: tempReason(coffee, 'body'),
    },
  }),
}

export const CUPS = ['clarity', 'sweetness', 'body', 'double', 'iced', 'two']

/** One recipe, in the function's answer shape. */
export function suggestionFor(coffee, cup) {
  const shape = SHAPES[cup](coffee)
  return {
    verdict: 'ok',
    name: shape.name,
    summary: coffee.summaries[cup] ?? shape.summary,
    dose_g: shape.dose_g ?? DOSE_G,
    ratio: shape.ratio,
    target_s: shape.target_s,
    temp_c: coffee.temps[cup] ?? coffee.temps.clarity,
    grind:
      coffee.grinds[cup] ??
      (cup === 'iced'
        ? String(Number(coffee.grinds.clarity) - 0.5)
        : cup === 'two'
          ? String(Number(coffee.grinds.clarity) + 0.5)
          : coffee.grinds.clarity),
    grind_note: GRIND_NOTE,
    iced: shape.iced ?? false,
    ice_pct: shape.ice_pct ?? null,
    pours: shape.pours,
    drawdown_at_s: shape.drawdown_at_s,
    drawdown_how: shape.drawdown_how,
    reasons: shape.reasons,
    cup,
    written_by: 'hand',
  }
}
