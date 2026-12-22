/* Drawn example garments so the planner can be tried before any photos are added. */
(function () {
  'use strict';
  const P = {
    tee: '<path d="M70 40 L30 62 L14 104 L44 116 L54 96 L54 212 L146 212 L146 96 L156 116 L186 104 L170 62 L130 40 Q100 62 70 40Z"/>',
    long: '<path d="M70 34 L36 52 L14 190 L40 196 L56 108 L54 214 L146 214 L144 108 L160 196 L186 190 L164 52 L130 34 Q100 56 70 34Z"/>',
    open: '<path d="M70 34 L36 52 L14 190 L40 196 L56 108 L54 214 L146 214 L144 108 L160 196 L186 190 L164 52 L130 34 L100 62Z"/><path d="M100 62V214" class="l"/><path d="M70 34 L82 74 L100 62 L118 74 L130 34" class="l"/>',
    pants: '<path d="M60 20 H140 L156 226 H112 L100 84 L88 226 H44Z"/><path d="M60 34H140M100 34V84" class="l"/>',
    kurta: '<path d="M74 20 L42 36 L22 140 L46 146 L60 84 L52 230 H148 L140 84 L154 146 L178 140 L158 36 L126 20 Q100 38 74 20Z"/><path d="M100 32V96" class="l"/>',
    shoe: '<path d="M24 128 Q50 122 62 92 L96 98 Q116 126 164 134 Q182 140 180 160 H24Z"/><path d="M22 160H182V172H22Z" class="s"/><path d="M78 104l14 12M92 112l14 10" class="l"/>',
  };
  const S = [
    ['White tee', 'tshirt', 'tee', '#f1f1ee'], ['Black tee', 'tshirt', 'tee', '#1d1d20'], ['Maroon tee', 'tshirt', 'tee', '#6a1b2c'],
    ['Light blue shirt', 'shirt', 'open', '#a3c3e3'], ['White shirt', 'shirt', 'open', '#f4f4f2'], ['Olive polo', 'polo', 'tee', '#5d6238'],
    ['Grey sweater', 'sweater', 'long', '#85888c'], ['Mustard sweater', 'sweater', 'long', '#c8922a'], ['Cream kurta', 'kurta', 'kurta', '#efe6d0'],
    ['Dark jeans', 'jeans', 'pants', '#2f4668'], ['Beige chinos', 'chinos', 'pants', '#cbb58f'], ['Charcoal trousers', 'trousers', 'pants', '#3d4045'],
    ['Navy jacket', 'jacket', 'open', '#1d2747'], ['Tan coat', 'coat', 'open', '#b1824f'],
    ['White sneakers', 'sneakers', 'shoe', '#eeeeea'], ['Brown shoes', 'formalshoes', 'shoe', '#6b4630'],
  ];
  async function draw(shape, color) {
    const dark = Engine.colour(color).L < 30;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="720" viewBox="0 0 200 240"><style>path{fill:${color};stroke:${dark ? '#000' : '#0003'};stroke-width:1.5;stroke-linejoin:round}.l{fill:none;stroke:${dark ? '#fff5' : '#0005'}}.s{fill:#fff;stroke:#0004}</style>${P[shape]}</svg>`;
    const img = new Image();
    img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 600, height: 720 });
    c.getContext('2d').drawImage(img, 0, 0);
    return new Promise((r) => c.toBlob(r, 'image/png'));
  }
  window.Samples = async () => Promise.all(S.map(async ([name, type, shape, color], i) => ({
    id: 'sample-' + i, name, type, color, pattern: 'plain', photo: null, cut: await draw(shape, color), useCut: true, check: false, sample: true, added: i,
  })));
})();
