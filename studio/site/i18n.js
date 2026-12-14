// Landing page languages. English lives in the HTML itself; this file adds Russian and German.
// Choice order: ?lang=, then the saved choice, then the browser language.
const LANGS = ['en', 'ru', 'de'];

const T = {
  ru: {
    title: 'Place2Mesh — опишите место, получите 3D',
    'nav.how': 'Как это работает',
    'nav.video': 'Видео',
    'nav.deploy': 'Установка',
    'hero.h1': 'Опишите место.<br />Получите 3D.',
    'hero.epigraph': 'Мебели здесь никогда не было. Потом кто-то набрал «кресло», очередь это заметила, и теперь у него есть габариты.',
    'hero.lead': 'Студия на своём сервере, которая превращает слова в сцены three.js и короткие видео. Недорогая модель планирует место, движок <a href="https://github.com/wrong-nebula/sculta">Sculta</a> строит его по одному объекту и проверяет каждую деталь, по комнате ходят персонажи со скелетом, а браузер снимает результат. Загружайте свои модели, выгружайте что угодно или управляйте всем из Claude Code по MCP.',
    'hero.run': 'Запустить на VDS',
    'hero.source': 'Исходный код',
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
    'video.lead': 'Добавьте в сцену персонажей со скелетом, опишите, что происходит, и запишите видео. Рендер идёт в браузере зрителя, поэтому серверу хватает самого малого.',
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
    'what.7': '<h3>Дёшево</h3><p>Claude Haiku 5.5 — $0,10 / $0,50 за миллион токенов. Движок — модуль WebAssembly на 0,8 МБ, весь сервис занимает около 120 МБ памяти.</p>',
    'what.8': '<h3>Трудно повесить</h3><p>Sculta работает в отдельном потоке с тайм-аутом, поэтому зациклившийся скрипт роняет один объект, а не весь сервер.</p>',
    'shots.h2': 'Скриншоты',
    'shots.caption': 'Интерфейс на русском. Геометрия интернациональна.',
    'deploy.h2': 'Установка на VDS',
    'deploy.p1': 'Хватит 1 vCPU и 1 ГБ памяти, видеокарта не нужна: видео рендерится в браузере. Нужны Docker и ключ Anthropic API.',
    'deploy.p2': 'Сцены, загрузки, персонажи, видео и сборки лежат в <code>./data</code>. Для резервной копии скопируйте эту папку.',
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
    footer: 'Place2Mesh живёт в <a href="https://github.com/neo37/place2mesh-promo">neo37/place2mesh-promo</a> и построен на движке <a href="https://github.com/wrong-nebula/sculta">Sculta</a> от wrong-nebula. GPL-3.0-or-later. three.js загружается с jsDelivr.',
  },

  de: {
    title: 'Place2Mesh — beschreibe einen Ort, erhalte 3D',
    'nav.how': 'So funktioniert’s',
    'nav.video': 'Video',
    'nav.deploy': 'Installation',
    'hero.h1': 'Beschreibe einen Ort.<br />Erhalte 3D.',
    'hero.epigraph': 'Die Möbel waren nie da. Dann tippte jemand „Sessel“, eine Warteschlange bemerkte es, und jetzt hat er eine Bounding Box.',
    'hero.lead': 'Ein selbst gehostetes Studio, das Worte in three.js-Szenen und kurze Videos verwandelt. Ein günstiges Modell plant den Ort, die <a href="https://github.com/wrong-nebula/sculta">Sculta</a>-Engine baut ihn Objekt für Objekt und prüft jedes Teil, geriggte Figuren laufen hindurch, und der Browser filmt das Ergebnis. Eigene Modelle hochladen, alles exportieren oder alles aus Claude Code über MCP steuern.',
    'hero.run': 'Auf einem VDS starten',
    'hero.source': 'Quellcode',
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
    'video.lead': 'Setze geriggte Figuren in die Szene, beschreibe, was passiert, und nimm ein Video auf. Gerendert wird im Browser des Zuschauers, der Server bleibt klein.',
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
    'what.7': '<h3>Günstig im Betrieb</h3><p>Claude Haiku 5.5 für $0,10 / $0,50 pro Million Tokens. Die Engine ist ein 0,8-MB-WebAssembly-Modul, der ganze Dienst braucht etwa 120 MB RAM.</p>',
    'what.8': '<h3>Schwer aufzuhängen</h3><p>Sculta läuft in einem Worker-Thread mit Zeitlimit: Ein entgleistes Skript lässt ein Objekt scheitern, nicht den ganzen Server.</p>',
    'shots.h2': 'Screenshots',
    'shots.caption': 'Die Oberfläche ist auf Russisch. Geometrie ist international.',
    'deploy.h2': 'Installation auf einem VDS',
    'deploy.p1': '1 vCPU und 1 GB RAM genügen, keine Grafikkarte: Videos werden im Browser gerendert. Du brauchst Docker und einen Anthropic-API-Schlüssel.',
    'deploy.p2': 'Szenen, Uploads, Figuren, Videos und Builds liegen in <code>./data</code>. Für ein Backup diesen Ordner kopieren.',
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
    footer: 'Place2Mesh lebt in <a href="https://github.com/neo37/place2mesh-promo">neo37/place2mesh-promo</a> und baut auf der <a href="https://github.com/wrong-nebula/sculta">Sculta</a>-Engine von wrong-nebula auf. GPL-3.0-or-later. three.js kommt von jsDelivr.',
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
