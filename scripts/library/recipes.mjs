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
    const stages = pours.map(([atS, grams, how], i) => ({
      ...(i === 0
        ? { id: 'bloom', label: 'Bloom', short: 'B', countdown: true }
        : { id: `pour${i}`, label: POURS[i - 1], short: String(i) }),
      atS,
      waterPct: i === pours.length - 1 ? 1 : share(grams, poured),
      ...(how ? { how } : {}),
    }))
    // The last weight is always all of the water, so a figure that says
    // otherwise is a slip in the list above, and it would brew the wrong cup.
    if (pours.at(-1)[1] !== poured) {
      throw new Error(`${recipe.name}: the pours end at ${pours.at(-1)[1]} g and the recipe pours ${poured} g.`)
    }
    stages.push({
      id: 'drawdown', label: 'Drawdown', short: 'D', atS: drawdownAtS, waterPct: null,
      ...(drawdownHow ? { how: drawdownHow } : {}),
    })
    return stages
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
    ratio: recipe.ratio,
    targetS: recipe.targetS,
    useTarget: true,
    tempC: recipe.tempC,
    grind: recipe.grind,
    useStages: stages.length > 0,
    timedStages: true,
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
    position,
  }))
}
