# The four shops: models and places

DAHI, MAMAN MOMOS, BOOK ISLAND and GAYATRI stand beside the footpath north of the Cafeteria.

**Their places are estimates.** To move a shop, change its `x`, `z` and `yaw` in `packages/shared/src/shops.ts`. The model, its walls, the map label, fast travel and the bare ground under it all follow.

![Arriving by fast travel](play.webp)

| | Day | Night |
| --- | --- | --- |
| MAMAN MOMOS | ![](momos-day.webp) | ![](momos-night.webp) |
| DAHI | ![](dahi-day.webp) | ![](dahi-night.webp) |
| BOOK ISLAND | ![](books-day.webp) | ![](books-night.webp) |
| GAYATRI | ![](gayatri-day.webp) | ![](gayatri-night.webp) |

## The ice

On High the view is followed through each block, so the cloudy core sits inside clear edges. Balanced and Low use a plain pale block.

| High | Balanced | Low |
| --- | --- | --- |
| ![](ice-high.webp) | ![](ice-balanced.webp) | ![](ice-low.webp) |

## How it is made

- `assets/blender/shops.py` makes `shops.glb`: all four shops, a simple version of each for far away, the saw, lid, paper bag, shutters and one block of ice. Labels on goods are plain bands of colour.
- `assets/blender/keepers.py` makes `keepers.glb`: clothes for the shopkeepers on the student's skeleton. Their bodies are the guards'.
- `apps/web/src/shops/` draws them. Every sign and menu is one texture painted by the game.

## Cost

Looking at three of the shops, 1280 x 800, on this Mac. Measured twice each way.

| | Milliseconds with / without | Draw calls added | Triangles added |
| --- | --- | --- | --- |
| High | 7.6 / 7.5 | 25 | 67,000 |
| Balanced | 2.7 / 2.6 | 19 | 45,000 |
| Low | 2.0 / 1.8 | 19 | 45,000 |

Triangles include the shadow pass. Download: `shops.glb` 1,470 KB (limit 1,500) and `keepers.glb` 236 KB. No real phone was tested.

## References

`refs/shops/` does not exist, so these were read online. They are descriptions; no photo was copied.

- Ice sellers: [Tribune, Delhi's ice man](https://tribune.com.pk/story/1179115/ice-man-keeps-tradition-indias-blistering-heat?amp=1), [Rural India Online, Cuddalore's ice woman](https://ruralindiaonline.org/article/cuddalore-harbours-ice-woman), [The Delhi Walla, Mullaji the ice merchant](https://thedelhiwalla.blog/2023/07/10/city-landmark-mullaji-ice-merchant-mohalla-qabristan-chowk/)
- Momo stalls: [Al Jazeera, why Indians are mad for momos](https://www.aljazeera.com/features/2024/7/21/why-indians-are-mad-for-momos), [The Third Eye, Delhi's momo aunties](https://thethirdeyeportal.in/body/how-momo-aunties-changed-delhi/), [a steel momo cart for sale](https://www.aajjo.com/product/stainless-steel-momos-cart-in-jagatpur-a1-cart-hub)
- Campus Xerox shops: [Sri Aurobindo College photostat shop](https://www.aurobindo.du.ac.in/photostat-shop), [Institute of Home Economics photocopy shop](https://ihe.du.ac.in/infrastructure/student-support/photocopy/), [IIIT Delhi's tender for a stationery shop](https://www.iiitd.ac.in/sites/default/files/docs/tenders/2025/Tender%20for%20General%20Store%20Stationary%20Shop%2004%202025.pdf)
