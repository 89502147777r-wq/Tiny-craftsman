# Ролики с озвучкой (вертикальные, 1080×1920)
1. Текст построчно → `scripts/voice/narrate.py` (read Ryan, затем timbre) → строки `01v.wav…`.
2. `voice-join.py <папка> <темп> '<паузы>' '<темп отдельных строк>'` — склейка (мышь: темп 1.3, первая строка 1.22, итого 3,3 слова/с).
3. whisper по словам → `src/shorts/<ролик>/voice.json` ({lines, words}); слова заменить на настоящий текст. Все события ролика считаются от слов.
3а. `check.mjs` — заходит ли герой, инструмент, животное в стену или пол, достаёт ли рука (мышь: под дверью и в гнезде показывает ложные касания — сжатие в шейдере). Обязательно до финального рендера.
4. `render.mjs sheet out.jpg 0,2.5,…` — пробные кадры; `DPR=0.75 … frames dir 0 1200 5` — черновик; потом `frames` тремя частями сразу (~45 мин на 40 с).
4а. До чистового — черновик всех кадров (`DPR=0.5 … frames`, 10 мин) и просмотр ВСЕХ кадров листами по 144 (хозяин 2026-12-23), затем по 1–2 кадра каждой сцены крупно. После частичной перерисовки сравнить стыки (`compare -metric PSNR`).
5. `mouse-mix.py voice.wav out.wav` — звук; ffmpeg: кадры + звук.
Голос (тембр хозяина) в репозиторий не класть.

Хозяину — лёгкий файл (у него слабый интернет, 2026-12-23): собирать из кадров `-preset slow -crf 26 -maxrate 4M -bufsize 8M`, звук aac 128k (71 с = 37 МБ вместо 74); совсем слабая связь — `-crf 29 -maxrate 3M -bufsize 6M` (27 МБ). Публикует хозяин сам, статистика — его скриншоты через 48 часов.

## «Программист строит дом» (`src/shorts/coder/`, 71 с)
Всё с `FILM=coder` (без него — мышь): `FILM=coder node scripts/shorts/render.mjs frames <папка> <от> <до> [шаг]`; части считаются только вперёд, стык частей не ставить
на 62,4–64,2 с (кладка рукой помнит прошлый блок). Проверка: `FILM=coder node scripts/shorts/check.mjs scripts/shorts/coder-clash.js`. Звук: `python3 scripts/shorts/coder-mix.py voice.wav out.wav`.
Цвет — цели в `docs/formula-svodnaya.md`, раздел «Цвет».

## Находки хозяина — проверять до отправки
- 2026-12-23 («на том же фоне, куда и переместился»): новое место — это другой фон целиком (закрытая комната, старого места не видно ни в одном кадре) и другая одежда. Проверка: в кадрах первого места нет ничего из второго.
- 2026-12-23 («копирует этажи после 2 блоков»): копировать и повторять можно только то, что зритель видел готовым. По каждой строке спрашивать: «откуда взялось то, что в кадре?»


## «Подпорная стена» (`src/shorts/wall/`, 72 с)
Всё с `FILM=wall`; звук: `scripts/shorts/wall-mix.py`. Рельеф — одна карта высот `groundF(t)` в film.js, разрез — плоскость `W.face` по ней же. Общие части новых роликов — `src/shorts/kit.js`.
Проверять до чистового (реалист и черновик 2026-12-23):
- герой не пропадает и не появляется в кадре: переходит, запрыгивает или меняется там, где его не видно; кадр 0 готов целиком;
- строка перечитана по тексту: распознавание показало, что голос прочёл старую версию строк 10 и 11;
- вода: течёт только вниз (высоты трубы от начала до конца), у лужи есть берега; вода в грунте — не аквариум, грунт виден;
- обвал: земля идёт после стены и поверх неё, не под ней; мебель стоит на земле, а не в воздухе;
- бетон: котлован → подготовка → арматура → щиты с двух сторон → заливка слоями → щиты сняты; дренаж: ткань → труба → щебень → ткань сверху → грунт.

## «Въезд» (`src/shorts/drive/`, 69 с)
Всё с `FILM=drive`; звук: `scripts/shorts/drive-mix.py`. Две плиты — один шейдер `conc`, состояние каждой — uniforms `H` (Тини) и `N` (сосед); мокрое и жижа — карта `MASK`, её красит точка падения струи (`maskPaint`). Разлом — `W.cells`, разрез — `W.face`, осколки режет своя плоскость `W.clip2`.

## Два бункера (`src/shorts/bunker/`, 66 с; `src/shorts/shelter/`, 74 с)
`FILM=bunker` и `FILM=shelter`. Общая площадка с ямой — `bunker/scene.js`: высота земли — функция `setGround(f)`, срез — плоскость `G.cut` (сплошной пласт земли едет до z = 0, нутро коробки, трубы, комнаты вырезает шейдер `G.kind` 1/2/3).
Звук: `scripts/shorts/bunkers-mix.py <bunker|shelter> voice.wav out.wav`. Цвет при сборке (shelter — `0.95:gamma=1.12`): `eq=saturation=0.85:gamma=1.22,colorbalance=rm=0.02:bm=-0.02` (площадка насыщеннее прежних, прежние 1.48/0.94 дают едкую зелень).
Новая озвучка сдвигает события: `ss(a, b, t)` с a > b молча даёт обратное (так в черновике шёл дождь с кадра 0) — проверять скриптом по словам.

## Before the final frames (the owner's findings, 2026-12-24)
- `python3 scripts/shorts/angles.py <film>` must say `ok`: no view longer than 5 s. The speed of the camera does not show a view that only slides nearer and further.
- Frame 0: is every thing in it already explained? A hole, a box, a crane may not be there before the words that bring them. The yard is whole, the action begins at once.
- A screen in the picture shows a moving broadcast rendered on the glass itself (`NEWS` in `src/shorts/bunker/film.js`), without the model's own brand.
- A whole draft first (`DPR=0.75`, about 35 min for two films), all its frames looked through, then the final one.
- Grades now: bunker `eq=saturation=0.88:gamma=1.18:contrast=1.08`, shelter `eq=saturation=0.88:gamma=1.10:contrast=1.14` (deeper shadows: the strong films have p10 0.16–0.25), both + `colorbalance=rm=0.02:bm=-0.02`.

## «Собачий дворец» (`src/shorts/dogs/`, 72 с)
Всё с `FILM=dogs`; звук: `scripts/shorts/dogs-mix.py voice.wav out.wav`; проверка: `check.mjs scripts/shorts/dogs-clash.js` (тремя частями сразу — меньше минуты).
Дворец и дом Тини — одна функция `house()` в двух масштабах, камеры `OM` и `OH` дают один и тот же вид. Тепло — uniforms `G.heat` (до 7 «печек»), шейдер красит стены. Собака — `dog.js`: шесть окрасов, поза лёжа костями.
Цвет: первый черновик был бледным (снег и стены почти белые, насыщенность 0,21). Снег в сцене — не светлее ~0x94a2b4, тогда он белый на вид. При сборке: `eq=saturation=1.35:contrast=1.04:gamma=0.94,colorbalance=rm=0.02:bm=-0.02`.
Голос: если Hugging Face отвечает 429, `tools/voice-setup.sh` сам докачивает недостающее; код выхода длинной команды не прятать за `| tail`.
`render.mjs frames` пропускает кадры, которые уже есть в папке: перед перерисовкой удалить их. На склейке бывает один кадр-вспышка (камера уже там, предметы ещё нет: кадры 326 и 999) — смотреть листы всех кадров, заменить соседним.
