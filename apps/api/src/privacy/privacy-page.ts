import type { PrivacyOperator } from '@amin/contracts';

/**
 * What the page may load: nothing but its own inline style — no script, no picture, no font, no
 * frame, no form, nothing from another address.
 */
export const PRIVACY_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** The edition of the text: changed with the text. */
export const PRIVACY_EDITION = '2026-11-10';

/** What the page says that is not fixed: the agency's details, the days files are kept. */
export interface PrivacyFacts {
  operator: PrivacyOperator;
  /** `storage.attachmentDays`: 0 — the files are kept as the conversation is. */
  attachmentDays: number;
}

const ESCAPED: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** A text an administrator typed, safe inside HTML. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPED[char] ?? char);
}

/** `1 день`, `3 дня`, `11 дней`, `365 дней`. */
function russianDays(days: number): string {
  const tens = days % 100;
  const ones = days % 10;
  if (ones === 1 && tens !== 11) return `${days} день`;
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `${days} дня`;
  return `${days} дней`;
}

const STYLE = `
:root { color-scheme: light dark; }
body { margin: 0; font: 16px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
nav { font-size: 15px; }
h1 { font-size: 26px; line-height: 1.25; margin: 32px 0 12px; }
h2 { font-size: 19px; margin: 24px 0 8px; }
ul { padding-left: 22px; }
li { margin: 4px 0; }
section + section { border-top: 1px solid #8884; margin-top: 40px; }
.edition { color: #888; font-size: 14px; }
`;

function russian({ operator, attachmentDays }: PrivacyFacts): string {
  const name = operator.name === '' ? 'Турфирма' : escapeHtml(operator.name);
  const address = operator.address === '' ? '' : `, ${escapeHtml(operator.address)}`;
  const contact =
    operator.contact === '' ? 'напишите в этот чат WhatsApp' : escapeHtml(operator.contact);
  const files =
    attachmentDays > 0
      ? `${russianDays(attachmentDays)} после получения, затем удаляются; сами сообщения остаются`
      : 'так же, как переписка';
  return `<section id="ru" lang="ru">
<h1>Политика конфиденциальности</h1>
<p>${name} отвечает клиентам в WhatsApp вместе с ассистентом на основе искусственного интеллекта (AI) — он подбирает туры и отвечает на вопросы, а менеджеры турфирмы ведут заявки. Здесь написано, какие ваши данные мы получаем, зачем, кому их передаём, сколько храним и как их удалить.</p>
<h2>Кто обрабатывает данные</h2>
<p><strong>${name}</strong>${address}. Вопросы о данных: ${contact}.</p>
<h2>Какие данные</h2>
<ul>
<li>номер телефона WhatsApp, имя и фото профиля WhatsApp;</li>
<li>имя, которое вы назвали, или имя, под которым вас записал менеджер;</li>
<li>переписка: сообщения, голосовые, фото, документы и другие файлы, которые вы прислали, а также расшифровки голосовых и описания фото, которые делает система;</li>
<li>условия подбора тура (направление, даты, число туристов) и данные заявки: имя, телефон, выбранный тур и его цена;</li>
<li>заметки менеджеров о работе с вами, метки и откуда вы о нас узнали.</li>
</ul>
<h2>Зачем</h2>
<p>Чтобы подобрать тур, ответить на ваши вопросы, оформить заявку и связаться с вами по ней. Данные не продаются и не используются для рекламы.</p>
<h2>Кому передаются</h2>
<ul>
<li>OpenAI (США) — сервис AI, который пишет ответы, расшифровывает голосовые и описывает фото. Он получает текст переписки, голосовые и фото. По условиям OpenAI для API эти данные не используются для обучения моделей и хранятся у OpenAI до 30 дней для контроля злоупотреблений.</li>
<li>Туроператоры — при поиске тура получают только условия подбора, без вашего имени и номера. При бронировании менеджер передаёт туроператору данные туристов, нужные для брони.</li>
<li>WhatsApp доставляет сообщения по своим правилам.</li>
</ul>
<p>Сервер платформы находится в Германии.</p>
<h2>Сколько хранятся</h2>
<ul>
<li>переписка и данные клиента — пока вы не попросите их удалить;</li>
<li>файлы (голосовые, фото, документы) с расшифровками и описаниями — ${files};</li>
<li>резервные копии зашифрованы и хранятся на сервере и во внешнем хранилище в ЕС: удалённые данные исчезают из копий не позже чем через 60 дней;</li>
<li>учёт заявок (тур, цена, статус) остаётся и после удаления данных — без имени и телефона.</li>
</ul>
<h2>Как удалить данные</h2>
<p>Напишите в этот чат «удалите мои данные»${operator.contact === '' ? '' : ' или обратитесь по контакту выше'}. Администратор турфирмы удалит переписку, файлы, расшифровки, описания, ваше имя и номер, а также заметки и метки менеджеров. После удаления остаётся только общая отметка, откуда вы о нас узнали, без связи с вашим именем и номером. Переписка остаётся в самом WhatsApp — у вас и на телефоне турфирмы, как в любом чате WhatsApp, а также в копии WhatsApp на сервере платформы, которая работает как подключённое устройство этого телефона.</p>
<h2>Согласие</h2>
<p>В первом ответе ассистент сообщает, что данные используются для подбора тура, и даёт ссылку на эту страницу. Продолжая переписку, вы соглашаетесь на обработку данных по этой политике. Если вы не согласны, не продолжайте переписку и попросите удалить данные.</p>
<p class="edition">Редакция от 10 ноября 2026 года.</p>
</section>`;
}

