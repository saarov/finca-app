/**
 * What each coffee on the bar is, in English and Hebrew, for the "About this
 * coffee" part of the Work card. Keyed by Unico's product id, like the
 * lineup, and written into `work_coffees.about_en` / `about_he` by
 * scripts/work-about.mjs.
 *
 * Written by hand on 2026-11-19 from two kinds of source, and kept to what
 * they support:
 *
 * - Unico's own product page (read through the shop's WooCommerce Store API),
 *   for the lot: altitude, process, score, roast and tasting notes. Where
 *   Unico says a detail is unverified (the Bomba de Fruta's notes), so does
 *   this.
 * - What is published about the farm, the mill, the variety and the region:
 *   importers, roasters, Cup of Excellence, Kenyan and Honduran press. Where
 *   those disagree (who runs Chelchele's station, how many farmers deliver to
 *   Gakuyu-ini) the text says less rather than pick one.
 *
 * Two gaps are said in the text rather than filled: La Esperanza's page is no
 * longer on Unico's shop and several Colombian farms share the name, so its
 * note is about the variety and the process; and nothing beyond Unico's own
 * line could be found about Kigasali Coffee.
 *
 * ## Format
 *
 * Sections, each a title on a line of its own and then its text, separated
 * by blank lines: the same handful of titles in the same order for every
 * coffee (the place, the farm or whoever grew it, the variety, the process,
 * the cup), so someone reading a second coffee knows where to look. A title
 * is any paragraph that is one short line with no full stop (`isTitle` in
 * WorkCard.tsx); the first build to show these texts drew every paragraph
 * alike, and there a title reads as a short line on its own rather than as
 * markup, which is why there is no marker.
 */

const en = (sections) => sections.map(([title, text]) => `${title}\n\n${text}`).join('\n\n')
const he = en

