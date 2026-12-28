import { nextCopy } from '../src/shared/i18n/next';
import { commandLabels, featureCopy } from '../src/shared/i18n/features';
import faq from '../src/shared/i18n/playback-faq.json';
import audience from '../src/shared/i18n/audience-features.json';
import { polishCopy } from '../src/shared/i18n/polish';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { releaseLocales } from '../src/shared/i18n/release-copy';
import { LOCALES } from '../src/shared/i18n/core';
import config from '../config/release.json';
import { EXTENSION_VERSION } from '../src/shared/constants';
import { additionalLanguages, manifestLocale, regionalEnglish, chromeLocales } from '../src/shared/locale-registry';
const descriptions: Record<string, string> = {
  am: 'የClaude ንባብን ይቆጣጠሩ። ለአፍታ ያቁሙ፣ ወደ ኋላ ይመለሱ፣ ፍጥነቱንና የድምፅ መጠኑን ያስተካክሉ ወይም ድምፁን ያውርዱ።',
  bg: 'Слушайте отговорите на Claude. Спирайте на пауза, превъртайте, сменяйте скоростта и силата на звука и изтегляйте аудио.',
  da: 'Få Claude til at læse op. Sæt på pause, spol tilbage, juster hastighed og lydstyrke, og hent lyden som WAV eller WebM.',
  et: 'Kuula Claude’i vastuseid. Peata, keri tagasi, muuda kiirust ja helitugevust ning laadi heli alla WAV- või WebM-failina.',
  fil: 'Pakinggan ang mga sagot ni Claude. I-pause, i-rewind, baguhin ang bilis at lakas ng tunog, at i-download ang audio.',
  fi: 'Kuuntele Clauden vastauksia. Keskeytä, kelaa, säädä nopeutta ja äänenvoimakkuutta ja lataa ääni WAV- tai WebM-tiedostona.',
  gu: 'Claude ના જવાબો સાંભળો. થોભાવો, પાછળ જાઓ, ઝડપ અને અવાજ બદલો અને ઑડિયો ડાઉનલોડ કરો.',
  hr: 'Slušajte odgovore na Claudeu. Pauzirajte, premotajte, prilagodite brzinu i glasnoću te preuzmite zvučnu datoteku.',
  kn: 'Claude ಉತ್ತರಗಳನ್ನು ಆಲಿಸಿ. ವಿರಾಮ ನೀಡಿ, ಹಿಂದಕ್ಕೆ ಹೋಗಿ, ವೇಗ ಮತ್ತು ಧ್ವನಿಯ ಮಟ್ಟ ಬದಲಿಸಿ ಹಾಗೂ ಆಡಿಯೊ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ.',
  lt: 'Klausykitės „Claude“ atsakymų. Pristabdykite, atsukite, keiskite greitį ir garsumą ar atsisiųskite garso įrašą.',
  lv: 'Klausieties Claude atbildes. Pauzējiet, attiniet, mainiet ātrumu un skaļumu vai lejupielādējiet audioierakstu.',
  ml: 'Claude മറുപടികൾ കേൾക്കൂ. താൽക്കാലികമായി നിർത്താനും പിന്നോട്ട് പോകാനും വേഗവും ശബ്ദവും മാറ്റാനും ഓഡിയോ ഡൗൺലോഡ് ചെയ്യാനും കഴിയും.',
  ms: 'Dengar jawapan Claude. Jeda, undur, laraskan kelajuan dan kelantangan serta muat turun audio sebagai WAV atau WebM.',
  nl: 'Laat Claude antwoorden voorlezen. Pauzeer, spoel terug, pas de snelheid en het volume aan en download audio als WAV of WebM.',
  sk: 'Počúvajte odpovede Claude. Pozastavte čítanie, pretočte ho späť, zmeňte rýchlosť a hlasitosť alebo si stiahnite zvuk.',
  sl: 'Poslušajte odgovore v storitvi Claude. Ustavite branje, previjte nazaj, nastavite hitrost in glasnost ter prenesite posnetek.',
  sr: 'Слушајте одговоре у Claude-у. Паузирајте, премотајте уназад, промените брзину и јачину звука или преузмите снимак.',
  sw: 'Sikiliza majibu ya Claude. Sitisha, rudisha nyuma, badili kasi na kiwango cha sauti, na upakue sauti kama WAV au WebM.',
  'es-419': 'Escucha las respuestas de Claude. Pausa, retrocede, ajusta la velocidad y el volumen, y descarga el audio como WAV o WebM.',
  bn: 'Claude অডিও নিয়ন্ত্রণ: বিরতি, সিকিং, গতি, শব্দমাত্রা, ডাউনলোড ও শর্টকাট।',
  mr: 'Claude ऑडिओ नियंत्रणे: विराम, सीकिंग, वेग, आवाज, डाउनलोड व शॉर्टकट.',
  te: 'Claude ఆడియో: విరామం, సీకింగ్, వేగం, శబ్దం, డౌన్‌లోడ్, షార్ట్‌కట్‌లు.',
  ta: 'Claude ஒலி: இடைநிறுத்தம், நகர்த்தல், வேகம், ஒலியளவு, பதிவிறக்கம், குறுக்குவழிகள்.',
  ar: 'تحكم بصوت Claude: إيقاف مؤقت، تنقل، سرعة، مستوى الصوت، تنزيل واختصارات.',
  fa: 'کنترل صدای Claude: مکث، جابه‌جایی، سرعت، بلندی صدا، دانلود و میان‌برها.',
  he: 'בקרת שמע Claude: השהיה, דילוג, מהירות, עוצמת קול, הורדה וקיצורים.',
  en: 'Control Claude Read Aloud on claude.ai. Pause, rewind, adjust playback speed and volume, and download replies as WAV or WebM.',
  'zh-CN': 'Claude 朗读控件：暂停、跳转、调速、音量、音频下载和快捷键。',
  'zh-TW': 'Claude 朗讀控制項：暫停、跳轉、調速、音量、音訊下載和快速鍵。',
  vi: 'Điều khiển Đọc to của Claude: tạm dừng, tua, tốc độ, âm lượng, tải âm thanh và phím tắt.',
  th: 'ควบคุมการอ่านออกเสียง Claude: หยุดชั่วคราว เลื่อน ความเร็ว ระดับเสียง ดาวน์โหลด ปุ่มลัด',
  es: 'Controles de Leer en voz alta de Claude: pausa, avance, velocidad, volumen, descargas de audio y atajos.',
  'pt-BR': 'Controles de Ler em voz alta do Claude: pausa, avanço, velocidade, volume, downloads de áudio e atalhos.',
  'pt-PT': 'Controlos de Ler em voz alta do Claude: pausa, avanço, velocidade, volume, transferências de áudio e atalhos.',
  ru: 'Управление чтением вслух Claude: пауза, перемотка, скорость, громкость, скачивание аудио и сочетания клавиш.',
  hi: 'Claude Read Aloud के कंट्रोल: रोकें, आगे-पीछे जाएँ, गति और आवाज़ बदलें, ऑडियो डाउनलोड करें और शॉर्टकट इस्तेमाल करें।',
  fr: 'Contrôlez la lecture à voix haute de Claude : pause, avance, vitesse, volume, téléchargement audio et raccourcis.',
  de: 'Claude Vorlesen steuern: Pause, Spulen, Tempo, Lautstärke, Audio-Downloads, Tastenkürzel.',
  ja: 'Claudeの読み上げを操作：一時停止、シーク、速度、音量、音声ダウンロード、ショートカット。',
  ko: 'Claude 소리 내어 읽기 제어: 일시 정지, 탐색, 속도, 음량, 오디오 다운로드, 단축키.',
  id: 'Kontrol Baca dengan lantang Claude: jeda, geser, kecepatan, volume, unduh audio, pintasan.',
  it: 'Controlli di lettura ad alta voce Claude: pausa, avanzamento, velocità, volume, download audio e scorciatoie.',
  tr: 'Claude Sesli Oku kontrolleri: duraklatma, sarma, hız, ses düzeyi, ses indirme, kısayollar.',
};
const [englishTitle, ...englishParagraphs] = readFileSync('docs/STORE-LISTING-EN.txt', 'utf8').trim().split(/\r?\n\r?\n/);
let listings = '# Localized Chrome and Edge listing copy\n\nGenerated by `bun run scripts/build-store-copy.ts`. Verify store console updates separately. Apply v' + EXTENSION_VERSION + ' feature copy when that version is available in the corresponding store.\n\n';
const emitted = new Set<string>();
for (const locale of [...Object.keys(releaseLocales), ...regionalEnglish]) {
  const code = locale.startsWith('en-') ? 'en' : locale;
  const c = releaseLocales[code as keyof typeof releaseLocales];
  const browserLocale = manifestLocale(locale);
  if (!browserLocale) continue;
  if (emitted.has(browserLocale)) throw new Error("Duplicate locale " + browserLocale);
  emitted.add(browserLocale);
  const folder = `public/_locales/${browserLocale}`;
  const file = `${folder}/messages.json`;
  const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const t = LOCALES[code as keyof typeof LOCALES];
  const generated = `Claude: ${t.content.shortcutsPopover.playPause} · ${t.content.tooltips.speed} · ${t.content.tooltips.download}`;
  const description = descriptions[code] || audience[code as keyof typeof audience]?.summary || (generated.length <= 132 ? generated : `Claude: ${t.content.shortcutsPopover.playPause} · ${t.content.tooltips.download}`);
  if (!description || description.length > 132) throw new Error(`Invalid store summary: ${code}`);
  const newLocale = additionalLanguages.some(language => language.code === code);
  const title = code === 'en' ? englishTitle : (!newLocale && old.extensionName?.message) || 'Claude Audio Controls — ' + t.content.tooltips.readAloud;
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, JSON.stringify({ ...Object.fromEntries(Object.entries(commandLabels(code)).filter(([name]) => name !== 'toggle-floating-ui').map(([name, label]) => ['command_' + name.replaceAll('-', '_'), { message: label.replace('{s}', '↔') }])), extensionName: { message: title }, extensionDescription: { message: description }, extensionActionTitle: { message: 'Claude Audio Controls' }, visibilityCommand: { message: c.visibilityShortcut } }, null, 2) + '\n');
  const f = featureCopy(code), next = nextCopy(code);
  const site = config.siteUrl + (code === 'en' ? '' : code + '/');
  const questions = faq[code as keyof typeof faq];
  if (code === 'en' && title !== englishTitle) throw new Error('English store title differs from the manifest');
  const body = code === 'en' ? englishParagraphs.join('\n\n') : `${title}\n${description}\n\n${c.siteIntro}\n\n${f.layout}: ${polishCopy(code).layoutDescription}\n${f.notify}.\n\n${next.firstPlayHelp}\n\nClaude Code · ${next.previousReply} / ${next.nextReply}\n\n${t.content.tooltips.speed} 0.25×–4× (0.05×)\n\n${questions.stopQuestion}\n${questions.stopAnswer}\n\n${questions.autoplayQuestion}\n${questions.autoplayAnswer}\n\n${next.compactControls} · ${next.free}\n${questions.freeQuestion}\n${questions.freeMove}\n\n${questions.dictationQuestion}\n${next.dictationHelp}\n\n${c.hideHint}\n${c.idleOnly} / ${c.allUi}\n\n${c.visibilityShortcut}: Alt+Shift+Y (Windows/Linux) / Option ⌥+Shift ⇧+Y (macOS). ${c.customize}.\n${c.shortcutScope}\n\n${c.sourceFormat}\n\n${c.privacyBody}\n\n${c.feedbackPolicy}\n\n${c.independent}\n\n${c.website}: ${site}\n${c.help}: ${site}#help\n${c.privacy}: ${site}#privacy`;
  if (body.length < 250 || body.length > 10000 || body.includes('undefined')) throw new Error('Invalid listing for ' + code);
  listings += `## ${locale}\n\n### Title\n\n${title}\n\n### Summary\n\n${description}\n\n### Description\n\n${body}\n\n`;
}
for (const locale of chromeLocales) if (!emitted.has(locale)) throw new Error('Missing store locale ' + locale);
writeFileSync('docs/STORE-LISTINGS.md', listings.trimEnd() + '\n');
console.log(`Generated ${emitted.size} supported manifest catalogs and store listings; ${Object.keys(releaseLocales).length} UI locales.`);
