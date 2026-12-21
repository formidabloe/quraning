// Tägliche Inhalte: motivierender Vers des Tages und Bittgebet (Dua) des Tages.
// Der arabische Quran-Text kommt immer aus data/quran-ar.json (nicht abgetippt).
// Die deutschen Texte bei den Bittgebeten sind sinngemäße Bedeutungen, keine Quran-Übersetzung.
const quran = require('./quran');

// Motivierende Verse (Sure, erster Vers, letzter Vers)
const MOTIVATION = [
  [94, 5, 6], [2, 286, 286], [13, 28, 28], [65, 2, 3], [39, 53, 53], [2, 186, 186], [2, 152, 152],
  [2, 153, 153], [3, 139, 139], [12, 87, 87], [29, 69, 69], [93, 3, 5], [16, 97, 97], [40, 60, 60],
  [50, 16, 16], [54, 17, 17], [17, 9, 9], [2, 216, 216], [9, 40, 40], [65, 7, 7], [8, 46, 46],
  [57, 4, 4], [64, 11, 11], [18, 46, 46], [3, 200, 200], [2, 45, 46], [41, 30, 30], [47, 7, 7],
  [6, 162, 162], [2, 255, 255], [3, 159, 159], [10, 57, 57], [11, 115, 115], [14, 7, 7], [15, 99, 99],
  [20, 46, 46], [24, 35, 35], [33, 41, 42], [35, 2, 2], [42, 19, 19], [49, 13, 13], [52, 48, 48],
  [57, 20, 20], [73, 8, 8], [87, 14, 15], [89, 27, 30], [3, 26, 26], [28, 77, 77], [31, 17, 17],
];