function kyrgyz({ operator, attachmentDays }: PrivacyFacts): string {
  const name = operator.name === '' ? 'Турфирма' : escapeHtml(operator.name);
  const address = operator.address === '' ? '' : `, ${escapeHtml(operator.address)}`;
  const contact =
    operator.contact === '' ? 'ушул WhatsApp чатына жазыңыз' : escapeHtml(operator.contact);
  const files =
    attachmentDays > 0
      ? `алынгандан кийин ${attachmentDays} күн сакталат, андан соң өчүрүлөт; билдирүүлөрдүн өзү калат`
      : 'кат алышуу сыяктуу эле';
  return `<section id="ky" lang="ky">
<h1>Купуялуулук саясаты</h1>
<p>${name} WhatsApp'та кардарларга жасалма интеллектке (AI) негизделген жардамчы менен бирге жооп берет — ал тур тандап, суроолорго жооп берет, ал эми турфирманын менеджерлери өтүнмөлөрдү жүргүзөт. Бул жерде сиздин кандай маалыматтарыңызды алабыз, эмне үчүн, кимге беребиз, канча убакыт сактайбыз жана аларды кантип өчүрүүгө болору жазылган.</p>
<h2>Маалыматтарды ким иштетет</h2>
<p><strong>${name}</strong>${address}. Маалыматтар боюнча суроолор: ${contact}.</p>
<h2>Кандай маалыматтар</h2>
<ul>
<li>WhatsApp телефон номери, WhatsApp профилиндеги аты жана сүрөтү;</li>
<li>сиз айткан атыңыз же менеджер сизди жазып алган ат;</li>
<li>кат алышуу: сиз жөнөткөн билдирүүлөр, үн билдирүүлөр, сүрөттөр, документтер жана башка файлдар, ошондой эле система жасаган үн билдирүүлөрдүн тексти жана сүрөттөрдүн сүрөттөмөсү;</li>
<li>тур тандоонун шарттары (багыт, даталар, туристтердин саны) жана өтүнмөнүн маалыматтары: аты, телефону, тандалган тур жана анын баасы;</li>
<li>сиз менен иштөө боюнча менеджерлердин эскертмелери, белгилер жана биз жөнүндө кайдан билгениңиз.</li>
</ul>
<h2>Эмне үчүн</h2>
<p>Тур тандап берүү, суроолоруңузга жооп берүү, өтүнмө тариздөө жана ал боюнча сиз менен байланышуу үчүн. Маалыматтар сатылбайт жана жарнама үчүн колдонулбайт.</p>
<h2>Кимге берилет</h2>
<ul>
<li>OpenAI (АКШ) — жоопторду жазган, үн билдирүүлөрдү текстке которгон жана сүрөттөрдү сүрөттөгөн AI кызматы. Ал кат алышуунун текстин, үн билдирүүлөрдү жана сүрөттөрдү алат. OpenAI'дын API шарттары боюнча бул маалыматтар моделдерди үйрөтүүгө колдонулбайт жана кыянаттыктарды көзөмөлдөө үчүн OpenAI'да 30 күнгө чейин сакталат.</li>
<li>Туроператорлор — тур издөөдө тандоонун шарттарын гана алышат, атыңыз жана номериңиз берилбейт. Брондоодо менеджер туроператорго брондоо үчүн керектүү туристтердин маалыматтарын берет.</li>
<li>WhatsApp билдирүүлөрдү өз эрежелери боюнча жеткирет.</li>
</ul>
<p>Платформанын сервери Германияда жайгашкан.</p>
<h2>Канча убакыт сакталат</h2>
<ul>
<li>кат алышуу жана кардардын маалыматтары — сиз өчүрүүнү сурамайынча;</li>
<li>файлдар (үн билдирүүлөр, сүрөттөр, документтер) тексти жана сүрөттөмөсү менен — ${files};</li>
<li>камдык көчүрмөлөр шифрленген жана серверде жана ЕБдеги тышкы сактагычта сакталат: өчүрүлгөн маалыматтар көчүрмөлөрдөн 60 күндөн кечиктирилбей жоголот;</li>
<li>өтүнмөлөрдүн эсеби (тур, баа, абалы) маалыматтар өчүрүлгөндөн кийин да калат — атыңыз жана телефонуңуз жок.</li>
</ul>
<h2>Маалыматтарды кантип өчүрүү керек</h2>
<p>Ушул чатка «маалыматтарымды өчүрүңүз» деп жазыңыз${operator.contact === '' ? '' : ' же жогорудагы байланыш аркылуу кайрылыңыз'}. Турфирманын администратору кат алышууну, файлдарды, тексттерди, сүрөттөмөлөрдү, атыңызды жана номериңизди, ошондой эле менеджерлердин эскертмелерин жана белгилерин өчүрөт. Өчүрүлгөндөн кийин биз жөнүндө кайдан билгениңиз тууралуу жалпы белги гана калат, ал атыңыз жана номериңиз менен байланышпайт. Кат алышуу WhatsApp'тын өзүндө — сизде жана турфирманын телефонунда — каалаган WhatsApp чаты сыяктуу калат, ошондой эле ушул телефондун туташкан түзмөгү катары иштеген платформанын сервериндеги WhatsApp көчүрмөсүндө калат.</p>
<h2>Макулдук</h2>
<p>Биринчи жоопто жардамчы маалыматтар тур тандоо үчүн колдонуларын айтып, ушул баракчага шилтеме берет. Кат алышууну улантуу менен сиз маалыматтарыңыздын ушул саясат боюнча иштетилишине макулдук бересиз. Макул болбосоңуз, кат алышууну улантпаңыз жана маалыматтарыңызды өчүрүүнү сураныңыз.</p>
<p class="edition">2026-жылдын 10-ноябрындагы редакция.</p>
</section>`;
}

/**
 * The page of the privacy policy (spec, section 13; the map of stage 6, section 3), Russian then
 * Kyrgyz: who processes the data, which, what for, who gets them (OpenAI, the tour operators,
 * WhatsApp), where the server is, how long they are kept (the files by `storage.attachmentDays`,
 * the backups up to 60 days: 14 daily snapshots, the weekly prune, the hidden versions of the outside storage), how to have them erased, the consent. Everything it says is a fact of the
 * system; the agency's details come from the settings, escaped. A draft for the owner's lawyer (the
 * map, question 7): no legal fact the system does not know is written here.
 */
export function renderPrivacyPage(facts: PrivacyFacts): string {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Политика конфиденциальности · Купуялуулук саясаты</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<nav><a href="#ru">Русский</a> · <a href="#ky">Кыргызча</a></nav>
${russian(facts)}
${kyrgyz(facts)}
</main>
</body>
</html>
`;
}
