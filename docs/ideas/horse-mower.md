# «Лошадь вместо газонокосилки» — сценарий v1 (2026-12-24, одобрен хозяином 2026-12-24 вместе с моделями лошади и козы)
Завязку хозяин принял 2026-12-24. Голос — вариант 3 (`docs/roliki-peredacha.md`), текст — по `docs/formula-scenariya.md`.
Счёт: 215 слов, около 73 с + паузы между строками; 12,6 слова во фразе, коротких 18 %, первая фраза 21 слово, первая беда на 7,2 с.
Названия: 1) He Bought a Horse So He'd Never Mow Again (Он купил лошадь, чтобы больше никогда не косить) 2) His New Lawn Mower Ate the Whole Yard and the Barn (Его новая косилка съела весь двор и конюшню) 3) How a Horse Becomes a Lawn Mower (Как лошадь становится газонокосилкой)

## Голос
- If you're tired of mowing your lawn, just buy a horse, and technically, you have a mower that runs on grass.
- But this mower never shuts off, and in two weeks, she eats the whole lawn down to the dirt.
- You see, one horse needs about two acres of grass.
- Easy! He buys her a truckload of hay.
- But the grass was holding his yard together, so when it rains, a thousand pounds of horse stomps it into deep mud.
- So he digs out the mud, rolls out tough fabric, packs gravel on top, and builds her a little barn.
- Now the rain drains right through, and her feet stay dry.
- But there's nothing left to graze, so she gets bored, and starts eating the barn.
- Easy! Horses hate being alone, so he brings her a friend, a goat, and hangs up a net full of hay.
- Now the horse leaves the barn alone.
- But goats like bushes better than hay, so she climbs the bales, hops the fence, and eats the neighbor's roses.
- And the horse leans over the fence, and starts mowing his lawn.
- Congratulations! You built a horse barn, and you'll never mow your lawn again, because you don't have one.
- And the neighbor isn't even mad, because he hated mowing, too.

## Проверка 8.0
| Беда | Правда | Причина видна | Значение | Решение | Связь |
|---|---|---|---|---|---|
| Съела газон до земли | 2 акра на лошадь 450 кг (Univ. of Minnesota, Penn State); щиплет до самой почвы (Oregon State) | ест без остановки, зелёное пятно тает | кормить нечем | сено: так и кормят | начало |
| Двор стал болотом | голая земля + копыта + дождь (Minnesota, Penn State) | земля голая ДО дождя | лошадь стоит в грязи | снять грязь, геотекстиль, щебень от 15 см, навес: приём Penn State | травы нет, потому что съедена |
| Грызёт конюшню | теснота, скука, мало движения → грызут дерево (MSD Veterinary Manual) | стоит одна на щебне, щипать нечего | конюшню доедят | сетка с сеном и компания | травы нет, двор теперь щебень |
| Коза у соседа | козы предпочитают кусты и листья траве, до 80 % рациона; лазают через заборы (Merck) | коза отворачивается от сена, лезет на тюки | съедены чужие розы | сосед рад: лошадь стрижёт и его газон | из-за козы и тюков |

Слабые места: 1) что коза отучает грызть, наукой не доказано (Archives Animal Breeding, 2023: до них исследований не было); как компанию её советуют ветеринары (Covetrus). Поэтому рядом с козой — сетка с сеном.
2) «Две недели» — моя прикидка: газон около 1000 м², 15 кг сухой травы в день вместе с вытоптанным. 3) Разрешения на лошадь во дворе есть не везде, в ролике не говорим.
Поиск чужих роликов: YouTube API исчерпан, повторить после 08:00 UTC 25.12.

## Модели (с согласия хозяина; на вид только по превью)
Лошадь: «Horse», MAXDESIGN-3D, CC BY, 6d0f9c1ce82f41048a282b6c47a50684 (14,6 тыс., 1 анимация). Коза: «Goat», GerardoA400, CC BY, 5d7431517b634f4e9e8c0f3729cd9c59 (41,8 тыс., 1 анимация).
НЕ брать козу из Goat Simulator: вынута из чужой игры.

## Готов (2026-12-24, 72 с)
Код `src/shorts/horse/` (`FILM=horse`), звук `scripts/shorts/horse-mix.py`, проверка `check.mjs scripts/shorts/horse-clash.js` (четырьмя частями сразу). Тюки, розы, сетка, конюшня — из наших деталей, не готовые модели.
Реалист, один круг, 23 пункта: 22 исправлены (часть упрощённо: следы копыт крупнее настоящих — сетка земли 9 см, мокрая земля под тканью — тёмный фронт). Не сделано: заход ткани на стенку ямы и её шов внахлёст.
Блеяние и галоп — с OpenGameArt (Freesound из контейнера отвечает 403). Ржания с лицензией CC0/CC BY не нашёл: лошадь в ролике молчит, слышны жевание и копыта.

