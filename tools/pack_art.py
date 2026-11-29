from pathlib import Path
import sys

from PIL import Image, ImageDraw


SPELLS = (
    "splinter", "hoarfrost", "wardlight", "sleetline", "lance", "hook",
    "whiteout", "mend", "auger", "avalanche", "snap", "hail",
)
ENEMIES = ("kite", "hound", "ram", "needle", "keeper", "whitehart")
PROPS = ("ward", "redraw", "wave", "tooth", "bead", "seal")


def save(image, path, limit):
    image.thumbnail(limit, Image.Resampling.LANCZOS)
    image.save(path, quality=89, method=6)


def chroma_sprite(image):
    sprite = image.convert("RGBA")
    pixels = sprite.load()
    for y in range(sprite.height):
        for x in range(sprite.width):
            r, g, b, _ = pixels[x, y]
            excess = g - max(r, b)
            alpha = max(0, min(255, round(255 * (105 - excess) / 85)))
            if alpha != 255:
                pixels[x, y] = (r, min(g, max(r, b) + 10), b, alpha)
    bounds = sprite.getbbox()
    sprite = sprite.crop(bounds)
    side = max(sprite.size) + 12
    padded = Image.new("RGBA", (side, side))
    padded.paste(sprite, ((side - sprite.width) // 2, (side - sprite.height) // 2))
    return padded


def main(sources, output):
    output.mkdir(parents=True, exist_ok=True)

    with Image.open(sources / "title.png") as image:
        save(image.convert("RGB"), output / "title.webp", (1650, 1000))

    with Image.open(sources / "arenas.png") as image:
        for index in range(6):
            x, y = index % 3 * 512, index // 3 * 512
            panel = image.crop((x + 2, y + 2, x + 510, y + 510)).convert("RGB")
            # The square source includes ground and sky for both camera crops.
            panel = panel.resize((753, 525), Image.Resampling.LANCZOS)
            save(panel, output / f"arena-{index}.webp", panel.size)
            foreground = panel.convert("RGBA")
            alpha = Image.new("L", panel.size, 0)
            mask = ImageDraw.Draw(alpha)
            for line in range(275, panel.height):
                opacity = min(255, round(255 * ((line - 275) / 140) ** 2))
                mask.line((0, line, panel.width, line), fill=opacity)
            foreground.putalpha(alpha)
            save(foreground, output / f"ground-{index}.webp", panel.size)

    with Image.open(sources / "spells.png") as image:
        rows = (0, 360, 687, image.height)
        for index, name in enumerate(SPELLS):
            x, row = index % 4 * 362, index // 4
            panel = image.crop((x + 2, rows[row] + 2, x + 360, rows[row + 1] - 2))
            save(panel.convert("RGB"), output / f"spell-{name}.webp", (360, 370))

    with Image.open(sources / "enemies.png") as image:
        bounds = (
            (0, 0, 505, 463), (516, 65, 1024, 440), (1030, 38, image.width, 443),
            (0, 501, 498, image.height), (501, 504, 1034, image.height),
            (1036, 470, image.width, image.height),
        )
        for name, crop in zip(ENEMIES, bounds):
            panel = image.crop(crop)
            save(chroma_sprite(panel), output / f"enemy-{name}.webp", (420, 420))

    with Image.open(sources / "props.png") as image:
        for index, name in enumerate(PROPS):
            x, y = index % 3 * 512, index // 3 * 512
            panel = image.crop((x, y, x + 512, y + 512))
            save(chroma_sprite(panel), output / f"prop-{name}.webp", (360, 360))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
