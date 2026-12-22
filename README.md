# Almirah

A weekly outfit planner that runs in the browser. Add photos of your clothes; it recognises each piece and plans seven outfits.

## Run it

    python3 -m http.server 8765 --bind 127.0.0.1

Then open http://localhost:8765. Always use the same address: the closet is stored by the browser per address.

## How it works

| File | Job |
| --- | --- |
| `vision.js` | Removes an even background (flood fill in Lab colour), finds the main colour (k-means), recognises type and pattern (CLIP, in the browser) |
| `labels.js` | Precomputed CLIP text vectors, made by `tools/labels.html` |
| `engine.js` | Scores outfits and plans the week |
| `app.js` | Interface and storage (IndexedDB) |
| `samples.js` | Drawn example clothes |

**Outfit score:** colour harmony 40%, occasion 30%, weather 20%, pattern 10%, less a penalty for clearly wrong pieces.

**Week plan:** beam search over the seven days followed by a refinement pass. Repeating a piece costs points, more on neighbouring days, and pairings from the last three weeks are discouraged.

**Laundry:** the engine follows every garment through its wears. With pickup on Tuesday and return on Saturday, a top worn on Monday is back on Saturday, but one worn on Tuesday waits for the next pickup. Never repeating anything unwashed takes 11 tops; for bottoms worn twice, about 9 (measured by simulation). Past days are kept as the record of what was worn.

**Best combinations:** ranks every top and bottom pairing (or one-piece) with its best shoes, layer and accessory. Pick pieces to build around, and save an outfit to a day.

**Trips:** the same planner runs over the trip's dates using only clothes that are clean on departure day. Each extra pair of shoes, layer or bottom costs points, which keeps the bag small. No laundry goes out while you are away, and trip clothes are kept free in the week plans before it.

Photos stay in the browser. The first photo triggers a one-time 89 MB model download (jsDelivr and Hugging Face), so that step needs internet.

## Tests

    node --test test/engine.test.js
