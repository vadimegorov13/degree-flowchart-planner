# Degree Flowchart Planner

A stand-alone, offline degree planner built around a program's own flow chart. Students type in their courses by semester, and the matching boxes on the flow chart color in: **green** for completed, **yellow** for in progress, **red** for planned, and **black** for a course placed in a term it isn't offered (summer included) or scheduled without its prerequisites first.

The whole tool is a single HTML file. It opens in any browser, needs no server, no login and no install, and keeps student data on the student's own computer. Saved plans are HTML files too, so a student can email their plan to an advisor, who double-clicks it to see the plan.

The example in this repo is the **Bachelor of Science in Civil Engineering (BSCE)** at the **University of Alaska Anchorage**, with flow charts for seven catalog years (2020–21 through 2026–27). It can be adapted to any program that has a flow chart. See [docs/ADAPTING.md](docs/ADAPTING.md).

![Plan view: the flow chart on the left, the semester plan on the right](docs/screenshots/plan.png)

## Try it

1. Download [`dist/BSCE_DegreePlan_TEMPLATE_v7.3.html`](dist/BSCE_DegreePlan_TEMPLATE_v7.3.html) and open it in Chrome, Edge, Firefox or Safari.
2. Click **Open plan** and choose one of the sample plans in [`examples/`](examples/). They are made-up students on different catalog years.
3. Change a course, then press **Ctrl+S** (or **⌘S**) to save your own copy.

## Features

**For students and advisors**
- A spreadsheet-style semester grid: course number, name, credits, Completed (X / IP) and term code. Names and credits fill in automatically, and `CE 432`, `ce432` and `CE A432` all work. A list under the cell suggests courses by number or name as you type.
- The program's real flow chart with a colored cover on each course box, positioned for each catalog year's layout.
- A **Colored boxes** switch, so students can read the course numbers while filling in, then switch it back on to check their work.
- Zoom (Ctrl/⌘ + scroll), drag to pan, Fit height, Fit width and Full screen. The chart and the plan scroll independently.
- Requirement rules:
  - **Pick N of M groups**, for example 4 of 5 disciplines. An extra group, or a second course in the same group, overflows into the elective pool.
  - **Elective boxes** filled in term order from an approved list. Each box shows which course fills it.
  - **General education (GER) lists.** A box such as Humanities is filled by any class on that list. Typing the list's code, `HU`, shows its classes; the code alone stands for a class that isn't chosen yet. A class on two lists fills a box of each. A box that names its course, such as WRTG A111, can be marked as a GER course, so the GER summary counts it too.
  - **Per-degree special rules.** The BSCE's footnote 3 lets three technical electives in one discipline replace a discipline course.
  - **Prerequisites.** A course needs each of its prerequisites in an earlier term. Pointing at a course name shows them.
  - Problems stand out in a callout above the summary: courses in a term they aren't offered (Fall, Spring or Summer), missing prerequisites, unknown courses, duplicates, unapproved electives and electives beyond the available boxes. Click one to jump to its row.
- Per-year summer terms, add and remove rows and years, and a Tab order that runs down each term.
- **Save plan** creates a new file every time (`Smith_2425_DegreePlan_2026-11-04_1430.html`), so earlier versions are always kept.
- A two-page printout: the whole flow chart on one page, the semester plan and requirement summary on the other.

![Zoomed chart](docs/screenshots/chart-zoom.png)

**For the program owner (editor file)**
- **Program:** university, college, form title, degree name, and the names and numbers used by the rules.
- **Flowcharts:**
  - Add catalog years from a chart image, copying boxes from an earlier year.
  - Drag and resize boxes, and search for them.
  - Set which courses fill each box. `A + B` means both belong in the box; `A | B` means either one. A box can also be an elective box, or a GER box that takes its classes from a list; when a chart has several of one kind, their fill order says which gets the student's earliest class. A course box can be ticked as a GER course.
- **Courses:** the course list, each course's prerequisites, Fall / Spring / Summer checkboxes for the terms each course runs in, the elective list, the disciplines (one list for every catalog year: each one's main courses and its electives, with a red border on any course number that can't count), and old-to-new course number equivalents.
  - **GER lists**, also on the Courses tab: one list for each general education requirement, shared by every catalog year. A list's classes are ordinary rows of the course list, marked in its GER column, so they have terms, credits and prerequisites like any course.
  - **Export to a file:** the whole course list as a CSV file that Excel opens, with the same columns as the course list, so Import from a file reads it back.
  - **Import from a file:** a CSV file, an Excel workbook (.xlsx) or pasted rows. Step 1 is the file and what each column holds. Step 2 is the options and the check: every course in the file is listed with what will happen to it before anything changes (new, changed, already there, with what differs). The counts are buttons that filter the list, and unticking a course leaves it out.
