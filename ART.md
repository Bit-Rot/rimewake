# Art provenance

All illustrated environments, enemies, spells, and objects in `public/art/` were generated for Rimewake with the built-in OpenAI image generation tool. The local Wildfrost cache supplied gameplay reference. Its artwork and implementation files were excluded from production assets.

| Source sheet | Prompt and subject order | Shipped assets |
|---|---|---|
| Title | Wide cinematic gouache of a craggy alpine valley beneath a turquoise aurora, with dark conifers at the edge, warm lanterns, and an open shadowed foreground for the live game title | `title.webp` |
| Arenas | Six equal gouache game environments in a 3×2 sheet, with indigo and aquamarine ice, amber lights, an open tactical foreground, and no lettering. Timber fortress, frozen fen, mining bell quarry, stone span, crown glacier, charm shrine | `arena-0.webp` through `arena-5.webp` and their `ground-*.webp` parallax plates |
| Enemies | Six full-body winter creatures facing left, with ice-blue and muted amber brushwork and a solid key background. Diving kite, low hound, armored ram, ice mantis, lantern keeper, antlered white elk | `enemy-*.webp` |
| Spells | Twelve square gouache paintings in a 4×3 atlas, with glacial blue and amber effects on deep indigo. Ice splinter, hoarfrost, ward barrier, sleet, ice lance, rime hook, whiteout, thaw light, drill, avalanche, fissure, twin hailstones | `spell-*.webp` |
| Props | Six painted winter relics on a solid key background. Encircled ward crystal, redraw bell, horned wave bell, wire-wrapped fang, snow medallion, bronze seal | `prop-*.webp` |

`tools/pack_art.py` packages the five original sheets from `out/sheets` into cropped, keyed WebP game textures using Pillow. The art is checked in so releases use the same assets.

Audio is synthesized in `src/audio.ts`. Cinzel, Barlow, and Three.js notices ship under `public/licenses`.
