/**
 * The recipe library's contents, written by scripts/library-seed.mjs.
 *
 * Drafted by Claude for the owner to check and correct; the owner's word is
 * what puts them in the app. Where a recipe is somebody's, its summary says
 * whose and the shape is theirs, from the same reading as suggest-brew's
 * techniques.ts. The rest are plain recipes built on the reference in
 * brewing.ts. Pour-over temperatures follow the reference (washed
 * light 92 to 94, natural 90 to 92, fermented 87 to 90, medium 86 to 89).
 *
 * Grind is in words, since everyone's grinder is different. Water is in
 * grams as the scale reads it at the end of each pour; `setupOf` turns that
 * into the shares the app keeps. `id` is fixed so that a second run updates
 * a recipe rather than adding it again, and so that brews keep pointing at
 * it: never change one, and never reuse a removed one's.
 */

/** Same labels and ids as `pourPlan` in src/lib/methods.ts gives. */
const POURS = ['First pour', 'Second pour', 'Third pour', 'Fourth pour']

const pourOver = (pours, drawdownAtS, drawdownHow) => ({ pours, drawdownAtS, drawdownHow })

export const RECIPES = [
  {
    id: '474fef74-348f-4b1c-bb03-7b0badcd13ed',
    name: 'Floral Ethiopian', method: 'pourover', flavours: ['Floral', 'Bright'], suits: 'Washed Ethiopian, light roast',
    summary: 'Two gentle pours after the bloom, to keep the jasmine and citrus clear. Light and tea-like.',
    doseG: 15, ratio: 16, tempC: 93, targetS: 170, grind: 'Medium-fine',
    plan: pourOver([[0, 45, 'Swirl until all the coffee is wet'], [45, 145], [80, 240, 'Swirl gently to level the bed']], 110),
  },
  {
    id: '8f0a812d-0831-4754-b00b-a61b87afb003',
    name: 'Fruity natural', method: 'pourover', flavours: ['Fruity', 'Sweet'], suits: 'Natural Ethiopian or Costa Rican, light roast',
    summary: 'A slightly cooler kettle and smaller pours, for a round cup that is all berries.',
    doseG: 15, ratio: 16, tempC: 91, targetS: 180, grind: 'Medium-fine',
    plan: pourOver([[0, 45, 'Swirl until all the coffee is wet'], [45, 110], [75, 175], [105, 240, 'Swirl gently to level the bed']], 135),
  },
  {
    id: '234f5800-579c-492b-bf1a-382ea1215234',
    name: 'Sweet 4:6', method: 'pourover', flavours: ['Sweet', 'Fruity'], suits: 'Light roasts you want sweeter',
    summary: 'Tetsu Kasuya’s 4:6 method, with the smaller first pour that leans it towards sweetness. Coarse grind, five pours.',
    doseG: 20, ratio: 15, tempC: 93, targetS: 210, grind: 'Coarse',
    plan: pourOver([[0, 50], [45, 120], [90, 180], [135, 240], [180, 300]], 195),
  },
  {
    id: '24325f04-f082-4e1a-80bb-cef46420399a',
    name: 'Double bloom', method: 'pourover', flavours: ['Floral', 'Fruity'], suits: 'Very fresh light roasts',
    summary: 'Two short blooms, then the rest in one go. Standout Coffee’s recipe, for a bag that is only days off roast.',
    doseG: 15, ratio: 16.67, tempC: 93, targetS: 180, grind: 'Medium-fine',
    plan: pourOver([[0, 50], [30, 100, 'This is the second bloom, let it rest'], [60, 250]], 110),
  },
  {
    id: 'f090b378-49a2-4a85-833e-939f05cc8966',
    name: 'Funky and gentle', method: 'pourover', flavours: ['Funky', 'Fruity'], suits: 'Anaerobic and other fermented coffees',
    summary: 'Fermented coffees give up their flavour quickly, so this one stays cool to keep the wild side tidy.',
    doseG: 15, ratio: 16, tempC: 88, targetS: 165, grind: 'Medium-fine, a touch finer than usual',
    plan: pourOver([[0, 45, 'Swirl until all the coffee is wet'], [40, 150], [75, 240]], 105),
  },
  {
    id: '9ae2b750-8f71-4c1b-8e39-25a97687b1a2',
    name: 'Chocolate and nuts', method: 'pourover', flavours: ['Chocolatey', 'Nutty'], suits: 'Medium roast from Brazil or Colombia',
    summary: 'A little stronger and a good deal cooler. A comfortable cup that takes milk well.',
    doseG: 15, ratio: 15, tempC: 87, targetS: 170, grind: 'Medium',
    plan: pourOver([[0, 45, 'Swirl until all the coffee is wet'], [40, 135], [80, 225]], 110),
  },
  {
    id: '995eadae-e12f-4622-b1ac-02e9959bb746',
    name: 'Bright iced V60', method: 'pourover', flavours: ['Bright', 'Fruity'], suits: 'Washed Kenyan or Ethiopian, light roast',
    summary: 'Brewed hot straight onto ice, so it is cold in minutes and still smells of something.',
    doseG: 20, ratio: 15, tempC: 93, targetS: 150, grind: 'Medium-fine, a touch finer than usual', icePct: 40,
    plan: pourOver([[0, 50, 'Swirl until all the coffee is wet'], [45, 120], [75, 180]], 105, 'Swirl the carafe to melt the ice'),
  },
  {
    id: 'd9e3ee74-8524-4006-901e-b56933faefd0',
    name: 'Everyday AeroPress', method: 'aeropress', flavours: ['Sweet', 'Fruity'], suits: 'Any light or medium roast',
    summary: 'Pour, wait, press. Hard to get wrong and easy to repeat.',
    doseG: 15, ratio: 14, tempC: 90, targetS: 140, grind: 'Medium-fine',
    steps: { steep: 15, press: 105 },
  },
  {
    id: '8b7972a1-05ed-4f74-8baa-97f954b3ae07',
    name: 'Short and chocolatey', method: 'aeropress', flavours: ['Chocolatey', 'Nutty'], suits: 'Medium and dark roasts',
    summary: 'A small, strong cup. Drink it as it is, or top it up with hot water or milk.',
    doseG: 18, ratio: 8, tempC: 84, targetS: 105, grind: 'Medium-fine',
    steps: { steep: 15, press: 75 },
  },
  {
    id: '58758427-1c6c-40d3-a269-29f1e15aad87',
    name: 'Slow French press', method: 'frenchpress', flavours: ['Chocolatey', 'Sweet'], suits: 'Medium roasts, or a light one you want fuller',
    summary: 'James Hoffmann’s patient way: skim it, then leave it alone until the grounds settle. Much less silt in the cup.',
    doseG: 30, ratio: 16.67, tempC: 94, targetS: 540, grind: 'Medium',
    steps: { steep: 30, crust: 240 },
    how: { crust: 'Stir, skim the foam, then let it settle' },
  },
  {
    id: 'fcad8725-1ef8-4f52-88c7-d3222defc070',
    name: 'Classic espresso', method: 'espresso', flavours: ['Chocolatey', 'Nutty'], suits: 'Medium and dark roasts',
    summary: 'One part coffee to two parts in the cup. The place to start with a new bag.',
    doseG: 18, ratio: 2, tempC: 92, targetS: 28, grind: 'Fine',
  },
  {
    id: 'b71626bc-4a9f-4142-ba2d-0316a8f07826',
    name: 'Light roast, longer', method: 'espresso', flavours: ['Floral', 'Fruity', 'Bright'], suits: 'Light roasts that taste sour at 1:2',
    summary: 'A longer shot gives a light roast room to turn sweet. Thinner, and much clearer.',
    doseG: 18, ratio: 2.5, tempC: 94, targetS: 30, grind: 'Fine',
  },
  // -------------------------------------------------------------------------
  // The champions: the recipe each won a world title with, as published on the
  // page in `source`, all read on 2026-12-22. Dose, water, temperatures and
  // times are theirs and are not moved to the temperature rule above; that is
  // the point of them. What is ours is the grind in words (their micron or
  // click figure is in the comment) and where the tab's shape made us choose:
  //
  // - One temperature to a recipe, so where the champion used two the tab has
  //   the main one and the step says when to change kettles.
  // - The water added after an AeroPress is pressed is not part of the ratio;
  //   the step says how much and how hot.
  //
  // Left out: World Barista Champions, because no winner's espresso was found
  // published with its time and temperature; and anyone whose figures only
  // turned up in reposts. Kasuya's 4:6 (2016) is above, at the owner's 93 °C.
  // -------------------------------------------------------------------------
  {
    // About 700 microns. Checked against Pourist and Coffee Notes.
    id: '55259fc1-2aef-445d-8288-bf9152323a23',
    name: 'Nas Jaafar', method: 'pourover', flavours: ['Floral', 'Fruity', 'Funky'], suits: 'Anaerobic natural Gesha from Panama',
    award: 'World Brewers Cup 2026', source: 'https://note.com/brewers/n/nc0e25f1ae82c?hl=en',
    summary: 'Half the water runs straight through, half steeps with the valve shut. Needs a dripper with a valve, like the Hario Switch.',
    doseG: 15, ratio: 200 / 15, tempC: 92, targetS: 130, grind: 'Medium-coarse',
    plan: pourOver([[0, 100, 'Valve open. Pour slowly in circles'], [60, 200, 'Shut the valve first, then pour']], 120, 'Open the valve'),
  },
  {
    // The page gives the finish as 1:45; Honest Coffee Guide says 2:15.
    id: '1ec527f0-b495-4653-904b-e8467137c21b',
    name: 'George Peng', method: 'pourover', flavours: ['Floral', 'Fruity', 'Sweet'], suits: 'Natural Gesha from Panama',
    award: 'World Brewers Cup 2025', source: 'https://www.slowpoursupply.co/blogs/journal/2025-world-brewers-cup-champion-george-pengs-solo-dripper-recipe',
    summary: 'Starts hot for the aromatics and ends at 80 °C to keep bitterness out. Have a second kettle ready, or cold water to cool the first.',
    doseG: 15, ratio: 14, tempC: 96, targetS: 105, grind: 'Medium-fine',
    plan: pourOver([[0, 30, 'Three gentle circles'], [30, 120, 'Pour it in about 10 seconds'], [70, 210, 'Use 80 °C water, and pour very gently']], 85),
  },
  {
    // 630 microns. OREA's own guide; Wildkaffee's page has the same figures.
    id: '1d4063f7-758d-41a9-b554-aea740e17428',
    name: 'Martin Wölfl', method: 'pourover', flavours: ['Floral', 'Fruity', 'Funky'], suits: 'Gesha from Panama, fermented with yeast',
    award: 'World Brewers Cup 2024', source: 'https://www.orea.uk/guides-v4',
    summary: 'Three small pours, then a big one, all through a Melodrip so the bed stays still. No Melodrip? Pour low and soft.',
    doseG: 17, ratio: 270 / 17, tempC: 93, targetS: 165, grind: 'Medium-coarse',
    plan: pourOver([[0, 60], [30, 120], [80, 170], [120, 270]], 145),
  },
  {
    // About 840 microns, from The Roasters Pack, which gives the same recipe.
    id: '3e15bf63-6e96-42b6-8bce-cfbceb8ae8af',
    name: 'Carlos Medina', method: 'pourover', flavours: ['Fruity', 'Floral', 'Sweet'], suits: 'Natural Sidra from Colombia',
    award: 'World Brewers Cup 2023', source: 'https://www.slowpoursupply.co/pages/recipe-recap-carlos-medina-s-representing-chile-world-brewers-cup-champion-recipe',
    summary: 'Fifty grams, every thirty seconds, five times. The easiest champion’s recipe to follow, and to repeat.',
    doseG: 15.5, ratio: 250 / 15.5, tempC: 91, targetS: 160, grind: 'Medium-coarse',
    plan: pourOver([[0, 50], [30, 100], [60, 150], [90, 200], [120, 250, 'Stir the cup before you drink']], 135),
  },
  {
    // 75% at 1000 microns and 25% at 800. From the farm that grew the coffee.
    id: '48634581-d2ba-48fe-b531-ad38e77cdd7e',
    name: 'Shih Yuan Hsu', method: 'pourover', flavours: ['Floral', 'Fruity', 'Funky'], suits: 'Carbonic maceration Gesha from Colombia',
    award: 'World Brewers Cup 2022', source: 'https://mikava.coffee/pages/mikava-recipes',
    summary: 'The bloom is only 70 °C and everything after it 95, to hold on to the most delicate aromas. Two kettles make it easier.',
    doseG: 14, ratio: 200 / 14, tempC: 95, targetS: 150, grind: 'Coarse',
    plan: pourOver([[0, 50, 'Use 70 °C water for this one, in circles'], [30, 100, '95 °C from here, in circles'], [60, 150, 'Straight into the centre'], [90, 200, 'Straight into the centre']], 105),
  },
  {
    // Winton pours when the bed runs dry and not by the clock, so no times.
    id: 'c2315683-b41f-4b15-95ff-c4ad0280d7be',
    name: 'Matt Winton', method: 'pourover', flavours: ['Bright', 'Sweet'], suits: null,
    award: 'World Brewers Cup 2021', source: 'https://honestcoffeeguide.com/brew-recipes/matt-winton-v60-five-pour/',
    summary: 'Five equal pours, each one as the last runs dry. No stirring: pouring from a little higher does the work.',
    doseG: 20, ratio: 15, tempC: 93, targetS: 210, grind: 'Coarse', timed: false,
    plan: pourOver([[0, 60], [0, 120, 'Use 88 °C water from here, from higher up'], [0, 180, 'Once the bed runs dry'], [0, 240, 'Once the bed runs dry'], [0, 300, 'Once the bed runs dry']], 0),
  },
  {
    // About 780 microns, ground twice. One other page splits the last pour in two.
    id: '64299e42-fda6-48a4-830a-92da49c7970a',
    name: 'Du Jianing', method: 'pourover', flavours: ['Floral', 'Fruity'], suits: 'Gesha from Ninety Plus',
    award: 'World Brewers Cup 2019', source: 'https://theroasterspack.com/blogs/news/origami-dripper-our-extensive-guide-with-recipes',
    summary: 'Three pours and done in under two minutes. The speed of each pour is the trick, so keep an eye on the scale.',
    doseG: 16, ratio: 15, tempC: 94, targetS: 105, grind: 'Medium',
    plan: pourOver([[0, 60, 'Pour it in 10 seconds'], [18, 140, 'Slower: take 20 seconds'], [56, 240, 'Take 15 to 20 seconds']], 76),
  },
  {
    // Sifted to about 400 microns.
    id: '06927993-d329-41ba-ba0d-ede6b3892c61',
    name: 'Chad Wang', method: 'pourover', flavours: ['Bright', 'Sweet'], suits: null,
    award: 'World Brewers Cup 2017', source: 'https://www.baristamagazine.com/world-brewers-2017-recipe/',
    summary: 'One small bloom, then everything straight down the middle. The bed ends up hollow like a bowl, and that is meant to happen.',
    doseG: 15, ratio: 250 / 15, tempC: 93, targetS: 130, grind: 'Fine',
    plan: pourOver([[0, 30, 'Pour in a spiral'], [30, 250, 'Only in the centre, over 40 to 45 seconds']], 75),
  },
  {
    // 35 clicks on a Comandante C40.
    id: '1b3eddf7-22e1-4d4e-a2a8-91a195522f8d',
    name: 'Derlin Roa', method: 'aeropress', flavours: ['Floral', 'Bright'], suits: 'Washed Gesha from Mexico',
    award: 'World AeroPress Championship 2026', source: 'https://worldaeropresschampionship.com/pages/recipes',
    summary: 'A short, strong brew, opened up with 60 g of cooler water at the end. Uses the flow control cap, so nothing drips early.',
    doseG: 19, ratio: 120 / 19, tempC: 90, targetS: 115, grind: 'Medium-coarse',
    stages: [
      { id: 'pour', label: 'Pour', short: 'P', atS: 0, grams: 60, how: 'Upright. Over 15 seconds, from the centre out' },
      { id: 'pour2', label: 'Second pour', short: '2', atS: 30, grams: 120, how: 'The same way again' },
      { id: 'swirl', label: 'Swirl', short: 'S', atS: 90, how: 'Swirl it gently' },
      { id: 'press', label: 'Press', short: 'Pr', atS: 105, how: 'Press for 10 seconds, then add 60 g of 70 °C water' },
    ],
  },
  {
    // 31 clicks on a Comandante X25 with Tigershark burrs, sifted at 200 microns.
    id: 'b226a640-b25b-4205-857f-f728918bdec0',
    name: 'Némo Pop', method: 'aeropress', flavours: ['Fruity', 'Sweet'], suits: 'Washed Sidra from Ecuador',
    award: 'World AeroPress Championship 2025', source: 'https://worldaeropresschampionship.com/pages/1st-nemo-pop-australia-2025',
    summary: 'Ready in just over a minute. Start with 70 g of water at 50 °C already in the server, and press the coffee onto it.',
    doseG: 18, ratio: 100 / 18, tempC: 84, targetS: 70, grind: 'Medium-coarse',
    stages: [
      { id: 'pour', label: 'Pour', short: 'P', atS: 0, grams: 100, how: 'Upright. Wet all the coffee' },
      { id: 'stir', label: 'Stir', short: 'S', atS: 25, how: 'Stir back and forth, then side to side' },
      { id: 'press', label: 'Press', short: 'Pr', atS: 50, how: 'Press gently for 20 seconds, onto the 70 g' },
    ],
  },
  {
    // 58 red clicks on a Comandante C40, 870 microns.
    id: '4a7652db-eb38-461a-80af-1af251f5105b',
    name: 'George Stanica', method: 'aeropress', flavours: ['Floral', 'Fruity'], suits: 'Washed Guji from Ethiopia',
    award: 'World AeroPress Championship 2024', source: 'https://worldaeropresschampionship.com/pages/1st-george-stanica-romania-2024',
    summary: 'Brewed inverted and very strong, then topped up: warm water to about 130 g in the cup, and 20 to 30 g at room temperature after that.',
    doseG: 18, ratio: 100 / 18, tempC: 96, targetS: 130, grind: 'Medium-coarse',
    stages: [
      { id: 'pour', label: 'Bloom', short: 'B', atS: 0, grams: 50, countdown: true, how: 'Inverted. Pour gently and let it sit' },
      { id: 'pour2', label: 'Second pour', short: '2', atS: 35, grams: 100, how: 'Then stir lightly for 10 seconds' },
      { id: 'cap', label: 'Cap', short: 'C', atS: 80, how: 'Cap it and ease the air out' },
      { id: 'press', label: 'Press', short: 'Pr', atS: 95, how: 'Swirl, flip it onto the server, press for 35 seconds' },
    ],
  },
]