export const ABOUT = {
  // Yirgacheffe Chelchel
  955: {
    en: en([
      [
        'The place',
        'Chelchele, a village in the Gedeo zone of southern Ethiopia: the area the world knows as Yirgacheffe. On the map it sits just over the line in Gedeb, but by climate and taste it is Yirgacheffe through and through. Grown at 2,000–2,300 m, high enough that the cherries ripen slowly.',
      ],
      [
        'The growers',
        'A few hundred smallholder families nearby, each with a garden plot rather than a farm, who sell their cherries to the local washing station.',
      ],
      ['The variety', 'Ethiopian landrace arabica: the wild-born family every other variety descends from.'],
      [
        'The process',
        'Washed. The fruit is pulped off, the beans ferment in tanks for a day or two, then are washed clean and dried on raised beds. It is the process that lets the place speak, which is why Grade 1 washed Yirgacheffe is the classic jasmine-and-citrus cup.',
      ],
      ['In the cup', 'Jasmine, lemon, peach, bergamot and tea. Clean, floral and bright. Light roast, 87.25 points.'],
    ]),
    he: he([
      [
        'המקום',
        'צ׳לצ׳לה, כפר באזור גדאו שבדרום אתיופיה: האזור שהעולם מכיר בשם ירגצ׳פה. על המפה הוא ממש מעבר לקו, במחוז גדב, אבל באקלים ובטעם הוא ירגצ׳פה לכל דבר. גדל בגובה 2,000–2,300 מטר, גבוה מספיק כדי שהדובדבנים יבשילו לאט.',
      ],
      [
        'המגדלים',
        'כמה מאות משפחות של חקלאים קטנים מהסביבה, לכל אחת חלקה ליד הבית ולא חווה, שמוכרות את הדובדבנים לתחנת העיבוד המקומית.',
      ],
      ['הזן', 'ערביקה אתיופית מקומית (Landrace): המשפחה הפראית שממנה התפתחו כל שאר הזנים.'],
      [
        'העיבוד',
        'שטוף. מסירים את הפרי, הפולים תוססים במכלים יום או יומיים, ואז נשטפים ומתייבשים על מיטות מוגבהות. זה העיבוד שנותן למקום לדבר, ולכן ירגצ׳פה שטוף בדרגה 1 הוא כוס היסמין וההדרים הקלאסית.',
      ],
      ['בכוס', 'יסמין, לימון, אפרסק, ברגמוט ותה. נקי, פרחוני ובהיר. קלייה בהירה, 87.25 נקודות.'],
    ]),
  },

  // Thirikwa Gakuyu-ini PB
  75295: {
    en: en([
      [
        'The place',
        'Kirinyaga county, on the southern slopes of Mount Kenya: one of the country’s most prized coffee areas.',
      ],
      [
        'The cooperative',
        'Gakuyu-ini is the only wet mill of the Thirikwa Farmers’ Cooperative Society, opened in 1997 at 1,572 m. Well over a thousand smallholders bring their cherries to it in the peak season. In May 2026 Thirikwa reported the highest average payout to its farmers of any society in Kirinyaga.',
      ],
      [
        'The variety',
        'Kenya’s own: SL28 and SL34, selected in the 1930s at Scott Laboratories for flavour, and Ruiru 11 and Batian, bred later to stand up to disease. PB is peaberry: a cherry that grew one round bean instead of two flat ones, a few percent of any harvest, sorted out on its own.',
      ],
      [
        'The process',
        'Washed the Kenyan way: pulped, fermented overnight, washed and graded, then dried on raised tables for 8 to 14 days. The mill recirculates water from the Kiri river, and the pulp goes back to the farmers as fertiliser.',
      ],
      ['In the cup', 'Red fruit and biscuit, with bright, juicy acidity. Light roast, 87.5 points.'],
    ]),
    he: he([
      ['המקום', 'מחוז קיריניאגה, על המדרונות הדרומיים של הר קניה: מאזורי הקפה המוערכים ביותר במדינה.'],
      [
        'הקואופרטיב',
        'גאקויו־אִינִי היא תחנת העיבוד היחידה של קואופרטיב החקלאים Thirikwa. היא נפתחה ב־1997 בגובה 1,572 מטר, ובשיא העונה מביאים אליה את הדובדבנים הרבה יותר מאלף חקלאים קטנים. במאי 2026 דיווח Thirikwa על התשלום הממוצע הגבוה ביותר לחקלאים מכל הקואופרטיבים בקיריניאגה.',
      ],
      [
        'הזן',
        'הזנים של קניה: SL28 ו־SL34, שנבחרו בשנות ה־30 במעבדות Scott בזכות הטעם, ו־Ruiru 11 ו־Batian, שפותחו מאוחר יותר כדי לעמוד במחלות. PB זה פִּיבֶּרִי: דובדבן שגדל בו פול אחד עגול במקום שניים שטוחים, כמה אחוזים מכל יבול, שממוינים בנפרד.',
      ],
      [
        'העיבוד',
        'שטוף בשיטה הקנייתית: מסירים את הפרי, תסיסה של לילה, שטיפה ומיון, ואז ייבוש על שולחנות מוגבהים 8 עד 14 ימים. התחנה ממחזרת מים מנהר קירי, והציפה חוזרת לחקלאים כדשן.',
      ],
      ['בכוס', 'פירות אדומים וביסקוויט, עם חומציות בהירה ועסיסית. קלייה בהירה, 87.5 נקודות.'],
    ]),
  },

  // Las Flores Caturra Chiroso
  87474: {
    en: en([
      ['The place', 'San Isidro, Acevedo, in the south of Huila, Colombia. Grown at 1,750 m.'],
      [
        'The farm',
        'Finca Las Flores: 25 hectares, 20 of them coffee. It started on workhorse varieties like Castillo and Catimor and has moved, step by step, into rare varieties and experimental processing. This lot is Jhoan Vergara’s, who has been chasing quality since he was a teenager.',
      ],
      [
        'The variety',
        'Caturra Chiroso, first noticed in Urrao, Antioquia. It made its name in 2014, when Chiroso lots took the top places at Colombia’s Cup of Excellence, first included. The name says Caturra, but genetic work since points to a close relative of the Ethiopian landraces, which fits how floral it is.',
      ],
      [
        'The process',
        'A natural, fermented twice: 36 hours in bags, then 36 more in a culture made from an earlier batch and fed with panela for a month. One thermal shock in 60 °C water, then about eight days in dehumidifiers.',
      ],
      ['In the cup', 'Mandarin, yellow fruit and rose tea, floral and sweet. Light roast, from Unico’s Blue Barrel series.'],
    ]),
    he: he([
      ['המקום', 'סן איסידרו שבאסבדו, בדרום מחוז הוילה בקולומביה. גדל בגובה 1,750 מטר.'],
      [
        'החווה',
        'Finca Las Flores: 25 הקטרים, 20 מהם קפה. היא התחילה בזנים עמידים ונפוצים כמו קסטיו וקטימור, ועברה צעד אחר צעד לזנים נדירים ולעיבוד ניסיוני. הלוט הזה הוא של יוהאן ורגרה, שעוסק באיכות הקפה מאז שהיה נער.',
      ],
      [
        'הזן',
        'קטורה צ׳ירוסו, שהתגלה לראשונה באוראו שבאנטיוקיה. הוא התפרסם ב־2014, כשלוטים של צ׳ירוסו תפסו את המקומות הראשונים ב־Cup of Excellence של קולומביה, כולל המקום הראשון. השם אומר קטורה, אבל מחקר גנטי מאז מצביע על קרוב של הזנים האתיופיים המקוריים, וזה מתאים לפרחוניות שלו.',
      ],
      [
        'העיבוד',
        'נטורל עם שתי תסיסות: 36 שעות בשקיות, ועוד 36 בתרבית מאצווה קודמת שהוזנה בפאנלה במשך חודש. הלם תרמי אחד במים של 60 מעלות, ואז כשמונה ימים במסירי לחות.',
      ],
      ['בכוס', 'מנדרינה, פירות צהובים ותה ורדים, פרחוני ומתוק. קלייה בהירה, מסדרת החבית הכחולה של Unico.'],
    ]),
  },

  // La Esperanza Aji Bourbon
  80542: {
    en: en([
      [
        'The farm',
        'La Esperanza, “hope”, is one of the commonest farm names in Colombia, and Unico’s page for this lot has come down, so which La Esperanza this is is not known here.',
      ],
      [
        'The variety',
        'Ají is Spanish for chili: the cherries ripen to a chili red, and some growers say they taste faintly spicy (the coffee does not). It is sold as a Bourbon, but genetic testing found no Bourbon in it: it belongs with the Ethiopian landraces, beside Gesha, Sidra and Pink Bourbon. Grown mostly in Huila, it came to notice at the 2021 Cup of Excellence.',
      ],
      [
        'The process',
        'Honey. The skin is pulped off but some of the sticky fruit, the “honey”, is left on the bean while it dries. It sits between washed and natural: cleaner than a natural, sweeter and rounder than a washed.',
      ],
      ['In the cup', 'Guava and florals over caramel, cinnamon and maple. Light roast.'],
    ]),
    he: he([
      [
        'החווה',
        'La Esperanza, "התקווה", הוא מהשמות הנפוצים ביותר לחוות בקולומביה, והדף של הלוט הזה ירד מהאתר של Unico, אז לא ידוע כאן על איזו La Esperanza מדובר.',
      ],
      [
        'הזן',
        'אחי (Ají) זה צ׳ילי בספרדית: הדובדבנים מבשילים לאדום של צ׳ילי, ויש מגדלים שאומרים שיש בהם חריפות קלה (בקפה אין). הוא נמכר כבורבון, אבל בדיקות גנטיות לא מצאו בו בורבון: הוא שייך לזנים האתיופיים המקוריים, לצד גֵישָה, סידרה ופינק בורבון. גדל בעיקר בהוילה, ותפס תשומת לב ב־Cup of Excellence של 2021.',
      ],
      [
        'העיבוד',
        'הַאני (Honey). מסירים את הקליפה, אבל חלק מהפרי הדביק, ה"דבש", נשאר על הפול בזמן הייבוש. זה באמצע בין שטוף לנטורל: נקי יותר מנטורל, ומתוק ועגול יותר משטוף.',
      ],
      ['בכוס', 'גויאבה ופרחים מעל קרמל, קינמון ומייפל. קלייה בהירה.'],
    ]),
  },

  // El Diviso Ombligón
  85375: {
    en: en([
      ['The place', 'Bruselas, Pitalito, in Huila, Colombia.'],
      [
        'The farm',
        'Finca El Diviso. Néstor Lasso’s father founded it, the family has grown coffee there for three generations, and 16 of its 18 hectares are coffee. Néstor started professional cupping at 14, and with his brother Adrián has made El Diviso one of Colombia’s best-known farms for rare varieties and experimental processing.',
      ],
      [
        'The variety',
        'Ombligón, “big belly button”, for the mark at the end of the bean. Nobody has documented where it came from: growers believe it is an Ethiopian-type variety, and as far as anyone knows it grows only in Huila. Jack Simpson took third at the 2023 World Barista Championship with it.',
      ],
      [
        'The process',
        'Natural anaerobic with a thermal shock. Hand-picked and floated, then 36 hours of fermentation in sealed bags and about 40 more in open tanks. Then 30 minutes in 65 °C water, and about five days of drying, first under a marquesina (a covered drying house), then in dehumidifiers.',
      ],
      ['In the cup', 'Very aromatic: vanilla, marzipan, orange, cranberry and lavender. Light roast, from Unico’s Blue Barrel series.'],
    ]),
    he: he([
      ['המקום', 'ברוסלאס שבפיטליטו, במחוז הוילה בקולומביה.'],
      [
        'החווה',
        'Finca El Diviso. אביו של נסטור לאסו הקים אותה, המשפחה מגדלת בה קפה שלושה דורות, ו־16 מתוך 18 ההקטרים שלה הם קפה. נסטור התחיל ללמוד טעימת קפה מקצועית בגיל 14, ויחד עם אחיו אדריאן הפך את El Diviso לאחת החוות המוכרות בקולומביה לזנים נדירים ולעיבוד ניסיוני.',
      ],
      [
        'הזן',
        'אוֹמבּליגוֹן, "טבור גדול", על שם הסימן בקצה הפול. אף אחד לא תיעד מאיפה הוא הגיע: המגדלים מאמינים שזה זן ממשפחת הזנים האתיופיים, ועד כמה שידוע הוא גדל רק בהוילה. ג׳ק סימפסון זכה איתו במקום השלישי באליפות העולם לבריסטה ב־2023.',
      ],
      [
        'העיבוד',
        'טבעי אנאירובי עם הלם תרמי. נקטף ביד וממוין במים, ואז 36 שעות של תסיסה בשקיות אטומות ועוד כ־40 במכלים פתוחים. אחר כך 30 דקות במים של 65 מעלות, וכחמישה ימי ייבוש, קודם במבנה מקורה (מרקסינה) ואז במסירי לחות.',
      ],
      ['בכוס', 'ארומטי מאוד: וניל, מרציפן, תפוז, חמוציות ולבנדר. קלייה בהירה, מסדרת החבית הכחולה של Unico.'],
    ]),
  },

  // Guji Shakiso
  78042: {
    en: en([
      [
        'The place',
        'Shakiso, in the Guji zone of Oromia, southern Ethiopia, several hours’ drive south of Yirgacheffe. Guji was sold as part of Sidamo until 2002, when it became a zone of its own, named after the Guji Oromo people who live there. Its coffees have since become some of Ethiopia’s most sought after. Grown at 2,100–2,200 m, 2025 harvest, Grade 1.',
      ],
      [
        'The variety',
        'Heirloom: the mix of native landrace arabica on Ethiopian smallholdings, not one named variety.',
      ],
      [
        'The process',
        'Natural anaerobic. The whole cherries ferment in sealed, low-oxygen tanks, then dry with the fruit still on the bean. The fruit and the fermentation both reach the cup.',
      ],
      [
        'In the cup',
        'Blueberry, raspberry, a light red-wine character and florals. Light roast, 88 points. Unico’s tip: taste it again as it cools, and notice how the berries and the wine trade places.',
      ],
    ]),
    he: he([
      [
        'המקום',
        'שאקיסו, באזור גוג׳י שבחבל אורומיה בדרום אתיופיה, כמה שעות נסיעה דרומה מירגצ׳פה. עד 2002 גוג׳י נמכר כחלק מסידמו, ואז הפך לאזור בפני עצמו, על שם בני הגוג׳י־אורומו שחיים בו. מאז הקפה שלו הפך לאחד המבוקשים באתיופיה. גדל בגובה 2,100–2,200 מטר, יבול 2025, דרגה 1.',
      ],
      ['הזן', 'Heirloom: תערובת של זני ערביקה אתיופיים מקוריים שגדלים בחלקות הקטנות, ולא זן אחד מוגדר.'],
      [
        'העיבוד',
        'טבעי אנאירובי. הדובדבנים השלמים תוססים במכלים אטומים דלי חמצן, ואז מתייבשים כשהפרי עוד על הפול. גם הפרי וגם התסיסה מגיעים לכוס.',
      ],
      [
        'בכוס',
        'אוכמניות, פטל, אופי עדין של יין אדום ופרחוניות. קלייה בהירה, 88 נקודות. הטיפ של Unico: טעמו שוב כשהקפה מתקרר, ושימו לב איך פירות היער והיין מתחלפים.',
      ],
    ]),
  },

  // Caballero Bomba de Fruta
  81017: {
    en: en([
      [
        'The place',
        'Marcala, in La Paz, Honduras. In 2005 Marcala became the first coffee in Central America with a protected denomination of origin. Grown at about 1,600 m.',
      ],
      [
        'The family',
        'Marysabel Caballero and her husband Moisés Herrera, among the best-known names in Honduran specialty coffee. Marysabel grew up partly on her family’s farm in Marcala, and a lot from the couple’s Finca El Puente set a Central American record at the 2016 Cup of Excellence, selling at $120 a pound.',
      ],
      [
        'The coffee',
        'Bomba de Fruta, “fruit bomb”, is their series of fruit-forward naturals: a step away from the chocolate-and-nuts Honduras most people know. This lot is Catuai.',
      ],
      ['The process', 'Natural: the cherries dry whole, with the fruit around the bean.'],
      [
        'In the cup',
        'Dried fruit, apple and brown sugar. Light roast. Unico notes that these notes were published for Bomba de Fruta #1 and were not cupped separately for this lot.',
      ],
    ]),
    he: he([
      [
        'המקום',
        'מרקאלה, במחוז לה פאס בהונדורס. ב־2005 מרקאלה הייתה הקפה הראשון במרכז אמריקה שקיבל כינוי מקור מוגן. גדל בגובה של כ־1,600 מטר.',
      ],
      [
        'המשפחה',
        'מריסבל קבאיירו ובעלה מויסס הררה, מהשמות המוכרים ביותר בקפה הספיישלטי של הונדורס. מריסבל גדלה בחלק מילדותה בחווה של משפחתה במרקאלה, ולוט מהחווה של בני הזוג, El Puente, קבע שיא מרכז־אמריקאי ב־Cup of Excellence של 2016, ונמכר ב־120 דולר לפאונד.',
      ],
      [
        'הקפה',
        'Bomba de Fruta, "פצצת פירות", היא הסדרה שלהם של קפה נטורל פירותי: צעד הצידה מהונדורס של שוקולד ואגוזים שרוב האנשים מכירים. הלוט הזה מזן קטואי.',
      ],
      ['העיבוד', 'נטורל: הדובדבנים מתייבשים שלמים, עם הפרי סביב הפול.'],
      [
        'בכוס',
        'פירות מיובשים, תפוח וסוכר חום. קלייה בהירה. Unico מציינים שהתווים האלה פורסמו עבור Bomba de Fruta #1, ולא נטעמו בנפרד עבור הלוט הזה.',
      ],
    ]),
  },

  // Kigasali
  87481: {
    en: en([
      [
        'The place',
        'Rwanda: coffee grown at altitude, mostly Bourbon, on smallholdings of a few hundred trees each, the cherries carried to washing stations the day they are picked.',
      ],
      [
        'The exporter',
        'Kigasali Coffee, a Kigali company that processes and exports Rwandan green coffee; this lot is from its washed offer. Little more is published about it, so the washing station and the farms behind it are not known.',
      ],
      [
        'The process',
        'Fully washed. The skin and fruit come off, the beans ferment, the last of the fruit is washed away and they dry in their parchment.',
      ],
      [
        'In the cup',
        'Roasted nuts and cocoa, a touch of tobacco and a caramel sweetness, with a medium-plus body and low acidity. Unico roasts it medium for exactly that.',
      ],
    ]),
    he: he([
      [
        'המקום',
        'רואנדה: קפה שגדל בגובה, בעיקר בורבון, בחלקות קטנות של כמה מאות עצים כל אחת, והדובדבנים מגיעים לתחנות העיבוד באותו יום שבו נקטפו.',
      ],
      [
        'היצואן',
        'Kigasali Coffee, חברה מקיגאלי שמעבדת ומייצאת קפה ירוק מרואנדה; הלוט הזה הוא מהקפה השטוף שלה. לא פורסם עליו הרבה יותר, אז תחנת העיבוד והחוות שמאחוריו לא ידועות.',
      ],
      ['העיבוד', 'שטוף מלא. מסירים את הקליפה והפרי, הפולים תוססים, שאריות הפרי נשטפות והם מתייבשים בתוך הקלף.'],
      [
        'בכוס',
        'אגוזים קלויים וקקאו, נגיעה של טבק ומתיקות של קרמל, עם גוף בינוני+ וחמיצות נמוכה. Unico קולים אותו בקלייה בינונית בדיוק בשביל זה.',
      ],
    ]),
  },

  // Monsoon Malabar AA
  420: {
    en: en([
      ['The place', 'The Malabar coast, in south-west India.'],
      [
        'The story',
        'In the age of sail, Indian coffee spent months at sea in damp holds and reached Europe swollen, pale gold and almost without acidity. When steamships made the trip quick, it arrived green and bright, and Europe asked for the old taste back.',
      ],
      [
        'The process',
        'Monsooned: the sea voyage, on land. Dry-processed beans are spread in open-sided warehouses on the coast during the monsoon, raked and turned for about eight weeks as the wet sea wind blows through. They swell to nearly twice their size and turn pale gold. AA is the largest grade they are sorted to.',
      ],
      [
        'In the cup',
        'Heavy, smooth and close to no acidity: warm spice (liquorice, coriander), milk chocolate, nougat and a light smoke, with a long finish. Unico rates it as highly for espresso as for filter.',
      ],
    ]),
    he: he([
      ['המקום', 'חוף מלאבר, בדרום־מערב הודו.'],
      [
        'הסיפור',
        'בימי ספינות המפרש, הקפה ההודי בילה חודשים בים בבטן ספינה לחה, והגיע לאירופה תפוח, זהוב חיוור וכמעט בלי חומציות. כשאוניות הקיטור קיצרו את הדרך, הוא הגיע ירוק וחמוץ, ואירופה ביקשה את הטעם הישן בחזרה.',
      ],
      [
        'העיבוד',
        'מונסון: מסע הים, ביבשה. פולים בעיבוד יבש נפרסים במחסנים פתוחים על החוף בעונת המונסון, ונגרפים ומתהפכים כשמונה שבועות כשרוח הים הלחה עוברת דרכם. הם תופחים כמעט לפי שניים ונעשים זהובים חיוורים. AA היא דרגת הגודל הגבוהה ביותר שאליה הם ממוינים.',
      ],
      [
        'בכוס',
        'כבד, חלק וכמעט בלי חומציות: תבלינים חמים (ליקריץ, כוסברה), שוקולד חלב, נוגט ועישון עדין, עם סיומת ארוכה. Unico ממליצים עליו לאספרסו כמו לפילטר.',
      ],
    ]),
  },

  // Bensa Bombe. Added 2026-11-27, from Unico's page alone (lot, altitude,
  // exporter, Nordic Approach's cupping and their "Bildimoo"), plus what is
  // not in dispute about Sidama and Ethiopian heirloom; nothing about the
  // washing station or the farmers, since the page names neither.
  89702: {
    en: en([
      [
        'The place',
        'The Bombe area of Bensa, in Sidama, southern Ethiopia, grown at 1,993–2,150 m. Sidama has given its name to Ethiopian coffee for generations, and since 2020 it has been a region of its own. Exported by Tariku Kare.',
      ],
      [
        'The variety',
        'Heirloom: the mix of native landrace arabica on Ethiopian smallholdings, not one named variety.',
      ],
      [
        'The process',
        'Natural. The whole cherries dry with the fruit still around the bean, which is where the plum and grape come from.',
      ],
      [
        'In the cup',
        'Intensely floral and winey: plum juice and red grape, a little grape-skin grip, sugar-cane sweetness and a jammy finish that stays. Light roast, 86 points. The lot is Bildimoo #6: Bildimoo is the importer Nordic Approach’s name for a family of flavours in Ethiopian coffee, an Afaan Oromo word for red, clay-like earth.',
      ],
    ]),
    he: he([
      [
        'המקום',
        'אזור בומבה שבבנסה, בסידמו שבדרום אתיופיה, בגובה 1,993–2,150 מטר. סידמו נתנה את שמה לקפה האתיופי במשך דורות, ומאז 2020 היא חבל בפני עצמו. היצואן: Tariku Kare.',
      ],
      ['הזן', 'Heirloom: תערובת של זני ערביקה אתיופיים מקוריים שגדלים בחלקות הקטנות, ולא זן אחד מוגדר.'],
      [
        'העיבוד',
        'טבעי. הדובדבנים השלמים מתייבשים כשהפרי עוד עוטף את הפול, ומשם מגיעים השזיף והענבים.',
      ],
      [
        'בכוס',
        'פרחוני מאוד וייני: מיץ שזיפים וענבים אדומים, מעט מהתחושה של קליפות ענבים, מתיקות של קנה סוכר וסיומת ריבתית שנשארת. קלייה בהירה, 86 נקודות. הלוט הוא Bildimoo #6: כך מכנה היבואן Nordic Approach משפחת טעמים בקפה האתיופי, מילה באורומיפה לאדמת חרסית אדומה.',
      ],
    ]),
  },

  // Descanso La Palma. Added 2026-11-27, from Unico's page (farm, grower,
  // altitude, variety, process, score, notes, their tip), plus what is
  // settled about Huila and Castillo. Nothing more about Gonzalo Fernández
  // or the farm could be said without guessing, so the farm section is short.
  89695: {
    en: en([
      [
        'The place',
        'Huila, in southern Colombia, where the Andes split into their eastern and central ranges; in recent years the country’s largest coffee department. Grown at 1,450 m.',
      ],
      ['The farm', 'La Palma, Gonzalo Fernández’s farm. Descanso is the name of the lot.'],
      [
        'The variety',
        'Castillo, bred by Cenicafé, Colombia’s coffee research centre, from Caturra and the rust-resistant Timor Hybrid, so that farms could keep growing through leaf rust. Much of Colombia now grows it.',
      ],
      [
        'The process',
        'Natural with aerobic fermentation: the cherries ferment with air reaching them, then dry with the fruit still on the bean. A gentler fermentation than the sealed, anaerobic kind.',
      ],
      [
        'In the cup',
        'Red fruit and mandarin over caramel and chocolate, a medium body and citrus acidity, with panela and tropical fruit at the finish. Light roast, 86 points. Unico’s tip: taste it again once it has cooled a little, as the balance between the fruit, the caramel and the chocolate shifts.',
      ],
    ]),
    he: he([
      [
        'המקום',
        'הוילה שבדרום קולומביה, היכן שהאנדים מתפצלים לרכס המזרחי ולרכס המרכזי; בשנים האחרונות מחוז הקפה הגדול במדינה. גדל בגובה 1,450 מטר.',
      ],
      ['החווה', 'La Palma, החווה של גונסלו פרננדז. Descanso הוא שם הלוט.'],
      [
        'הזן',
        'קסטיו (Castillo), שפותח ב־Cenicafé, מכון המחקר של הקפה הקולומביאני, מקטורה ומההיבריד של טימור העמיד לחלדון, כדי שהחוות יוכלו להמשיך לגדל גם מול חלדון העלים. חלק גדול מקולומביה מגדל אותו היום.',
      ],
      [
        'העיבוד',
        'טבעי עם תסיסה אירובית: הדובדבנים תוססים כשאוויר מגיע אליהם, ואז מתייבשים כשהפרי עוד על הפול. תסיסה עדינה יותר מהסוג האנאירובי, במכלים אטומים.',
      ],
      [
        'בכוס',
        'פירות אדומים ומנדרינה מעל קרמל ושוקולד, גוף בינוני וחמיצות הדרית, עם פאנלה ופירות טרופיים בסיומת. קלייה בהירה, 86 נקודות. הטיפ של Unico: טעמו שוב כשהקפה התקרר מעט, כי האיזון בין הפרי, הקרמל והשוקולד משתנה.',
      ],
    ]),
  },

  // Santuário Sul Geisha. Added 2026-12-03, from Unico's page (farm, owner,
  // altitude and acreage as CarmoCoffees gives them, process, roast, notes),
  // plus the Cup of Excellence's farm directory and the Alliance for Coffee
  // Excellence for the farm's founding, its finals and its owner's standing.
  // The altitude is given as a range because CoE's lots list 1,200 and
  // 1,250 m and Unico's source 1,300. Unico gives no score, so none is said.
  90963: {
    en: en([
      [
        'The place',
        'Carmo de Minas, in the Mantiqueira hills of southern Minas Gerais, Brazil: one of the country’s best-known specialty regions, and higher and cooler than most of Brazil’s coffee land. Grown at about 1,200–1,300 m.',
      ],
      [
        'The farm',
        'Fazenda Santuário Sul, Luiz Paulo Dias Pereira Filho’s farm, run with partners. He set it up in 2015 as an experimental farm, and it has been a regular finalist in Brazil’s Cup of Excellence since. About 80 of its 120 hectares are coffee: Geisha, Yellow and Red Bourbon among them. In 2025 the Alliance for Coffee Excellence named him one of specialty coffee’s first six “legends”.',
      ],
      [
        'The variety',
        'Geisha (or Gesha): a variety from the forests around Gesha in south-west Ethiopia, made famous in Panama in the 2000s for its jasmine-like florals, and rare on a Brazilian farm.',
      ],
      [
        'The process',
        'Natural, fermented. Cherries picked at their ripest ferment for a time chosen for the flavour the farm is after, then dry with the fruit still around the bean.',
      ],
      [
        'In the cup',
        'Floral, with peach, plum and green grape, and a sweetness like biscuit. Light roast. Part of Unico’s Blue Barrel Collection.',
      ],
    ]),
    he: he([
      [
        'המקום',
        'קארמו דה מינאס, בגבעות המנטיקיירה שבדרום מינאס ז׳ראיס, ברזיל: אחד מאזורי הספשלטי הידועים במדינה, גבוה וקריר מרוב אזורי הקפה של ברזיל. גדל בגובה של כ־1,200–1,300 מטר.',
      ],
      [
        'החווה',
        'Fazenda Santuário Sul, החווה של לואיז פאולו דיאס פריירה פיליו ושותפיו. הוא הקים אותה ב־2015 כחווה ניסיונית, ומאז היא מגיעה שוב ושוב לגמר ה־Cup of Excellence של ברזיל. כ־80 מתוך 120 ההקטרים שלה מוקדשים לקפה: גיישה, בורבון צהוב ובורבון אדום, בין היתר. ב־2025 בחרה בו ה־Alliance for Coffee Excellence לאחת משש ה״אגדות״ הראשונות של עולם הספשלטי.',
      ],
      [
        'הזן',
        'גיישה (או גשה): זן מהיערות סביב גשה שבדרום־מערב אתיופיה, שהתפרסם בפנמה בשנות האלפיים בזכות פרחוניות שמזכירה יסמין, ונדיר בחווה ברזילאית.',
      ],
      [
        'העיבוד',
        'טבעי, עם תסיסה. דובדבנים שנקטפו בשיא הבשלות תוססים לאורך זמן שנבחר לפי הטעם שהחווה מחפשת, ואז מתייבשים כשהפרי עוד עוטף את הפול.',
      ],
      [
        'בכוס',
        'פרחוני, עם אפרסק, שזיף וענבים ירוקים, ומתיקות שמזכירה ביסקוויט. קלייה בהירה. חלק מסדרת החבית הכחולה של Unico.',
      ],
    ]),
  },

  // Finca Monte Azul. Added 2026-12-03, from Unico's page (place, process,
  // roast, notes, that the finca works with growers around it) and Royal
  // Coffee's listings of the estate's lots (family-run, its own wet mill,
  // exports itself). Unico names no lot, variety or altitude, and the
  // listings disagree on the altitude and list several varieties without
  // saying which went into which lot, so neither is said.
  90947: {
    en: en([
      [
        'The place',
        'Huatusco, in the mountains of central Veracruz, on Mexico’s Gulf side.',
      ],
      [
        'The farm',
        'Finca Monte Azul, a family business that grows coffee, mills it on the estate and exports it itself, and buys from growers around Huatusco too.',
      ],
      [
        'The variety',
        'Unico does not name it, and the estate grows several, so it is not said here.',
      ],
      [
        'The process',
        'Washed. The skin and fruit are taken off, the sticky layer underneath washed away, and the beans dried still in their parchment.',
      ],
      [
        'In the cup',
        'Chocolate and cocoa, nuts, and a sweetness like honey. Medium roast. Unico roasts it with espresso and the moka pot in mind.',
      ],
    ]),
    he: he([
      [
        'המקום',
        'וואטוסקו (Huatusco), בהרים של מרכז מדינת וראקרוס, בצד המפרצי של מקסיקו.',
      ],
      [
        'החווה',
        'Finca Monte Azul, עסק משפחתי שמגדל קפה, מעבד אותו בתחנה שבחווה ומייצא אותו בעצמו, וקונה גם ממגדלים באזור וואטוסקו.',
      ],
      [
        'הזן',
        'Unico לא מציינים אותו, ובחווה גדלים כמה זנים, ולכן הוא לא נכתב כאן.',
      ],
      [
        'העיבוד',
        'שטוף. מסירים את הקליפה ואת ציפת הפרי, שוטפים את השכבה הרירית שמתחתיה, ומייבשים את הפולים כשהם עוד עטופים בקלף.',
      ],
      [
        'בכוס',
        'שוקולד וקקאו, אגוזים ומתיקות שמזכירה דבש. קלייה בינונית. Unico קולים אותו עם אספרסו ומקינטה בראש.',
      ],
    ]),
  },
  // Toscana Gold, Unico's house blend (2026-12-09). A blend has no one
  // place, farm or variety, so its sections are what it is made of, why the
  // Robusta, and the cup, all from Unico's own page and no further: Unico
  // does not name the five Arabicas or their countries.
  354: {
    en: en([
      [
        'The blend',
        'Unico’s house blend: five Arabicas from Central and South America, with 10% Indian Robusta. Unico does not say which five.',
      ],
      [
        'The Robusta',
        'Washed, which Unico says takes away the coarse bitterness Robusta is known for and leaves the body, depth and a thick, lasting crema.',
      ],
      [
        'In the cup',
        'Fresh, lively acidity, a medium to full body that is round and velvety, gentle fruit and a clean finish. Medium roast. Made first for espresso, and Unico suggests it for filter too.',
      ],
    ]),
    he: he([
      [
        'התערובת',
        'תערובת הבית של Unico: חמישה זני ערביקה ממרכז ודרום אמריקה, ואליהם 10% רובוסטה הודית. Unico לא מציינים אילו חמישה.',
      ],
      [
        'הרובוסטה',
        'שטופה, ולפי Unico השטיפה מנקה ממנה את המרירות הגסה שרובוסטה ידועה בה ומשאירה גוף, עומק וקרמה סמיכה ויציבה.',
      ],
      [
        'בכוס',
        'חומציות רעננה וחיה, גוף בינוני-מלא, עגול וקטיפתי, רמזים עדינים של פירות וסיומת נקייה. קלייה בינונית. נעשתה קודם כל לאספרסו, ו-Unico ממליצים עליה גם לפילטר.',
      ],
    ]),
  },
  // Sumatra Sesongot. Added 2026-12-18, from Unico's page (region, the
  // processor and the farm, the name's meaning, process as Sucafina describes
  // it, roast, Sucafina's notes as Unico quotes them) and Sucafina's listing
  // of Aulia Kahfi's anaerobic natural (the farm inherited, the neighbouring
  // growers, the altitude, the varieties). That listing is a sister lot, not
  // this Winey one, so it is used for the farm and not for the process or the
  // cup, and since it lists six varieties without saying which went in, none
  // is said. Unico gives no score, so none is said.
  93115: {
    en: en([
      [
        'The place',
        'Bebesen, in the Gayo highlands of Aceh, northern Sumatra, Indonesia. Sucafina gives the farms there as 1,300–1,600 m.',
      ],
      [
        'The farm',
        'Aulia Kahfi processes coffee from Rakyat, the farm he took over from his family, and cherries he buys from neighbouring growers (about 15, by Sucafina’s count). Sesongot is the local name of a caterpillar found on the coffee trees in Gayo, and Kahfi gives it to the coffees he processes in experimental ways.',
      ],
      [
        'The variety',
        'Unico does not name it. Sucafina lists several grown there without saying which went into which lot, so it is not said here.',
      ],
      [
        'The process',
        'Winey: a natural with anaerobic fermentation, as Sucafina describes it. The cherries ferment shut off from the air, then dry with the fruit still around the bean.',
      ],
      [
        'In the cup',
        'Fruity and winey, with a note of grapefruit and a depth like dark chocolate, in Sucafina’s tasting as Unico gives it. Light roast. Part of Unico’s Blue Barrel Collection, and Unico suggests it for V60 or filter.',
      ],
    ]),
    he: he([
      [
        'המקום',
        'בבסן (Bebesen), ברמות גאיו שבאצ׳ה, בצפון סומטרה, אינדונזיה. לפי Sucafina, החוות שם נמצאות בגובה של 1,300–1,600 מטר.',
      ],
      [
        'החווה',
        'אאוליה קאחפי (Aulia Kahfi) מעבד קפה מחוות Rakyat, שקיבל ממשפחתו, ומדובדבנים שהוא קונה ממגדלים שכנים (כ־15, לפי Sucafina). Sesongot הוא שמו של זחל מקומי שאפשר למצוא על עצי הקפה בגאיו, וקאחפי נותן את השם הזה לקפה שהוא מעבד בשיטות ניסיוניות.',
      ],
      [
        'הזן',
        'Unico לא מציינים אותו. Sucafina מונה כמה זנים שגדלים שם בלי לומר איזה נכנס לאיזו אצווה, ולכן הוא לא נכתב כאן.',
      ],
      [
        'העיבוד',
        'Winey: עיבוד טבעי עם תסיסה אנאירובית, כפי ש־Sucafina מתארת אותו. הדובדבנים תוססים בלי מגע עם אוויר, ואז מתייבשים כשהפרי עוד עוטף את הפול.',
      ],
      [
        'בכוס',
        'פירותי ויינִי, עם תו של אשכולית ועומק שמזכיר שוקולד מריר, לפי תיאור הטעימה של Sucafina שמביאים Unico. קלייה בהירה. חלק מסדרת החבית הכחולה של Unico, שממליצים עליו ל־V60 או לפילטר.',
      ],
    ]),
  },
}
