#!/usr/bin/env python3
"""Build the stand-alone HTML files for one degree, or for all of them.

Usage:
    python scripts/build.py degrees/uaa-bsce                  # one degree (no Program tab)
    python scripts/build.py degrees/uaa-bsce --program-tab    # its editor with the Program tab
    python scripts/build.py --all                             # every degree, plus the blank base editor

Each degree lives in its own folder under degrees/:

    program.json      names, rules, special rules, courses, catalog years and box positions
    charts/*.png      flow chart images, referenced by each catalog's "image" field
    directions.html   optional: the help text students see (otherwise the generic text)

A degree build writes two files to dist/:

    <SHORT>_DegreePlan_TEMPLATE_v<version>.html   blank plan for students/advisors
    <SHORT>_DegreePlan_EDITOR_v<version>.html     editor for the program owner

The standard build is the one for advisors: the program is fixed by program.json.
--program-tab adds the editor's Program tab plus the course import / remove-all tools.

degrees/_blank holds no courses and no charts. --all builds it as
Blank_DegreePlan_EDITOR_v<version>.html (an editor with the Program tab), the
starting point for setting up a new degree. Folders starting with "_" are not
degrees and are skipped by --all except for _blank.

Only the Python standard library is needed.
"""
import base64
import json
import mimetypes
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEGREES = ROOT / "degrees"
BLANK = DEGREES / "_blank"


def embed_images(data, folder):
    for key, cat in data.get("catalogs", {}).items():
        img = cat["image"]
        if img.startswith("data:"):
            continue
        path = (folder / img).resolve()
        if not path.exists():
            sys.exit(f"Catalog {key}: image not found: {path}")
        mime = mimetypes.guess_type(path.name)[0] or "image/png"
        cat["image"] = f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()
    return data


def page(css, js, data_json, editor, short, program_tab=False):
    if "</script" in js.lower() or "</style" in css.lower():
        sys.exit("src files must not contain a literal </script> or </style>")
    title = f"{short} Degree Plan Editor" if editor else f"{short} Degree Plan Template"
    return (
        '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<title>{title}</title><style id="dp-css">{css}</style></head><body>'
        f'<script type="application/json" id="dp-mode">{json.dumps({"editor": True, "programTab": True} if editor and program_tab else {"editor": editor})}</script>'
        f'<script type="application/json" id="dp-data">{data_json}</script>'
        f'<script id="dp-app">{js}</script></body></html>'
    )


def load_degree(folder):
    data = json.loads((folder / "program.json").read_text(encoding="utf-8"))
    dirs = folder / "directions.html"
    if dirs.exists():
        data["directionsDefault"] = dirs.read_text(encoding="utf-8").strip()
    return embed_images(data, folder)


def build(folder, program_tab=False, kinds=("TEMPLATE", "EDITOR"), short=None):
    data = load_degree(folder)
    css = (ROOT / "src" / "app.css").read_text(encoding="utf-8")
    js = (ROOT / "src" / "app.js").read_text(encoding="utf-8")
    data_json = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    short = short or re.sub(r"[^A-Za-z0-9_-]+", "", data.get("program", {}).get("short", "Degree")) or "Degree"
    version = data.get("toolVersion", "1.0")
    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    for kind in kinds:
        editor = kind == "EDITOR"
        f = out / f"{short}_DegreePlan_{kind}_v{version}.html"
        f.write_text(page(css, js, data_json, editor, short, program_tab), encoding="utf-8")
        note = " with Program tab" if editor and program_tab else ""
        print(f"wrote {f.relative_to(ROOT)}{note} ({f.stat().st_size / 1e6:.1f} MB)")


def main():
    args = sys.argv[1:]
    program_tab = "--program-tab" in args
    build_all = "--all" in args
    args = [a for a in args if a not in ("--program-tab", "--all")]
    if build_all:
        if args:
            sys.exit(__doc__)
        for folder in sorted(p for p in DEGREES.iterdir() if p.is_dir() and not p.name.startswith("_")):
            build(folder, program_tab)
        build(BLANK, program_tab=True, kinds=("EDITOR",), short="Blank")
        return
    if len(args) != 1 or args[0].startswith("-"):
        sys.exit(__doc__)
    folder = (ROOT / args[0]).resolve() if not pathlib.Path(args[0]).is_absolute() else pathlib.Path(args[0])
    if folder == BLANK.resolve():
        build(BLANK, program_tab=True, kinds=("EDITOR",), short="Blank")
    else:
        build(folder, program_tab)


if __name__ == "__main__":
    main()
