# «Затопил свой подвал» — переделка хита по секундам, v1 (2026-12-25, ЖДЁТ «да» хозяина)
Источник — I (rMmG7s-IIMQ, @mildlyelsewhere, 14.11, 72 с, 50,8 млн на 25.12); сцены и 28 движений камеры по секундам — `docs/razbor-shorts/zhurnal.md`, раздел I. Склеек 0.
Копии на 25.12: испанская 27,4 млн (Arko Explica, 18.11), арабская 4,8 (16.12), индонезийская 4,0, польская 1,3, английская 1,16 (Francesco, 6 тыс. подписчиков, 16.12), португальские 0,71 и 0,35 (1 тыс. подписчиков, 21.12). Слабые есть: 70 тыс.
Берём факты, порядок, время сцен, движения камеры. Своё: слова (совпадений по 5 слов подряд — 0), Тини, сосед, дома, краски, шутки. Слов 202 (у них 222).
Названия: 1) Why He Flooded His Own Basement Before the Flood (Почему он затопил свой подвал до потопа) 2) His Neighbor Bought Three Pumps. He Bought a Hose. (Сосед купил три насоса. Он купил шланг.) 3) The Dry Basement Is the One That Collapses (Рушится как раз сухой подвал)
Правда: вода внутри выравнивает давление, стены рушатся гораздо реже (FEMA, Mitigation Basement Flooding 2008); не откачивать, пока вода снаружи не спала, и медленно (King County, FEMA). Наливать ЧИСТУЮ воду заранее — источник не найден, проверить до описания; в описании: не инструкция, звонить в местную службу.
Модели: новых не нужно (диван, кухня, грузовик, дом, шланг есть; насосы, мешки, банка — из своих деталей).

| Секунда | Голос | Перевод |
|---|---|---|
| 0,0 | The river is coming tomorrow, so he floods his own basement today. | Река придёт завтра, поэтому он топит свой подвал сегодня. |
| 4,0 | Everyone else is piling up sandbags, and he's filling his basement with a hose. | Все складывают мешки с песком, а он наливает подвал из шланга. |
| 8,0 | The neighbor has three pumps ready, and he laughs over the fence: "The flood's tomorrow, buddy. You're early!" | У соседа наготове три насоса, он смеётся через забор: «Потоп завтра, приятель. Рано начал!» |
| 14,0 | Easy! He takes the couch up, cuts the power, and lets the water climb to the last step. | Легко! Он уносит диван наверх, выключает электричество и наливает воду до последней ступеньки. |
| 19,0 | By evening, the neighbors are asking for swimming lessons. | К вечеру соседи просятся на уроки плавания. |
| 22,0 | Then the river spills over, and now two houses are standing in brown water. | Потом река разливается, и теперь в бурой воде стоят уже два дома. |
| 26,0 | The neighbor's pumps keep his basement dry, and he yells, "How's the swimming?" | Насосы держат подвал соседа сухим, и он кричит: «Как плавается?» |
| 31,0 | But that evening, a hairline crack runs across his wall. | Но вечером по его стене бежит тонкая трещина. |
| 35,0 | By midnight, a finger fits in it, and the wall is bulging in. | К полуночи в неё пролезает палец, а стену выгибает внутрь. |
| 39,0 | Soaked ground is heavy, and it's pressing on that wall like a loaded truck. | Мокрая земля тяжёлая и давит на стену, как гружёный грузовик. |
| 44,0 | Squeeze an empty can. | Сожми пустую банку. |
| 46,0 | It folds. Now try a full one. | Она сомнётся. А теперь попробуй полную. |
| 49,0 | The water inside pushes back, so his flooded walls barely feel a thing. | Вода внутри давит в ответ, и стены его залитого подвала почти ничего не чувствуют. |
| 55,0 | That's why flood guides say: don't pump it out until the river goes down. | Поэтому в памятках о наводнении пишут: не откачивай, пока река не уйдёт. |
| 60,0 | Seven days later, he lets his water out slowly, and the walls are still straight. | Через семь дней он медленно спускает воду, а стены всё такие же ровные. |
| 66,0 | The neighbor is still pumping. He's also looking for his kitchen. It's down there, too. | Сосед всё ещё качает. И ищет свою кухню. Она тоже там, внизу. |

## Образцовый кадр (2026-12-25, ждёт «да» хозяина)
Код: `src/shorts/flood/`, `FILM=flood`; новая картинка — `src/shorts/look.js` (`LK.draw()` вместо `renderer.render`): тени в стыках по глубине, дымка и лёгкая нерезкость вдали. Цвет готового кадра:
`eq=saturation=1.12:contrast=1.06:gamma=0.90,colorbalance=rm=0.02:bm=-0.02`. Замер: рябь 0,028 («Лошадь» с травой — 0,037 и 0,045, Серёга — 0,017–0,018), яркость 0,50 (0,23–0,41; 0,37–0,44), самые тёмные 5 % — 0,15 (0,03–0,10).
Скорость: 52 кадра в минуту на 3 потока (сцена пока простая). Осталось слабое: струя как палка, ели на том берегу редкие.
