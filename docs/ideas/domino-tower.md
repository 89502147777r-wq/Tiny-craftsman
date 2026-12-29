# «Башня и домино» (2026-12-29, «Давай» хозяина), 24-й ролик, `FILM=domino`
Образец хода: Akalis, «мелочь растёт до гигантского» (26 роликов от миллиона из 41 за 21 день). Домино с ростом 1,5: Zack D. Films 7,5 млн; Akalis 3,7 млн за 2 дня; Gravity Picks 2,45 млн за 7 дней при 1,15 тыс. подписчиков; мелкие симуляции 20–120 тыс. НАШЕ: причина (труба клонится на дом), стройка костей из бетона, Тини, ход «пропущенная кость».
## Голос (253 слова; главное — `src/shorts/domino/delivery.json`)
1. He's about to knock down a fifty-foot chimney with one toy domino.
2. It leans closer to his house every week, and the crew wants forty thousand dollars.
3. But every domino can knock over a bigger one, so he only needs thirteen.
4. Easy! He pushes the first one, and the fifth one just slides across the grass.
5. So he pours a slab of concrete, and now they've got something to grip.
6. But number ten is as tall as a door, and it weighs as much as a cow.
7. So he pours the rest flat on the ground, and a crane stands them up.
8. But if the chimney falls away from his house, it hits the neighbor's.
9. So he turns each one a little, until the whole line bends around the corner.
10. He's got twelve of them standing, when a cat jumps up on number one.
11. Four seconds later, he has to start all over.
12. But this time, he leaves one out of the middle, just in case.
13. Now the last one's taller than his house, and the whole street comes out to watch.
14. Easy! He pushes the little one, and they go down faster, and louder, and bigger.
15. And then it stops, because he forgot to put the middle one back.
16. So he runs in, stands it up, gives it a push, and runs for his life.
17. The last one hits, and the chimney goes down right between the two houses.
18. And now the crew wants forty thousand dollars to haul away his domino.
Петля: в кадре 0 игрушечная кость в руке на фоне трубы, в последнем кадре та же кость, трубы уже нет.
## 8.0
| Беда | Правда | Причина видна | Значение | Решение | Связь |
|---|---|---|---|---|---|
| Труба клонится на дом | старая труба, вал пыли и крошка | кадры 4–6 с: наклон растёт, сыплются куски | раздавит дом | свалить самому, 40 тысяч нет | начало |
| Пятая скользит | на траве низ уезжает | трава, кость едет стоя | цепь встала | бетонная плита | начало ряда |
| Десятую не поднять | рост 1,5 по высоте — 3,4 по весу | тянет, ноги едут | дальше никак | отлить лёжа, поставить краном | растут |
| Целит в дом соседа | падает по линии ряда | красная тень трубы на крыше | снесёт чужое | повернуть каждую понемногу | прямой ряд |
| Кошка | быт | прыгает на первую | всё заново | убрать одну из середины: так делают мастера домино | стоят готовые |
| Ряд встал | пропуск забыт | кость №7 стоит в кадре сбоку | публика смотрит | вставил, толкнул, бежит | пропуск |
Счёт: №1 — 5 см, каждая в 1,5 раза больше; №10 — 1,9 м (дверь), №13 — 6,5 м (выше дома). Источники: Whitehead 1983 (American Journal of Physics) и Стивен Моррис, ссылки — в конце.
Падение ряда в кадре — расчёт по энергии и моменту (`fall()` в `film.js`), сжатие времени в 1,5–1,75 раза.
Честно: труба «готова упасть», поэтому хватает удара; настоящую трубу валят подпилом у основания и с пустой зоной вокруг — оговорка в описании.

## Расчёт: свалит ли (2026-12-29, черновой, для 14 костей)
14 костей от 5 см, рост 1,5: последняя 9,73 м (32 фута), при толщине 1/8 высоты и ширине 1/2 — 138 т. Падая, отдаёт до 6,6 МДж; чтобы опрокинуть пустую кирпичную башню 15,2 м (сторона 4–6 м, стена 0,3–0,4 м, 135–272 т), нужно 0,3–1,5 МДж. Запас по энергии от 4 раз — оценка сверху: часть уйдёт в пролом стены. Двенадцатая — 4,3 м, выше гаража: верно.
Слабое место: 138 т поднять краном трудно (подъём за край — половина веса, это всё равно очень большой кран); кость сделать тоньше (1/12 высоты — 92 т, 4,4 МДж, запас от 2,9 раза).