## Правка хозяина 2026-12-25 (версия 3, отдана)
Поза пасущейся лошади и козы — по его фото: морда у копыт (`GD` 1,28), голова почти отвесно (`DG`), шея ровная (`flat`), хвост вниз (`TAIL`); тело сдвинуто вперёд (`FWD`), кроме сцены у забора. Сценарий, звук, названия и теги прежние.

## Правки хозяина 2026-12-24 (версия 2)
- Начало: лошади в первом кадре нет. Тини косит, лошадь — в облачке его мыслей (`dream` в film.js); на слове «buy» — склейка: он ведёт купленную, на шее табличка SOLD («продано»).
- Шея лошади и козы выгибалась горбом: обратная кинематика гнула все позвонки поровну. Теперь (`Beast.reach`) шея наклоняется целиком от холки, передние ноги стоят на месте; лошадь у стойла, сетки и забора отодвинута на длину своей шеи, забор 0,90 м.

**2026-12-26: «Congratulations» хозяин вырезает сам в редакторе** (в mp4 v3 это 61,5–62,9 с; начало совпадает со сменой кадра). Не переделывать.

## Название и описание (к загрузке)
- Название: He Bought a Horse So He'd Never Mow Again (Он купил лошадь, чтобы больше никогда не косить). Запасные: His New Lawn Mower Ate the Whole Yard and the Barn (Его новая косилка съела весь двор и конюшню); How a Horse Becomes a Lawn Mower (Как лошадь становится газонокосилкой).
- Описание: He hated mowing, so he bought a mower that runs on grass. Two weeks later the lawn is gone, the yard is deep mud, and his horse is eating the barn. So he brings her a goat, and the goat finds the neighbor's roses. How does one horse end up mowing two yards?
- Хэштеги: #horse #lawncare #diy #backyard #shorts
- Теги: horse, horse instead of lawn mower, horse eating grass, how much land does a horse need, horse mud, mud management horses, geotextile fabric gravel, horse barn build, horse chewing wood, hay net, goat and horse, goat eating roses, lawn mowing, 3d animation, how it works
- 3D models, CC BY 4.0: "Tiny (hero)" generated with image-to-3d.ai, "Horse" by MAXDESIGN-3D, "Goat" by GerardoA400, "Lawn Mower" by sixpence, "LCT 3000 '95" by Daniel Zhabotinsky, "Garden Shovel" by ivankov.danila, "Wheelbarrow" by Alex (Sketchfab, modified).
- Sounds: CC BY 4.0: Goat bleat — leone (OpenGameArt); Shoveling — andersmmg; Shovel_hitting_dirt_1 — Glen_Dorner; rocks1 — mystiscool; Boards Fall 4 — AleXZavesa; HammerNailWood — mikaelfernstrom; Hammering Wood — JZProductions (Freesound). CC BY 3.0: Horse Gallop — Alan McKinney, AntumDeluge (OpenGameArt); Crickets — Clearwavsound (Freesound).

## v2 (2026-12-27): начало и конец по новым формулам. ВЫКЛАДЫВАТЬ С ЭТИМ ТЕКСТОМ
Кадр 0: косилка летит в контейнер, лошадь уже ест газон. «Congratulations» убрано.
- Название: **He Threw Out His Mower and Bought a Horse** (Он выбросил косилку и купил лошадь). Запас: «His New Mower Never Shuts Off» (Его новая косилка никогда не выключается).
- Описание: «She runs on grass, she never needs gas, and she never shuts off. That last part is the problem. Two weeks later he has no lawn, a yard full of mud, and a horse that's eating her own barn. So why isn't the neighbor mad?» (Она работает на траве, бензин ей не нужен, и она никогда не выключается. В последнем и беда. Через две недели у него нет газона, двор в грязи, а лошадь ест собственный сарай. Почему же сосед не злится?)
- Хэштеги, теги, авторы — выше, без изменений.
- Комментарий: Would you let her mow your lawn? (Ты бы пустил её косить свой газон?)
- Сделано 2026-12-27: картинка готова (62,3 с, −14,1 LUFS, 33 МБ), хозяину отдана на просмотр со СТАРЫМ голосом. Хозяин перезаписывает образец голоса — переложить тембр на то же чтение и собрать заново; заодно поднять яркость (0,355 при норме 0,40–0,50).
