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
 * Paragraphs are separated by a blank line, which is how the card splits
 * them. Hebrew uses the Latin names where Unico's page does.
 */

export const ABOUT = {
  // Yirgacheffe Chelchel
  955: {
    en: `Chelchele is a village in the Gedeo zone of southern Ethiopia, the area the world knows as Yirgacheffe. On the map it sits just over the line in Gedeb, but by climate and by taste it is Yirgacheffe through and through. This lot grows at 2,000–2,300 m, high enough that the cherries ripen slowly.

The coffee comes from a few hundred smallholder families nearby, each with a garden plot rather than a farm, who sell their cherries to the local washing station. The trees are Ethiopian landrace arabica, the wild-born family every other variety descends from.

Washed: the fruit is pulped off, the beans ferment in tanks for a day or two, are washed clean and dried on raised beds. It is the process that lets the place speak, which is why Grade 1 washed Yirgacheffe is the classic jasmine-and-citrus cup. Unico scores it 87.25 and roasts it light.`,
    he: `צ׳לצ׳לה הוא כפר באזור גדאו שבדרום אתיופיה, האזור שהעולם מכיר בשם ירגצ׳פה. על המפה הוא נמצא ממש מעבר לקו, במחוז גדב, אבל באקלים ובטעם הוא ירגצ׳פה לכל דבר. הלוט הזה גדל בגובה 2,000–2,300 מטר, גבוה מספיק כדי שהדובדבנים יבשילו לאט.

הקפה מגיע מכמה מאות משפחות של חקלאים קטנים מהסביבה, לכל אחת חלקה ליד הבית ולא חווה, שמוכרות את הדובדבנים לתחנת העיבוד המקומית. העצים הם ערביקה אתיופית מקומית (Landrace), המשפחה הפראית שממנה התפתחו כל שאר הזנים.

עיבוד שטוף: מסירים את הפרי, הפולים תוססים במכלים יום או יומיים, נשטפים ומתייבשים על מיטות מוגבהות. זה העיבוד שנותן למקום לדבר, ולכן ירגצ׳פה שטוף בדרגה 1 הוא כוס היסמין וההדרים הקלאסית. ציון 87.25 לפי Unico, בקלייה בהירה.`,
  },

  // Thirikwa Gakuyu-ini PB
  75295: {
    en: `From Kirinyaga county, on the southern slopes of Mount Kenya, one of the country's most prized coffee areas. Gakuyu-ini is the only wet mill of the Thirikwa Farmers' Cooperative Society, opened in 1997 at 1,572 m, and well over a thousand smallholders bring their cherries to it in the peak season. In May 2026 Thirikwa reported the highest average payout to its farmers of any society in Kirinyaga.

The varieties are Kenya's own: SL28 and SL34, selected in the 1930s at Scott Laboratories for flavour, and Ruiru 11 and Batian, bred later to stand up to disease.

Washed the Kenyan way: pulped, fermented overnight, washed and graded, then dried on raised tables for 8 to 14 days. The mill recirculates water drawn from the Kiri river, and the pulp goes back to the farmers as fertiliser.

PB is peaberry: a cherry that grew one round bean instead of two flat ones, a few percent of any harvest, sorted out on its own. Expect bright, juicy acidity, red fruit and a biscuit sweetness. 87.5 by the supplier's cupping.`,
    he: `ממחוז קיריניאגה, על המדרונות הדרומיים של הר קניה, מאזורי הקפה המוערכים ביותר במדינה. גאקויו־אִינִי היא תחנת העיבוד היחידה של קואופרטיב החקלאים Thirikwa. היא נפתחה ב־1997 בגובה 1,572 מטר, ובשיא העונה מביאים אליה את הדובדבנים הרבה יותר מאלף חקלאים קטנים. במאי 2026 דיווח Thirikwa על התשלום הממוצע הגבוה ביותר לחקלאים מכל הקואופרטיבים בקיריניאגה.

הזנים הם הזנים של קניה: SL28 ו־SL34, שנבחרו בשנות ה־30 במעבדות Scott בזכות הטעם, ו־Ruiru 11 ו־Batian, שפותחו מאוחר יותר כדי לעמוד במחלות.

עיבוד שטוף בשיטה הקנייתית: מסירים את הפרי, תסיסה של לילה, שטיפה ומיון, ואז ייבוש על שולחנות מוגבהים 8 עד 14 ימים. התחנה ממחזרת מים מנהר קירי, והציפה חוזרת לחקלאים כדשן.

PB זה פִּיבֶּרִי: דובדבן שגדל בו פול אחד עגול במקום שני פולים שטוחים, כמה אחוזים מכל יבול, שממוינים בנפרד. צפו לחומציות בהירה ועסיסית, פירות אדומים ומתיקות של ביסקוויט. 87.5 לפי הספק.`,
  },

  // Las Flores Caturra Chiroso
  87474: {
    en: `Finca Las Flores is in San Isidro, Acevedo, in the south of Huila, Colombia: 25 hectares, 20 of them coffee, at 1,750 m. It started out on workhorse varieties like Castillo and Catimor and has moved, step by step, into rare varieties and experimental processing. This lot is Jhoan Vergara's, who has been chasing quality since he was a teenager.

Caturra Chiroso was first noticed in Urrao, Antioquia, and made its name in 2014 when Chiroso lots took the top places at Colombia's Cup of Excellence, first included. The name says Caturra, but genetic work since points to a close relative of the Ethiopian landraces, which fits how floral it cups.

Hand-picked, floated, then a natural fermented twice: 36 hours in bags, then 36 more in a culture made from an earlier batch and fed with panela for a month. One thermal shock in 60 °C water, then about eight days in dehumidifiers. That is where the mandarin, yellow fruit and rose tea come from. Part of Unico's Blue Barrel series.`,
    he: `חוות Las Flores נמצאת בסן איסידרו שבאסבדו, בדרום מחוז הוילה בקולומביה: 25 הקטרים, 20 מהם קפה, בגובה 1,750 מטר. היא התחילה בזנים עמידים ונפוצים כמו קסטיו וקטימור, ועברה צעד אחר צעד לזנים נדירים ולעיבוד ניסיוני. הלוט הזה הוא של יוהאן ורגרה, שעוסק באיכות הקפה מאז שהיה נער.

קטורה צ׳ירוסו התגלה לראשונה באוראו שבאנטיוקיה, והתפרסם ב־2014 כשלוטים של צ׳ירוסו תפסו את המקומות הראשונים ב־Cup of Excellence של קולומביה, כולל המקום הראשון. השם אומר קטורה, אבל מחקר גנטי מאז מצביע על קרוב של הזנים האתיופיים המקוריים, וזה מתאים לפרחוניות שלו בכוס.

נקטף ביד, ממוין במים, ואז עיבוד נטורל עם שתי תסיסות: 36 שעות בשקיות, ועוד 36 בתרבית מאצווה קודמת שהוזנה בפאנלה במשך חודש. הלם תרמי אחד במים של 60 מעלות, ואז כשמונה ימים במסירי לחות. משם מגיעים המנדרינה, הפירות הצהובים ותה הוורדים. מסדרת החבית הכחולה של Unico.`,
  },

  // La Esperanza Aji Bourbon
  80542: {
    en: `La Esperanza, "hope", is one of the commonest farm names in Colombia, and Unico's page for this lot has come down, so this note is about the variety and the process rather than the farm.

Ají is Spanish for chili: the cherries ripen to a chili red, and some growers say they taste faintly spicy (the coffee does not). It is sold as a Bourbon, but genetic testing found no Bourbon in it. It belongs with the Ethiopian landraces, alongside Gesha, Sidra and Pink Bourbon. Grown mostly in Huila, it came to notice at the 2021 Cup of Excellence.

Honey process: the skin is pulped off but some of the sticky fruit, the "honey", is left on the bean while it dries. It sits between washed and natural, cleaner than a natural and sweeter and rounder than a washed. Here that reads as guava and florals over caramel, cinnamon and maple.`,
    he: `La Esperanza, "התקווה", הוא מהשמות הנפוצים ביותר לחוות בקולומביה, והדף של הלוט הזה ירד מהאתר של Unico, אז ההסבר כאן הוא על הזן ועל העיבוד ולא על החווה.

אחי (Ají) זה צ׳ילי בספרדית: הדובדבנים מבשילים לאדום של צ׳ילי, ויש מגדלים שאומרים שיש בהם חריפות קלה (בקפה אין). הוא נמכר כבורבון, אבל בדיקות גנטיות לא מצאו בו בורבון. הוא שייך לזנים האתיופיים המקוריים, לצד גֵישָה, סידרה ופינק בורבון. הוא גדל בעיקר בהוילה, ותפס תשומת לב ב־Cup of Excellence של 2021.

עיבוד הַאני (Honey): מסירים את הקליפה, אבל חלק מהפרי הדביק, ה"דבש", נשאר על הפול בזמן הייבוש. זה באמצע בין שטוף לנטורל: נקי יותר מנטורל, ומתוק ועגול יותר משטוף. כאן זה יוצא גויאבה ופרחים מעל קרמל, קינמון ומייפל.`,
  },

  // El Diviso Ombligón
  85375: {
    en: `Finca El Diviso is in Bruselas, Pitalito, in Huila, Colombia. Néstor Lasso's father founded it, the family has grown coffee there for three generations, and 16 of its 18 hectares are coffee. Néstor started professional cupping at 14, and with his brother Adrián has made El Diviso one of the best-known farms in Colombia for rare varieties and experimental processing.

Ombligón is "big belly button", for the mark at the end of the bean. Nobody has documented where it came from: growers believe it is an Ethiopian-type variety, and as far as anyone knows it grows only in Huila. Jack Simpson took third at the 2023 World Barista Championship with it.

Hand-picked and floated, then 36 hours of anaerobic fermentation in bags and about 40 more in open tanks. Then the thermal shock, 30 minutes in 65 °C water, and about five days of drying, first under a marquesina (a covered drying house), then in dehumidifiers. The result is very aromatic: vanilla, marzipan, orange, cranberry and lavender. Part of Unico's Blue Barrel series.`,
    he: `חוות El Diviso נמצאת בברוסלאס שבפיטליטו, במחוז הוילה בקולומביה. אביו של נסטור לאסו הקים אותה, המשפחה מגדלת בה קפה שלושה דורות, ו־16 מתוך 18 ההקטרים שלה הם קפה. נסטור התחיל ללמוד טעימת קפה מקצועית בגיל 14, ויחד עם אחיו אדריאן הפך את El Diviso לאחת החוות המוכרות בקולומביה לזנים נדירים ולעיבוד ניסיוני.

אוֹמבּליגוֹן זה "טבור גדול", על שם הסימן בקצה הפול. אף אחד לא תיעד מאיפה הוא הגיע: המגדלים מאמינים שזה זן ממשפחת הזנים האתיופיים, ועד כמה שידוע הוא גדל רק בהוילה. ג׳ק סימפסון זכה איתו במקום השלישי באליפות העולם לבריסטה ב־2023.

נקטף ביד וממוין במים, ואז 36 שעות של תסיסה אנאירובית בשקיות ועוד כ־40 במכלים פתוחים. אחר כך ההלם התרמי, 30 דקות במים של 65 מעלות, וכחמישה ימי ייבוש, קודם במבנה מקורה (מרקסינה) ואז במסירי לחות. התוצאה ארומטית מאוד: וניל, מרציפן, תפוז, חמוציות ולבנדר. מסדרת החבית הכחולה של Unico.`,
  },

  // Guji Shakiso
  78042: {
    en: `Shakiso is in the Guji zone of Oromia, in southern Ethiopia, several hours' drive south of Yirgacheffe. Guji was sold as part of Sidamo until 2002, when it became a zone of its own, named after the Guji Oromo people who live there. Its coffees have since become some of Ethiopia's most sought after.

This lot grows at 2,100–2,200 m: Grade 1, 2025 harvest, 88 by the supplier. Heirloom means local landrace arabica, the mix of native varieties on Ethiopian smallholdings, not one named variety.

Natural anaerobic: the whole cherries ferment in sealed, low-oxygen tanks, then dry with the fruit still on the bean. The fruit and the fermentation both go into the cup: blueberry, raspberry, a light red-wine character and florals. Unico's tip: taste it again as it cools, and notice how the balance between the berries and the wine shifts.`,
    he: `שאקיסו נמצאת באזור גוג׳י שבחבל אורומיה, בדרום אתיופיה, כמה שעות נסיעה דרומה מירגצ׳פה. עד 2002 גוג׳י נמכר כחלק מסידמו, ואז הפך לאזור בפני עצמו, על שם בני הגוג׳י־אורומו שחיים בו. מאז הקפה שלו הפך לאחד המבוקשים באתיופיה.

הלוט הזה גדל בגובה 2,100–2,200 מטר: דרגה 1, יבול 2025, ציון 88 לפי הספק. Heirloom פירושו ערביקה אתיופית מקומית, תערובת של הזנים המקוריים שגדלים בחלקות הקטנות, ולא זן אחד מוגדר.

עיבוד טבעי אנאירובי: הדובדבנים השלמים תוססים במכלים אטומים דלי חמצן, ואז מתייבשים כשהפרי עוד על הפול. גם הפרי וגם התסיסה מגיעים לכוס: אוכמניות, פטל, אופי עדין של יין אדום ופרחוניות. הטיפ של Unico: טעמו שוב כשהקפה מתקרר, ושימו לב איך האיזון בין פירות היער ליין משתנה.`,
  },

  // Caballero Bomba de Fruta
  81017: {
    en: `From the Caballero family of Marcala, in La Paz, Honduras. Marysabel Caballero and her husband Moisés Herrera are among the best-known names in Honduran specialty coffee: Marysabel grew up partly on her family's farm in Marcala, and the couple's Finca El Puente set a Central American record at the 2016 Cup of Excellence, a lot sold at $120 a pound. Marcala itself was the first coffee in Central America to get a protected denomination of origin, in 2005.

Bomba de Fruta, "fruit bomb", is their series of fruit-forward naturals, a step away from the chocolate-and-nuts Honduras most people know. This lot is Catuai, grown at about 1,600 m and dried in the cherry.

Expect dried fruit, apple and brown sugar. Unico notes that those notes are the ones published for Bomba de Fruta #1, and were not cupped separately for this lot.`,
    he: `ממשפחת קבאיירו ממרקאלה, במחוז לה פאס בהונדורס. מריסבל קבאיירו ובעלה מויסס הררה הם מהשמות המוכרים ביותר בקפה הספיישלטי של הונדורס: מריסבל גדלה בחלק מילדותה בחווה של משפחתה במרקאלה, ולוט מהחווה של בני הזוג, El Puente, קבע שיא מרכז־אמריקאי ב־Cup of Excellence של 2016, ונמכר ב־120 דולר לפאונד. מרקאלה עצמה הייתה הקפה הראשון במרכז אמריקה שקיבל כינוי מקור מוגן, ב־2005.

Bomba de Fruta, "פצצת פירות", היא הסדרה שלהם של קפה נטורל פירותי, צעד הצידה מהונדורס של שוקולד ואגוזים שרוב האנשים מכירים. הלוט הזה הוא מזן קטואי, גדל בגובה של כ־1,600 מטר ומיובש בתוך הדובדבן.

צפו לפירות מיובשים, תפוח וסוכר חום. Unico מציינים שהתווים האלה פורסמו עבור Bomba de Fruta #1, ולא נטעמו בנפרד עבור הלוט הזה.`,
  },

  // Kigasali
  87481: {
    en: `From Rwanda, through Kigasali Coffee, a Kigali company that processes and exports Rwandan green coffee. This lot is from its washed offer. Little more is published about it, so the washing station and the farms behind it are not known.

What can be said is Rwanda's: coffee grown at altitude, mostly Bourbon, on smallholdings of a few hundred trees each, the cherries carried to washing stations the same day they are picked.

Fully washed: the skin and fruit are removed, the beans ferment, the last of the fruit is washed off and they dry in their parchment. Unico roasts it medium, for roasted nuts and cocoa, a touch of tobacco and a caramel sweetness, with a medium-plus body and low acidity.`,
    he: `מרואנדה, דרך Kigasali Coffee, חברה מקיגאלי שמעבדת ומייצאת קפה ירוק מרואנדה. הלוט הזה הוא מהקפה השטוף שלה. לא פורסם עליו הרבה יותר, אז תחנת העיבוד והחוות שמאחוריו לא ידועות.

מה שאפשר לומר הוא על רואנדה: קפה שגדל בגובה, בעיקר בורבון, בחלקות קטנות של כמה מאות עצים כל אחת, והדובדבנים מגיעים לתחנות העיבוד באותו יום שבו נקטפו.

עיבוד שטוף מלא: מסירים את הקליפה והפרי, הפולים תוססים, שאריות הפרי נשטפות והם מתייבשים בתוך הקלף. Unico קולים אותו בקלייה בינונית, לאגוזים קלויים וקקאו, נגיעה של טבק ומתיקות של קרמל, עם גוף בינוני+ וחמיצות נמוכה.`,
  },

  // Monsoon Malabar AA
  420: {
    en: `From India's Malabar coast, in the south-west. In the age of sail, Indian coffee spent months at sea in damp holds and reached Europe swollen, pale gold and almost without acidity. When steamships made the trip quick, it arrived green and bright, and Europe asked for the old taste back.

So now the sea voyage happens on land. Dry-processed beans are spread in open-sided warehouses on the coast during the monsoon and raked and turned for about eight weeks as the wet sea wind blows through. They swell to nearly twice their size and turn pale gold. AA is the largest grade they are sorted to.

The cup is heavy, smooth and close to no acidity: warm spice (liquorice, coriander), milk chocolate, nougat and a light smoke, with a long finish. Unico rates it as highly for espresso as for filter, where the spice comes through clearly.`,
    he: `מחוף מלאבר, בדרום־מערב הודו. בימי ספינות המפרש, הקפה ההודי בילה חודשים בים בבטן ספינה לחה, והגיע לאירופה תפוח, זהוב חיוור וכמעט בלי חומציות. כשאוניות הקיטור קיצרו את הדרך, הוא הגיע ירוק וחמוץ, ואירופה ביקשה את הטעם הישן בחזרה.

אז היום מסע הים קורה ביבשה. פולים בעיבוד יבש נפרסים במחסנים פתוחים על החוף בעונת המונסון, ונגרפים ומתהפכים כשמונה שבועות כשרוח הים הלחה עוברת דרכם. הם תופחים כמעט לפי שניים ונעשים זהובים חיוורים. AA היא דרגת הגודל הגבוהה ביותר שאליה הם ממוינים.

הכוס כבדה, חלקה וכמעט בלי חומציות: תבלינים חמים (ליקריץ, כוסברה), שוקולד חלב, נוגט ועישון עדין, עם סיומת ארוכה. Unico ממליצים עליו לאספרסו כמו לפילטר, שבו התבלינים יוצאים בבירור.`,
  },
}