## Тексты для выкладки
- Названия на выбор: «He's Knocking Down a Fifty-Foot Chimney With One Toy Domino» (Он валит пятнадцатиметровую трубу одной игрушечной костью домино) — совет; «The Wrecking Crew Wanted $40,000. He Bought One Domino.» (Бригада просила сорок тысяч. Он купил одну кость домино); «Thirteen Dominoes, One Leaning Chimney, and No Room for Mistakes» (Тринадцать костей, одна кривая труба и ни одной лишней ошибки).
- Описание: «A fifty-foot chimney is leaning over his house, and the wrecking crew wants forty thousand dollars. He has one toy domino. Each one can knock over a bigger one, so he only needs thirteen, some concrete and a crane. Then comes the grass, the neighbor's house, and a cat. Which one would you check twice?» (Пятнадцатиметровая труба клонится на его дом, а бригада просит сорок тысяч. У него одна игрушечная кость. Каждая может свалить ту, что больше, так что нужно всего тринадцать, бетон и кран. А потом — трава, дом соседа и кошка. Какую кость вы бы проверили дважды?)
- Оговорка: «The story is made up. The growing dominoes are real physics: each one can knock over the next, half again as big. Real chimneys come down only with a licensed crew and an empty zone around them. Don't try this.» (История выдумана. Растущие кости — настоящая физика: каждая валит следующую, в полтора раза больше. Настоящие трубы валит только бригада с допуском, и вокруг никого. Не повторяйте.)
- Авторы (CC BY): Tiny (hero), generated with image-to-3d.ai; cement truck — Coolguywhodosevehicles / andskibidi; THE CAT'S BODY — ippolitagalloeft; Generic passenger car pack — Comrade1280; Concrete bags and pallet — neverfollow81; Traffic Cones — NotAnotherApocalypticCo.; Skip Bin — JFN (Sketchfab, CC BY 4.0); sounds: Clearwavsound (CC BY 3.0), Artninja (CC BY 4.0), Freesound. Changes were made.
- Хэштеги: #domino #chainreaction #construction #physics #shorts
- Теги: domino effect, giant dominoes, chain reaction, domino chain, growing dominoes, chimney demolition, leaning chimney, concrete dominoes, how it works, physics, construction, crane, demolition, 3d animation, animated story
- Первый комментарий: How many dominoes would you need to knock down your own house? (Сколько костей понадобилось бы, чтобы свалить ваш дом?)
- Источники: L. A. Whitehead, «Domino “chain reaction”», American Journal of Physics 51 (1983), пересказ — futilitycloset.com/2022/03/02/the-bigger-they-are; smithsonianmag.com/smart-news/just-twenty-nine-dominoes-could-knock-down-the-empire-state-building-2232941/ (Стивен Моррис, 13 костей, каждая в 1,5 раза больше); physicsworld.com/a/how-many-dominoes-will-topple-a-cathedral-tower/ (предел роста).

## Круг реалиста (2026-12-29), внесено
Труба трогается от 0,22 рад/с и падает 3,1 с без растяжения; излом с щелью; крен вместе с подошвой, после удара не выпрямляется; вмятина и выбитые блоки; обломки не подпрыгивают, мелочь, пыль серо-бежевая по всей длине; неравномерное ускорение ряда (`clock()`); №10–11 стоят на дуге, №12 ставит кран, №7–9 кантуются с угла на угол; №5 едет 0,21 м; щебень и сетка под плитой; лоток едет вдоль края; сутки мелькают тенями (`lapse()`); №10 не заливают второй раз; петли для строп; щиты под краном; №13 садится мягко; трещины плиты; серо-бежевые блоки на растворе; низкая трава у первых костей.
Не внесено: рейка с людьми на плите, подставки под сетку, провисание строп, поры и грязь на костях, копоть, пыль на подрядчике, шов стены его дома.
Найдено при просмотре всех чистовых кадров и исправлено: №13 ложился за один кадр (70,8 с) — теперь опирается на трубу и опускается с ней (`L13`); кошка висела в прыжке 1,1 с — теперь 0,47 с.
