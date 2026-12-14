// Landing page languages. English lives in the HTML itself; this file adds Russian and German.
// Choice order: ?lang=, then the saved choice, then the browser language.
const LANGS = ['en', 'ru', 'de'];

const T = {
  ru: {
    title: 'Place2Mesh — опишите место, получите 3D',
    'nav.how': 'Как это работает',
    'nav.video': 'Видео',
    'hero.h1': 'Опишите место.<br />Получите 3D.',
    'hero.epigraph': 'Мебели здесь никогда не было. Потом кто-то набрал «кресло», очередь это заметила, и теперь у него есть габариты.',
    'hero.download': 'Скачать демо GLB',
    'demo.tag': 'Демосцена: 18 объектов, 109 частей, собрана в студии',
    'demo.fit': 'Сбросить вид',
    'demo.source': 'Исходник .sculta',
    'demo.open': 'Открыть свой GLB…',
    'demo.hint': 'Тяните — вращение · колесо — масштаб · щелчок — объект · сюда можно бросить .glb',
    'demo.drop': 'Отпустите .glb, чтобы посмотреть',
    'demo.badglb': 'Это не glTF',
    'demo.caption': 'Страница статическая, поэтому чата здесь нет, только результат. Читальный уголок собран в студии объект за объектом через очередь: дубовый пол со смещёнными стыками, окно со стеклом и подоконником, льняные шторы, батарея, кресло с подушками, журнальный столик с книгами и кружкой, стеллаж с 20 рядами книг, торшер-дуга, фикус с 28 листьями, картина, часы, корзина с пледами и спящий кот. Каждая часть Sculta — именованный узел в том самом GLB, который выгружает студия (~1 МБ); его показывает обычный three.js с <code>GLTFLoader</code>, поэтому по объектам можно щёлкать. Код сцены генерирует <a href="https://github.com/neo37/place2mesh-promo/blob/main/studio/site/demo/scene.mjs">site/demo/scene.mjs</a>.',
    'how.h2': 'Как это работает',
    'how.1': 'Вы описываете сцену в чате или вызываете <code>chat</code> по MCP.',
    'how.2': 'Планировщик (Claude Haiku 5.5) делит её на объекты с размерами и положением.',
    'how.3': 'Очередь строит их <b>по одному</b>. Для каждого модель пишет код Sculta-Pipe.',
    'how.4': 'Сервер считает его поверх сцены и проверяет геометрию. Ошибки уходят обратно модели, до 4 попыток.',
    'how.5': 'Сцена за миллисекунды пересобирается в GLB и сразу появляется во всех открытых окнах.',
    'video.h2': 'Персонажи и видео',
    'video.c1': '<h3>1 · Персонажи</h3><p>Любой GLB со скелетом и анимациями (Mixamo, Blender, Ready Player Me) или встроенный манекен с движениями Idle, Walk, Run, Wave, Sit и Dance.</p>',
    'video.c2': '<h3>2 · Сценарий</h3><p>Одна фраза для модели, автосценарий, который обходит мебель, или JSON вручную: действия во времени, проходы, повороты, движение камеры, слежение и склейки.</p>',
    'video.c3': '<h3>3 · Предпросмотр</h3><p>Плеер с перемоткой, кликабельными событиями и рамкой, которая показывает, что именно попадёт в кадр.</p>',
    'video.c4': '<h3>4 · Запись</h3><p>Покадрово с фиксированным шагом, кодирование WebCodecs в MP4/H.264 или WebM, от 720p до 1080p, вертикально или квадратом. Ролик сохраняется в сцене со ссылкой.</p>',
    'video.caption': 'Этот ролик вышел из студии как есть: встроенный манекен, автосценарий, 1280×720, 24 кадра в секунду. Запись заняла около 5 секунд.',
    'what.h2': 'Что вы получаете',
    'what.1': '<h3>Чат, который правит геометрию</h3><p>«Сделай диван зелёным и поставь к окну». Планировщик превращает это в точное изменение одного объекта, а очередь его применяет.</p>',
    'what.2': '<h3>✨ Улучшить сцену</h3><p>Одна кнопка проходит по всем объектам и добавляет детали: фаски, ножки, ручки, окантовки, разные материалы. Можно улучшить и один объект.</p>',
    'what.3': '<h3>Объекты, а не каша</h3><p>У каждого объекта свой код, история, откат, перегенерация и ручная правка. Щёлкните по модели во вьюере, чтобы выбрать объект.</p>',
    'what.4': '<h3>Свои модели</h3><p>Загрузите GLB, OBJ или STL кнопкой или перетаскиванием. Дальше двигайте, масштабируйте и перекрашивайте их из чата, как всё остальное.</p>',
    'what.5': '<h3>Выгрузка всего</h3><p>Вся сцена или любой объект в GLB для three.js, OBJ, STL, 3MF, STEP или исходник <code>.sculta</code>.</p>',
    'what.6': '<h3>Удалённый MCP</h3><p>Claude Code видит те же сцены, правит их, добавляет персонажей, пишет сценарии видео, рендерит PNG и скачивает файлы. Изменения сразу видны в браузере.</p>',
    'shots.h2': 'Скриншоты',
    'shots.caption': 'Интерфейс на русском. Геометрия интернациональна.',
    'mcp.h2': 'Подключить Claude Code',
    'mcp.th1': 'Инструмент',
    'mcp.th2': 'Что делает',
    'mcp.1': 'сцены, объекты, габариты, ошибки, код',
    'mcp.2': 'тот же режиссёр, что и в веб-чате',
    'mcp.3': 'генерация серверной моделью через очередь',
    'mcp.4': 'свой код Sculta, в ответ — ошибки сборки и замечания',
    'mcp.5': 'GLB / OBJ / STL из base64 или по ссылке',
    'mcp.6': 'подписанные ссылки на файлы и PNG-превью',
    'mcp.7': 'персонажи, сценарии видео, ссылки на записанные ролики',
    'mcp.8': 'остальное',
    'three.h2': 'Результат в three.js',
    'nav.access': 'Доступ',
    'nav.oss': 'Открытый код',
    'hero.lead': 'Опишите словами комнату, магазин или двор, и Place2Mesh соберёт из этого 3D-сцену для three.js: объект за объектом, с проверкой каждой детали. Потом добавьте персонажей и запишите видео прямо в браузере. Правьте сцену в чате, выгружайте в любой формат или работайте из Claude Code.',
    'hero.access': 'Получить доступ',
    'hero.watch': 'Смотреть видео',
    'video.lead': 'Добавьте в сцену персонажей со скелетом, опишите, что происходит, и запишите видео. Оно рендерится прямо в браузере, за секунды.',
    'what.7': '<h3>В браузере, и на телефоне тоже</h3><p>Ничего не нужно устанавливать. Студия работает на компьютере и на телефоне, а видео рендерится на устройстве самого пользователя.</p>',
    'what.8': '<h3>Сцену ничто не сломает</h3><p>Каждый объект собирается и проверяется отдельно. Неудачная попытка повторяется и не тянет за собой остальную сцену.</p>',
    'access.h2': 'Получить доступ',
    'access.p': 'Place2Mesh доступен по запросу. Мы подготовим студию для вас или вашей команды, поможем с первыми сценами и добавим ваших персонажей. Напишите, что хотите построить.',
    'access.btn': 'Написать нам',
    'mcp.p': 'Студия — это ещё и удалённый MCP-сервер: Claude Code и другие MCP-клиенты получают те же сцены и инструменты, что и веб-интерфейс, а каждое изменение сразу появляется в браузере.',
    'footer': 'Place2Mesh · <a href="mailto:hexneo36@gmail.com?subject=Place2Mesh">hexneo36@gmail.com</a><br />Код открыт: <a href="https://github.com/neo37/place2mesh-promo">github.com/neo37/place2mesh-promo</a> (GPL-3.0-or-later), построен на движке <a href="https://github.com/wrong-nebula/sculta">Sculta</a> от wrong-nebula.',
    'nav.ship': 'Звездолёт',
    'ship.h2': 'Звездолёт, собранный из текста',
    'ship.lead': 'Целый корабль в одной сцене Sculta: мостик со штурвальным пультом, зал совещаний, медотсек, каюты экипажа, столовая, ангар с шаттлом, реакторный зал и три маршевых двигателя. Крыши нет, поэтому камера облетает корпус и заглядывает в каждое помещение.',
    'ship.loading': 'Загружаем корабль…',
    'ship.play': 'Экскурсия',
    'ship.pause': 'Пауза',
    'ship.s.exterior': 'Снаружи',
    'ship.s.bridge': 'Мостик',
    'ship.s.briefing': 'Зал совещаний',
    'ship.s.medbay': 'Медотсек',
    'ship.s.corridor': 'Коридор',
    'ship.s.quarters': 'Каюты',
    'ship.s.mess': 'Столовая',
    'ship.s.hangar': 'Ангар',
    'ship.s.reactor': 'Реактор',
    'ship.s.engines': 'Двигатели',
    'ship.hint': 'Экскурсия идёт сама · тяните, чтобы осмотреться · щёлкните помещение, чтобы перелететь туда',
    'ship.caption': '174 именованные части, 56 м от носа до сопел, около 1 МБ GLB. Сцену пишет небольшой генератор <a href="https://github.com/neo37/place2mesh-promo/tree/main/studio/site/demo/starship">site/demo/starship</a>, а проверяет линтер Sculta: ни одна деталь не проходит сквозь другую. Космос, планета и луна — панорама, нарисованная в браузере; свечение — проход bloom в three.js.',
  },

  de: {
    title: 'Place2Mesh — beschreibe einen Ort, erhalte 3D',
    'nav.how': 'So funktioniert’s',
    'nav.video': 'Video',
    'hero.h1': 'Beschreibe einen Ort.<br />Erhalte 3D.',
    'hero.epigraph': 'Die Möbel waren nie da. Dann tippte jemand „Sessel“, eine Warteschlange bemerkte es, und jetzt hat er eine Bounding Box.',
    'hero.download': 'Demo-GLB herunterladen',
    'demo.tag': 'Demoszene: 18 Objekte, 109 Teile, im Studio gebaut',
    'demo.fit': 'Ansicht zurücksetzen',
    'demo.source': '.sculta-Quelltext',
    'demo.open': 'Eigenes GLB öffnen…',
    'demo.hint': 'Ziehen zum Drehen · Mausrad zum Zoomen · Objekt anklicken · .glb hier ablegen',
    'demo.drop': '.glb ablegen, um es anzusehen',
    'demo.badglb': 'Kein gültiges glTF',
    'demo.caption': 'Diese Seite ist statisch, also gibt es hier keinen Chat, nur das Ergebnis. Die Leseecke wurde im Studio Objekt für Objekt über die Warteschlange gebaut: Eichendielen mit versetzten Stößen, ein Fenster mit Glas und Fensterbank, Leinenvorhänge, ein Heizkörper, ein Sessel mit Kissen, ein Couchtisch mit Büchern und einer Tasse, ein Regal mit 20 Bücherreihen, eine Bogenlampe, eine Geigenfeige mit 28 Blättern, ein Bild, eine Uhr, ein Deckenkorb und eine schlafende Katze. Jedes Sculta-Teil ist ein benannter Knoten im selben GLB, das das Studio exportiert (~1 MB), dargestellt mit einfachem three.js und <code>GLTFLoader</code> — deshalb lässt es sich anklicken. Den Code erzeugt <a href="https://github.com/neo37/place2mesh-promo/blob/main/studio/site/demo/scene.mjs">site/demo/scene.mjs</a>.',
    'how.h2': 'So funktioniert’s',
    'how.1': 'Du beschreibst die Szene im Chat oder rufst <code>chat</code> über MCP auf.',
    'how.2': 'Ein Planer (Claude Haiku 5.5) zerlegt sie in Objekte mit Größe und Position.',
    'how.3': 'Die Warteschlange baut sie <b>eines nach dem anderen</b>. Für jedes schreibt das Modell Sculta-Pipe-Code.',
    'how.4': 'Der Server berechnet ihn auf der Szene und prüft die Geometrie. Fehler gehen zurück ans Modell, bis zu 4 Versuche.',
    'how.5': 'Die Szene wird in Millisekunden zu einem GLB neu gebaut und an jeden offenen Viewer geschickt.',
    'video.h2': 'Figuren und Video',
    'video.c1': '<h3>1 · Figuren</h3><p>Jedes GLB mit Skelett und Animationen (Mixamo, Blender, Ready Player Me) oder die eingebaute Gliederpuppe mit Idle, Walk, Run, Wave, Sit und Dance.</p>',
    'video.c2': '<h3>2 · Drehbuch</h3><p>Ein Satz für das Modell, ein automatisches Drehbuch, das um die Möbel herumgeht, oder JSON von Hand: Aktionen über die Zeit, Wege, Blickrichtungen, Kamerafahrten, Verfolgung und harte Schnitte.</p>',
    'video.c3': '<h3>3 · Vorschau</h3><p>Ein Player mit Zeitleiste, anklickbaren Ereignissen und einem Bildrahmen, der genau zeigt, was ins Bild kommt.</p>',
    'video.c4': '<h3>4 · Aufnahme</h3><p>Bild für Bild mit festem Zeitschritt, kodiert mit WebCodecs als MP4/H.264 oder WebM, 720p bis 1080p, hochkant oder quadratisch. Gespeichert in der Szene, mit Link.</p>',
    'video.caption': 'Dieser Clip kam unverändert aus dem Studio: eingebaute Gliederpuppe, automatisches Drehbuch, 1280×720 mit 24 Bildern pro Sekunde. Die Aufnahme dauerte etwa 5 Sekunden.',
    'what.h2': 'Was du bekommst',
    'what.1': '<h3>Ein Chat, der Geometrie bearbeitet</h3><p>„Mach das Sofa grün und stell es ans Fenster.“ Der Planer macht daraus eine genaue Änderung an einem Objekt, die Warteschlange führt sie aus.</p>',
    'what.2': '<h3>✨ Szene verbessern</h3><p>Ein Knopf geht nacheinander alle Objekte durch und ergänzt Details: Fasen, Beine, Griffe, Kanten, getrennte Materialien. Auch ein einzelnes Objekt lässt sich verbessern.</p>',
    'what.3': '<h3>Objekte statt Klumpen</h3><p>Jedes Objekt hat eigenen Code, Verlauf, Rückgängig, Neu erzeugen und Handbearbeitung. Ein Klick ins Modell wählt das Objekt aus.</p>',
    'what.4': '<h3>Eigene Modelle</h3><p>GLB, OBJ oder STL hochladen oder per Drag-and-drop ablegen. Danach im Chat verschieben, skalieren und umfärben wie alles andere.</p>',
    'what.5': '<h3>Alles exportieren</h3><p>Die ganze Szene oder jedes Objekt als GLB für three.js, OBJ, STL, 3MF, STEP oder als <code>.sculta</code>-Quelltext.</p>',
    'what.6': '<h3>MCP aus der Ferne</h3><p>Claude Code sieht dieselben Szenen, bearbeitet sie, fügt Figuren hinzu, schreibt Video-Drehbücher, rendert PNG-Vorschauen und lädt Exporte herunter. Änderungen erscheinen sofort im Browser.</p>',
    'shots.h2': 'Screenshots',
    'shots.caption': 'Die Oberfläche ist auf Russisch. Geometrie ist international.',
    'mcp.h2': 'Claude Code verbinden',
    'mcp.th1': 'Werkzeug',
    'mcp.th2': 'Was es tut',
    'mcp.1': 'Szenen, Objekte, Bounding Boxes, Fehler, Code',
    'mcp.2': 'derselbe Regisseur wie im Web-Chat',
    'mcp.3': 'Erzeugung durch das Server-Modell, über die Warteschlange',
    'mcp.4': 'eigenen Sculta-Code schreiben und Build-Fehler und Hinweise zurückbekommen',
    'mcp.5': 'GLB / OBJ / STL aus base64 oder per URL',
    'mcp.6': 'signierte Download-Links und PNG-Vorschauen',
    'mcp.7': 'Figuren, Video-Drehbücher, Links zu aufgenommenen Videos',
    'mcp.8': 'der Rest',
    'three.h2': 'Das Ergebnis in three.js',
    'nav.access': 'Zugang',
    'nav.oss': 'Open Source',
    'hero.lead': 'Beschreibe ein Zimmer, einen Laden oder einen Hof in Worten, und Place2Mesh baut daraus eine 3D-Szene für three.js, Objekt für Objekt, jedes Teil geprüft. Dann setze Figuren hinein und nimm direkt im Browser ein Video auf. Im Chat bearbeiten, in jedes Format exportieren oder aus Claude Code heraus arbeiten.',
    'hero.access': 'Zugang anfragen',
    'hero.watch': 'Video ansehen',
    'video.lead': 'Setze geriggte Figuren in die Szene, beschreibe, was passiert, und nimm ein Video auf. Es wird direkt im Browser gerendert, in Sekunden.',
    'what.7': '<h3>Im Browser, auch auf dem Handy</h3><p>Nichts zu installieren. Das Studio läuft am Rechner und auf dem Handy, Videos werden auf dem Gerät des Nutzers gerendert.</p>',
    'what.8': '<h3>Nichts bringt die Szene zu Fall</h3><p>Jedes Objekt wird einzeln gebaut und geprüft. Ein Fehlversuch wird wiederholt und reißt den Rest der Szene nicht mit.</p>',
    'access.h2': 'Zugang anfragen',
    'access.p': 'Place2Mesh gibt es auf Anfrage. Wir richten ein Studio für dich oder dein Team ein, helfen bei den ersten Szenen und binden eure eigenen Figuren ein. Schreib uns, was du bauen willst.',
    'access.btn': 'Schreib uns',
    'mcp.p': 'Das Studio ist auch ein MCP-Server: Claude Code und andere MCP-Clients bekommen dieselben Szenen und Werkzeuge wie die Weboberfläche, und jede Änderung erscheint sofort im Browser.',
    'footer': 'Place2Mesh · <a href="mailto:hexneo36@gmail.com?subject=Place2Mesh">hexneo36@gmail.com</a><br />Der Code ist offen: <a href="https://github.com/neo37/place2mesh-promo">github.com/neo37/place2mesh-promo</a> (GPL-3.0-or-later), gebaut auf der <a href="https://github.com/wrong-nebula/sculta">Sculta</a>-Engine von wrong-nebula.',
    'nav.ship': 'Raumschiff',
    'ship.h2': 'Ein Raumschiff, gebaut aus Text',
    'ship.lead': 'Ein ganzes Schiff in einer Sculta-Szene: eine Brücke mit Steuerpult, ein Besprechungsraum, eine Krankenstation, Mannschaftsquartiere, eine Messe, ein Hangar mit Shuttle, ein Reaktorraum und drei Haupttriebwerke. Das Dach ist weggeschnitten, also umfliegt die Kamera den Rumpf und taucht in jeden Raum ein.',
    'ship.loading': 'Schiff wird geladen…',
    'ship.play': 'Rundflug',
    'ship.pause': 'Pause',
    'ship.s.exterior': 'Außen',
    'ship.s.bridge': 'Brücke',
    'ship.s.briefing': 'Besprechungsraum',
    'ship.s.medbay': 'Krankenstation',
    'ship.s.corridor': 'Korridor',
    'ship.s.quarters': 'Quartiere',
    'ship.s.mess': 'Messe',
    'ship.s.hangar': 'Hangar',
    'ship.s.reactor': 'Reaktor',
    'ship.s.engines': 'Triebwerke',
    'ship.hint': 'Der Rundflug läuft von selbst · ziehen zum Umsehen · Raum anklicken, um hinzufliegen',
    'ship.caption': '174 benannte Teile, 56 m von der Nase bis zu den Düsen, rund 1 MB GLB. Die Szene schreibt ein kleiner Generator, <a href="https://github.com/neo37/place2mesh-promo/tree/main/studio/site/demo/starship">site/demo/starship</a>, geprüft vom Sculta-Lint: kein Teil durchdringt ein anderes. Weltraum, Planet und Mond sind ein im Browser gemaltes Panorama; das Leuchten ist ein Bloom-Pass in three.js.',
  },
};