- **Directions:** a small word processor for the help pop-up students see.
- **Manual:** step-by-step instructions inside the file.
- **Download template** produces the blank file you hand out. **Download editor file** saves your working copy.

![Editor: boxes on the flow chart, with search](docs/screenshots/editor-boxes.png)

| Printed chart | Printed plan |
|---|---|
| ![](docs/screenshots/print-chart.png) | ![](docs/screenshots/print-plan.png) |

## How it fits together

```
Editor file (program owner)
   │  Download template
   ▼
Template (blank)  ── student fills in, Save plan ──▶  Smith_..._DegreePlan_<date>.html
                                                         │  emailed to advisor
                                                         ▼
                                       advisor opens, edits, Save plan ──▶ new dated file
```

A browser can't overwrite the HTML file it has open, so every save creates a new file. That gives you version history for free.

## Repository layout

| Path | What it is |
|---|---|
| `src/app.js`, `src/app.css` | The whole application: rules engine, plan grid, chart, editor |
| `degrees/<id>/` | One folder per degree: `program.json` (names, rules, special rules, courses, GER lists, equivalents, catalog years, box positions), `charts/*.png` and an optional `directions.html` |
| `degrees/uaa-bsce/` | The UAA BSCE |
| `degrees/_blank/` | No courses and no charts: builds the blank editor for setting up a new degree |
| `scripts/build.py` | Builds the HTML files from `src/` and a degree folder (standard library Python only) |
| `scripts/import_editor.py` | Brings an edited editor file back into its degree folder |
| `tests/` | Tests for the rules engine and the course import (`node --test`) |
| `dist/` | Prebuilt template and editor for each degree, plus the blank editor |
| `examples/` | Sample plans (fictional students) |
| `docs/` | [Adapting it to your program](docs/ADAPTING.md), [how it works](docs/HOW-IT-WORKS.md), screenshots |

## Build from source

```bash
python3 scripts/build.py --all
# wrote dist/BSCE_DegreePlan_TEMPLATE_v7.3.html
# wrote dist/BSCE_DegreePlan_EDITOR_v7.3.html
# wrote dist/Blank_DegreePlan_EDITOR_v7.3.html with Program tab
```

`python3 scripts/build.py degrees/uaa-bsce` builds just one degree.

This standard build is the one to hand to advisors. The program is fixed by `program.json` (UAA BSCE), and the editor has no Program tab. To adapt the tool to a different program, build an editor that has the Program tab and the course import / remove-all tools:

```bash
python3 scripts/build.py degrees/uaa-bsce --program-tab
```

When the program owner edits courses or boxes in their editor and sends the file back, bring the changes into the folder before the next build:

```bash
python3 scripts/import_editor.py ~/Downloads/BSCE_DegreePlan_EDITOR_v7.3_….html degrees/uaa-bsce           # shows the differences
python3 scripts/import_editor.py ~/Downloads/BSCE_DegreePlan_EDITOR_v7.3_….html degrees/uaa-bsce --write   # writes them
```

An editor keeps its build type when it saves new files. There are no dependencies and no bundler. Edit `src/app.js` or `src/app.css`, rebuild, and open the file in a browser.

## Privacy

Nothing is sent over the network. The page loads no external scripts, fonts or images. A student's name and ID live only in the plan files they choose to save. While someone works in a blank template, the browser keeps a backup copy in its local storage on that computer, and it is cleared once the plan is saved to a file.

## Limitations

- Terms are Fall, Spring and Summer. Quarter systems aren't supported.
- Prerequisites are checked only where the program owner has entered them, and only as "in an earlier term". Corequisites, "one of these" prerequisites, grade minimums and GPA aren't checked. The flow chart shows them, and the advisor confirms them. Rules that depend on GPA (like the BSCE's footnote 3) show a note instead.
- Some mail systems flag `.html` attachments. Zip the file or share it from a drive if that happens.
- Each file is about 2–3 MB because the chart images are embedded.

## Credits

Based on an Excel "live flow chart" used for advising and the Intro to Civil Engineering class in the Department of Civil Engineering at the University of Alaska Anchorage. Built by Vadim Egorov with help from Claude (Anthropic).

## License

The code (`src/`, `scripts/`) is released under the [MIT License](LICENSE).

The University of Alaska Anchorage name, flow chart images and course information in `degrees/uaa-bsce/` belong to the University of Alaska Anchorage and are included only as an example. Replace them with your own program's material when you adapt the tool.
