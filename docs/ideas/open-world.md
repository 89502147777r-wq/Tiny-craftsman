# Мир вместо площадки: глобус → страна → улица → участок (хозяин 2026-12-22: «Давай» — сначала улица, глобус потом)
Хозяин: «сделать мир в виде глобуса, нажимаешь на страну — приближается, как на картах, в итоге улица, покупаешь участок и там строишь,
вокруг уже дома готовые».

Моё мнение: сильная часть — улица с соседями и покупка участка; глобус — красивый вход, а не сам мир. Настоящий мир «как на картах» (любая
улица любой страны) — не делать: платные 3D-карты, память телефона, месяцы работы, а играют всё равно на одном участке.

Как сделать то же ощущение:
- глобус — отдельная лёгкая сцена, 5–6 точек; нажал — камера ныряет сквозь облака, под ними уже загружается улица (склейки не видно);
- места — под фоны, которые уже есть: Альпы, озеро, море, лес, луг, зимний парк;
- улица: 6–10 участков с ценой, купить один; соседние дома — наши же проекты, «запечённые» в одну лёгкую модель каждый (не разбираются);
- место меняет стройку: снег — уклон кровли, море — ветер и вода, склон — подпорные стены, холод — утеплитель.

Порядок: 1) улица из 4–5 готовых соседей вокруг нынешнего участка, без глобуса — замер кадров на телефоне хозяина; 2) выбор и покупка
участка; 3) глобус с 5–6 точками. Старые проекты открываются как есть.

## Уровни (хозяин 2026-12-22)
«В перспективе сделать это уровнями: открыта сначала только 1 локация, строить там нужно небольшой дом, на определённый бюджет».
Основа есть: режим «Бюджет» (`src/core/budget.js` — деньги, поддоны, цены). Нужно добавить: задание места (площадь, крыша, окна — что считать
готовым домом), проверку «дом сдан», остаток бюджета → оценка, открытие следующего места. Свободный режим остаётся.

## Соседние дома — кандидаты на выбор хозяину (`docs/ideas/street-houses.jpg`, все с Sketchfab)
| № | Модель | Автор | Граней | Лицензия | Ссылка |
|---|---|---|---|---|---|
| 1 | American House | AleixoAlonso | 41991 | CC Attribution | https://sketchfab.com/3d-models/798ffaeadacf4e08a2665785422fb45d |
| 2 | American Colonial house | Blueberry12 | 78716 | CC Attribution | https://sketchfab.com/3d-models/3e536217e25545448762004ec55f1786 |
| 3 | Suburban House | strielecki | 146846 | CC Attribution | https://sketchfab.com/3d-models/efcc220c62f641d29a1480e8b221c7b3 |
| 4 | Countryside Home in USA | deerdesign.vn | 26875 | CC Attribution | https://sketchfab.com/3d-models/6b456f3c136a462ba1b4147dde93df2a |
| 5 | Medium Midwestern House 1 | hamma085 | 1023 | CC Attribution | https://sketchfab.com/3d-models/0799389772d94ff5a2bafbf5e5c9176d |
| 6 | Large Midwestern House 1 | hamma085 | 983 | CC Attribution | https://sketchfab.com/3d-models/5e21e31a9f174dc2b167c5f1784558f3 |
| 7 | Small Midwestern House 1 | hamma085 | 505 | CC Attribution | https://sketchfab.com/3d-models/f6c731e992e141adb93bb8e1af9434cf |
| 8 | House: "May-Flower" (Design 371) | AleixoAlonso | 27240 | CC Attribution | https://sketchfab.com/3d-models/9784bb9cec634ccb911b889ef5cb1c57 |
| 9 | Brick Home | jimbogies | 10188 | CC Attribution | https://sketchfab.com/3d-models/da52ae1caf4f4b088529e1fb0d34fe6c |
| 10 | Small Brick House | jimbogies | 10272 | CC Attribution | https://sketchfab.com/3d-models/c9ef0a360eff405682015c8813eee41d |
| 11 | Country Home | jimbogies | 13472 | CC Attribution | https://sketchfab.com/3d-models/328df5999d704ffe9bfceb0e66fb540f |
| 12 | Duplex House | jimbogies | 19612 | CC Attribution | https://sketchfab.com/3d-models/9bce4b9490ce43b18900e2e99e8ebe66 |