// Bittgebete aus dem Quran: ab = ab welchem Wort der Vers zum Bittgebet wird
const DUA_QURAN = [
  { s: 2, a: 201, ab: 'رَبَّنَآ', de: 'Unser Herr, gib uns im Diesseits Gutes und im Jenseits Gutes und bewahre uns vor der Strafe des Feuers.' },
  { s: 2, a: 127, ab: 'رَبَّنَا', de: 'Unser Herr, nimm (es) von uns an. Du bist ja der Allhörende, der Allwissende.' },
  { s: 2, a: 286, ab: 'رَبَّنَا لَا', de: 'Unser Herr, belange uns nicht, wenn wir vergessen oder einen Fehler begehen. Unser Herr, lege uns keine Last auf, wie Du sie denen vor uns auferlegt hast. Unser Herr, bürde uns nichts auf, wofür wir keine Kraft haben. Verzeihe uns, vergib uns und erbarme Dich unser. Du bist unser Schutzherr, so hilf uns gegen das ungläubige Volk.' },
  { s: 3, a: 8, de: 'Unser Herr, lass unsere Herzen nicht abschweifen, nachdem Du uns rechtgeleitet hast, und schenke uns Barmherzigkeit von Dir. Du bist ja der unaufhörlich Schenkende.' },
  { s: 3, a: 16, ab: 'رَبَّنَآ', de: 'Unser Herr, wir glauben. So vergib uns unsere Sünden und bewahre uns vor der Strafe des Feuers.' },
  { s: 3, a: 147, ab: 'رَبَّنَا', de: 'Unser Herr, vergib uns unsere Sünden und unser Übermaß in unserer Angelegenheit, festige unsere Schritte und hilf uns gegen das ungläubige Volk.' },
  { s: 3, a: 193, de: 'Unser Herr, wir hörten einen Rufer, der zum Glauben aufrief: „Glaubt an euren Herrn“, und so glaubten wir. Unser Herr, vergib uns unsere Sünden, tilge unsere bösen Taten und berufe uns ab mit den Rechtschaffenen.' },
  { s: 7, a: 23, ab: 'رَبَّنَا', de: 'Unser Herr, wir haben uns selbst Unrecht getan. Wenn Du uns nicht vergibst und Dich nicht unser erbarmst, werden wir gewiss zu den Verlierern gehören.' },
  { s: 14, a: 40, de: 'Mein Herr, mache, dass ich das Gebet verrichte, und (auch) von meinen Nachkommen. Unser Herr, nimm mein Bittgebet an.' },
  { s: 14, a: 41, de: 'Unser Herr, vergib mir, meinen Eltern und den Gläubigen am Tag, an dem die Abrechnung stattfindet.' },
  { s: 17, a: 24, ab: 'رَّبِّ', de: 'Mein Herr, erbarme Dich ihrer (meiner Eltern), so wie sie mich aufgezogen haben, als ich klein war.' },
  { s: 18, a: 10, ab: 'رَبَّنَآ', de: 'Unser Herr, gib uns Barmherzigkeit von Dir und bereite uns in unserer Angelegenheit einen rechten Weg.' },
  { s: 20, a: 25, bis: 28, ab: 'رَبِّ', de: 'Mein Herr, weite mir meine Brust, erleichtere mir meine Angelegenheit und löse den Knoten von meiner Zunge, damit sie meine Worte verstehen.' },
  { s: 20, a: 114, ab: 'رَّبِّ', de: 'Mein Herr, mehre mich an Wissen.' },
  { s: 21, a: 87, ab: 'لَّآ', de: 'Es gibt keinen Gott außer Dir. Preis sei Dir! Ich gehörte wahrlich zu den Ungerechten.' },
  { s: 23, a: 118, ab: 'رَّبِّ', de: 'Mein Herr, vergib und erbarme Dich, und Du bist der Beste der Erbarmer.' },
  { s: 25, a: 74, ab: 'رَبَّنَا', de: 'Unser Herr, schenke uns an unseren Ehepartnern und unseren Nachkommen Grund zur Freude und mache uns zu einem Vorbild für die Gottesfürchtigen.' },
  { s: 27, a: 19, ab: 'رَبِّ', de: 'Mein Herr, gib mir ein, für Deine Gunst dankbar zu sein, die Du mir und meinen Eltern erwiesen hast, und rechtschaffen zu handeln, womit Du zufrieden bist. Und lass mich durch Deine Barmherzigkeit eintreten unter Deine rechtschaffenen Diener.' },
  { s: 28, a: 24, ab: 'رَبِّ', de: 'Mein Herr, ich bin auf alles Gute, das Du zu mir herabsendest, angewiesen.' },
  { s: 59, a: 10, ab: 'رَبَّنَا', de: 'Unser Herr, vergib uns und unseren Brüdern, die uns im Glauben vorausgegangen sind, und lass in unseren Herzen keinen Groll gegen die Gläubigen sein. Unser Herr, Du bist Gütig und Barmherzig.' },
  { s: 71, a: 28, de: 'Mein Herr, vergib mir und meinen Eltern und jedem, der gläubig mein Haus betritt, und den gläubigen Männern und Frauen …' },
  { s: 9, a: 129, ab: 'حَسۡبِيَ', de: 'Allah genügt mir. Es gibt keinen Gott außer Ihm. Auf Ihn verlasse ich mich, und Er ist der Herr des gewaltigen Thrones.' },
  { s: 3, a: 173, ab: 'حَسۡبُنَا', de: 'Allah genügt uns, und welch vortrefflicher Sachwalter ist Er!' },
];