const share = (grams, water) => Math.round((grams / water) * 10000) / 10000

/** The stages of the two methods that steep, as src/lib/methods.ts has them. */
const STEEPED = {
  aeropress: [
    { id: 'pour', label: 'Pour', short: 'P', waterPct: 1, hint: 'All water, then stir once' },
    { id: 'steep', label: 'Steep', short: 'S', waterPct: null, countdown: true, hint: 'Cap and wait' },
    { id: 'press', label: 'Press', short: 'Pr', waterPct: null, hint: 'Press slowly, about 30s' },
  ],
  frenchpress: [
    { id: 'pour', label: 'Pour', short: 'P', waterPct: 1, hint: 'All water, stir to wet the grounds' },
    { id: 'steep', label: 'Steep', short: 'S', waterPct: null, countdown: true, hint: 'Lid on, plunger up' },
    { id: 'crust', label: 'Break crust', short: 'C', waterPct: null, hint: 'Stir, skim the foam' },
  ],
}

function stagesOf(recipe) {
  if (recipe.plan) {
    const water = Math.round(recipe.doseG * recipe.ratio)
    const poured = water - Math.round((water * (recipe.icePct ?? 0)) / 100)
    const { pours, drawdownAtS, drawdownHow } = recipe.plan
    // Poured by eye and not the clock: every stage is a weight with no time.
    const at = (s) => (recipe.timed === false ? null : s)
    const stages = pours.map(([atS, grams, how], i) => ({
      ...(i === 0
        ? { id: 'bloom', label: 'Bloom', short: 'B', countdown: true }
        : { id: `pour${i}`, label: POURS[i - 1], short: String(i) }),
      atS: at(atS),
      waterPct: i === pours.length - 1 ? 1 : share(grams, poured),
      ...(how ? { how } : {}),
    }))
    // The last weight is always all of the water, so a figure that says
    // otherwise is a slip in the list above, and it would brew the wrong cup.
    if (pours.at(-1)[1] !== poured) {
      throw new Error(`${recipe.name}: the pours end at ${pours.at(-1)[1]} g and the recipe pours ${poured} g.`)
    }
    stages.push({
      id: 'drawdown', label: 'Drawdown', short: 'D', atS: at(drawdownAtS), waterPct: null,
      ...(drawdownHow ? { how: drawdownHow } : {}),
    })
    return stages
  }
  // Written out in full, for an AeroPress brew that is not pour, steep, press.
  if (recipe.stages) {
    const water = Math.round(recipe.doseG * recipe.ratio)
    return recipe.stages.map(({ grams, ...stage }) => ({
      ...stage,
      waterPct: grams === undefined ? null : grams === water ? 1 : share(grams, water),
    }))
  }
  if (recipe.steps) {
    return STEEPED[recipe.method].map((stage) => ({
      ...stage,
      atS: recipe.steps[stage.id] ?? 0,
      ...(recipe.how?.[stage.id] ? { how: recipe.how[stage.id] } : {}),
    }))
  }
  return []
}

/** The row's `setup`: the fields src/lib/recipes.ts keeps for a saved recipe. */
export function setupOf(recipe) {
  const stages = stagesOf(recipe)
  return {
    doseG: recipe.doseG,
    // To a hundredth, which is as fine as the tab's own field goes.
    ratio: Math.round(recipe.ratio * 100) / 100,
    targetS: recipe.targetS,
    useTarget: true,
    tempC: recipe.tempC,
    grind: recipe.grind,
    useStages: stages.length > 0,
    timedStages: recipe.timed !== false,
    linkPours: false,
    iced: Boolean(recipe.icePct),
    ...(recipe.icePct ? { icePct: recipe.icePct } : {}),
    stages,
  }
}

/** The recipes as rows of `library_recipes`, in the order of the list. */
export function libraryRows() {
  return RECIPES.map((recipe, position) => ({
    id: recipe.id,
    name: recipe.name,
    method: recipe.method,
    setup: setupOf(recipe),
    summary: recipe.summary,
    suits: recipe.suits,
    flavours: recipe.flavours,
    award: recipe.award ?? null,
    source: recipe.source ?? null,
    position,
  }))
}