const nodes = [...document.querySelectorAll('[data-i18n]')];
const english = new Map(nodes.map((n) => [n, n.innerHTML]));
const englishTitle = document.title;
const englishBadGlb = 'Not a valid glTF';

function pick() {
  const q = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(q)) return q;
  const saved = localStorage.getItem('lang');
  if (LANGS.includes(saved)) return saved;
  const nav = (navigator.languages || [navigator.language]).map((l) => String(l).slice(0, 2).toLowerCase());
  return nav.find((l) => LANGS.includes(l)) || 'en';
}

let current = 'en';
function apply(lang) {
  current = lang;
  const dict = T[lang] || {};
  for (const n of nodes) n.innerHTML = dict[n.dataset.i18n] ?? english.get(n);
  document.title = dict.title || englishTitle;
  document.documentElement.lang = lang;
  for (const b of document.querySelectorAll('[data-lang]')) b.classList.toggle('on', b.dataset.lang === lang);
  document.dispatchEvent(new Event('langchange'));
}
window.i18nText = (key) => (key === 'demo.badglb' ? T[current]?.[key] || englishBadGlb : T[current]?.[key]);

for (const b of document.querySelectorAll('[data-lang]')) {
  b.onclick = () => {
    localStorage.setItem('lang', b.dataset.lang);
    const u = new URL(location.href);
    u.searchParams.set('lang', b.dataset.lang);
    history.replaceState(null, '', u);
    apply(b.dataset.lang);
  };
}
apply(pick());