// Bittgebete aus der Sunnah (Arabisch, sinngemäße Bedeutung, Quelle)
const DUA_SUNNAH = [
  { ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا', de: 'O Allah, ich bitte Dich um nützliches Wissen, gute Versorgung und Taten, die angenommen werden.', quelle: 'Ibn Mādscha 925' },
  { ar: 'يَا مُقَلِّبَ الْقُلُوبِ ثَبِّتْ قَلْبِي عَلَى دِينِكَ', de: 'O Du, der die Herzen wendet, festige mein Herz auf Deiner Religion.', quelle: 'at-Tirmidhī 2140' },
  { ar: 'اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ', de: 'O Allah, hilf mir, Deiner zu gedenken, Dir zu danken und Dich auf beste Weise anzubeten.', quelle: 'Abū Dāwūd 1522' },
  { ar: 'اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي', de: 'O Allah, Du bist der Verzeihende, Du liebst das Verzeihen, so verzeih mir.', quelle: 'at-Tirmidhī 3513' },
  { ar: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْهَمِّ وَالْحَزَنِ، وَالْعَجْزِ وَالْكَسَلِ، وَالْبُخْلِ وَالْجُبْنِ، وَضَلَعِ الدَّيْنِ، وَغَلَبَةِ الرِّجَالِ', de: 'O Allah, ich suche Zuflucht bei Dir vor Sorge und Kummer, vor Unfähigkeit und Faulheit, vor Geiz und Feigheit, vor der Last der Schulden und der Übermacht der Menschen.', quelle: 'al-Buchārī 6369' },
  { ar: 'اللَّهُمَّ انْفَعْنِي بِمَا عَلَّمْتَنِي، وَعَلِّمْنِي مَا يَنْفَعُنِي، وَزِدْنِي عِلْمًا', de: 'O Allah, lass mir nützen, was Du mich gelehrt hast, lehre mich, was mir nützt, und mehre mein Wissen.', quelle: 'at-Tirmidhī 3599, Ibn Mādscha 251' },
  { ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْهُدَى وَالتُّقَى وَالْعَفَافَ وَالْغِنَى', de: 'O Allah, ich bitte Dich um Rechtleitung, Gottesfurcht, Keuschheit und Genügsamkeit.', quelle: 'Muslim 2721' },
  { ar: 'رَبِّ اغْفِرْ لِي وَتُبْ عَلَيَّ إِنَّكَ أَنْتَ التَّوَّابُ الرَّحِيمُ', de: 'Mein Herr, vergib mir und nimm meine Reue an. Du bist der Reue-Annehmende, der Barmherzige.', quelle: 'Abū Dāwūd 1516' },
  { ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْجَنَّةَ وَأَعُوذُ بِكَ مِنَ النَّارِ', de: 'O Allah, ich bitte Dich um das Paradies und suche Zuflucht bei Dir vor dem Feuer.', quelle: 'Abū Dāwūd 792' },
  { ar: 'اللَّهُمَّ رَحْمَتَكَ أَرْجُو فَلَا تَكِلْنِي إِلَى نَفْسِي طَرْفَةَ عَيْنٍ، وَأَصْلِحْ لِي شَأْنِي كُلَّهُ، لَا إِلَهَ إِلَّا أَنْتَ', de: 'O Allah, auf Deine Barmherzigkeit hoffe ich. Überlasse mich nicht einen Wimpernschlag lang mir selbst und bringe alle meine Angelegenheiten in Ordnung. Es gibt keinen Gott außer Dir.', quelle: 'Abū Dāwūd 5090' },
  { ar: 'يَا حَيُّ يَا قَيُّومُ بِرَحْمَتِكَ أَسْتَغِيثُ', de: 'O Lebendiger, o Beständiger, bei Deiner Barmherzigkeit suche ich Hilfe.', quelle: 'at-Tirmidhī 3524' },
  { ar: 'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي، فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ', de: 'Sayyid al-Istighfār: O Allah, Du bist mein Herr, es gibt keinen Gott außer Dir. Du hast mich erschaffen und ich bin Dein Diener. Ich halte an Deinem Bund und Versprechen fest, so gut ich kann. Ich suche Zuflucht bei Dir vor dem Übel dessen, was ich getan habe. Ich erkenne Deine Gunst an mir an und bekenne meine Sünde, so vergib mir, denn niemand vergibt die Sünden außer Dir.', quelle: 'al-Buchārī 6306' },
  { ar: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنْ زَوَالِ نِعْمَتِكَ، وَتَحَوُّلِ عَافِيَتِكَ، وَفُجَاءَةِ نِقْمَتِكَ، وَجَمِيعِ سَخَطِكَ', de: 'O Allah, ich suche Zuflucht bei Dir davor, dass Deine Gunst schwindet, dass sich Dein Wohlergehen wendet, vor Deiner plötzlichen Strafe und vor allem, was Dein Missfallen erregt.', quelle: 'Muslim 2739' },
  { ar: 'اللَّهُمَّ آتِ نَفْسِي تَقْوَاهَا، وَزَكِّهَا أَنْتَ خَيْرُ مَنْ زَكَّاهَا، أَنْتَ وَلِيُّهَا وَمَوْلَاهَا', de: 'O Allah, gib meiner Seele ihre Gottesfurcht und läutere sie, Du bist der Beste, der sie läutert. Du bist ihr Beschützer und Herr.', quelle: 'Muslim 2722' },
  { ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَافِيَةَ فِي الدُّنْيَا وَالْآخِرَةِ', de: 'O Allah, ich bitte Dich um Wohlergehen im Diesseits und im Jenseits.', quelle: 'Ibn Mādscha 3871' },
];

function stelleText(s, von, bis) {
  const sure = quran.sure(s);
  const verse = sure.verse.slice(von - 1, bis);
  return {
    sura: s, von, bis, name: quran.SUREN[s - 1].name_lat, name_de: quran.SUREN[s - 1].name_de,
    ar: verse.map((v) => v.ar).join(' ۝ '),
    de: verse.every((v) => v.de) ? verse.map((v) => v.de).join(' ') : null,
    uebersetzung: sure.uebersetzung,
  };
}

const BITTGEBETE = [
  ...DUA_QURAN.map((d) => {
    const st = stelleText(d.s, d.a, d.bis || d.a);
    let ar = st.ar;
    if (d.ab) {
      // Ohne Vokalzeichen vergleichen, damit Schreibvarianten nicht stören
      const ohneZeichen = (t) => t.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[ٱأإآ]/g, 'ا');
      const marke = ohneZeichen(d.ab).split(' ')[0];
      const woerter = ar.split(' ');
      const i = woerter.findIndex((w) => ohneZeichen(w).includes(marke));
      if (i < 0) throw new Error(`Bittgebet ${d.s}:${d.a}: Anfang nicht gefunden`);
      ar = woerter.slice(i).join(' ');
    }
    return { ar, de: d.de, quelle: `Quran ${d.s}:${d.a}${d.bis ? `–${d.bis}` : ''} (${st.name})`, sura: d.s, ayah: d.a };
  }),
  ...DUA_SUNNAH,
];
// Quran- und Sunnah-Bittgebete abwechselnd mischen (feste Reihenfolge)
const DUA_FOLGE = [];
for (let i = 0; i < Math.max(DUA_QURAN.length, DUA_SUNNAH.length); i++) {
  if (i < DUA_QURAN.length) DUA_FOLGE.push(BITTGEBETE[i]);
  if (i < DUA_SUNNAH.length) DUA_FOLGE.push(BITTGEBETE[DUA_QURAN.length + i]);
}

// Tag-Nummer (für die tägliche Abwechslung), nach Datum in einer Zeitzone
function tagNummer(datum = new Date(), zeitzone = 'Europe/Berlin') {
  const s = datum.toLocaleDateString('en-CA', { timeZone: zeitzone }); // JJJJ-MM-TT
  return Math.floor(Date.parse(`${s}T00:00:00Z`) / 86400000);
}

function versDesTages(datum, zeitzone) {
  const [s, von, bis] = MOTIVATION[tagNummer(datum, zeitzone) % MOTIVATION.length];
  return stelleText(s, von, bis);
}
function duaDesTages(datum, zeitzone) {
  return DUA_FOLGE[tagNummer(datum, zeitzone) % DUA_FOLGE.length];
}

module.exports = { MOTIVATION, BITTGEBETE, versDesTages, duaDesTages, stelleText, tagNummer };
