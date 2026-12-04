# Adapting the planner to your program

There are two ways to set the planner up for another degree. Most people should use the editor, which needs no code.

## Option A: in the editor (no code)

You need your program's flow chart as an image (PNG or JPG, ideally 1600 px wide or more) and your course list.

### 1. Open the blank editor

Open `dist/Blank_DegreePlan_EDITOR_v7.2.html` in Chrome or Edge. It has no courses and no flow charts, and it includes the Program tab. (To rebuild it: `python3 scripts/build.py --all`.) The tabs are at the bottom of the page.

### 2. Program tab: names and rules

![Program tab](screenshots/editor-program.png)

- **University, College, Form title, Degree:** these appear at the top of every plan and printout.
- **Short name**, for example `BSME`. It's used in the top bar and in file names (`BSME_DegreePlan_TEMPLATE_…`).
- **Requirement rules:**
  - **Group rule name**, **One group is called a**, **Students must pick:** for a "choose N of these groups" requirement, like "4 of 5 disciplines" in the example. If your program has none, leave the groups empty in step 4.
  - **Elective pool name** and **Elective code:** for example "Free electives" / `FE`. These label the elective slots on the chart.
  - **Departments for unlisted electives**, **Lowest level:** an upper-level course from these departments that isn't on the approved list still fills an elective slot, with a "check with your advisor" warning.

### 3. Courses tab: add your course list

1. Click **Import courses…** and paste one course per line: `number, name, credits, terms, on elective list`.

   ```
   ME A101, Intro to Mechanical Engineering, 3, F
   ME A202, Statics, 3, FSR
   ME A454, Robotics, 3, , yes
   ```

   *Terms* are the terms the course runs in: `F` (Fall), `S` (Spring) and `R` (Summer), in any combination (`FS`, `SR`, or words like `Spring Summer`). Blank means Fall and Spring. They drive the black "wrong semester" warning, so a course that doesn't run in the summer is flagged if a student puts it there. Commas or tabs both work, so you can paste straight from a spreadsheet. You can change the terms later with the Fall / Spring / Summer checkboxes.
2. Fill in **Prerequisites** for the courses you want checked: course numbers separated by commas (`ME 202, MATH 251`). A student who schedules the course without all of them in an earlier term sees it in black with an error. Leave out courses that may be taken in the same term.
3. Add **Equivalent course numbers** if courses have been renumbered (`ME A410 = ME A422`): the first number is the one on the chart, and older ones count for the same box.

Course numbers follow the pattern `DEPT A123`. Typing `DEPT 123` is converted automatically. Placeholder codes such as `SS1`, `HU1`, `FA` or `TE1` can be anything without a space.

### 4. Flowcharts tab: add your chart and place the boxes

1. **Step 1, Catalog year:** click **+ Add catalog year**. Enter a 4-digit code (`2627` for 2026–27), a label, and your chart image. The first year you add becomes the default.
2. **Step 2, groups:** set up your "pick N" groups, or remove all rows if you don't have one. Each row has a name and its course numbers, separated by commas.
3. **Step 3, boxes:** click **Draw new box** and drag a rectangle over each course box on your chart. In **Box settings**, type what fills it:

   | You type | Meaning |
   |---|---|
   | `MATH A251` | one course |
   | `CHEM A105 + CHEM A105L` | both belong in the box (it splits into two strips) |
   | `HU1 \| HU2` | either one |
   | `FA \| ART A160` | a placeholder code or a real course |

   For elective boxes, set **Type** to *Elective slot* and number them 1, 2, 3… in the order they should fill.
4. Use **Duplicate** for rows of similar boxes, the arrow keys to nudge (Shift for 10 px), and the search field to find a box again.

### 5. Directions and testing

- **Directions tab:** rewrite the student help text for your program, and check it with **Preview**.
- **Plan (student view) tab:** enter a realistic plan and check that every box colors in.

### 6. Save and share

- **Download editor file**, or Ctrl+S. Keep this file; it's your working copy.
- **Download template.** This is the file you give to students and advisors.

When a new catalog comes out, open your editor file, add the year (copying boxes from the previous year saves most of the work), and download both files again.

## Option B: from source

Each degree is a folder in `degrees/`:

```
degrees/your-program/
  program.json      names, rules, special rules, courses, catalog years, box positions
  charts/*.png      one flow chart per catalog year
  directions.html   optional: the student help text (otherwise the generic text is used)
```

1. Copy `degrees/_blank/` to `degrees/your-program/` (or copy `degrees/uaa-bsce/` to start from the example).
2. Add chart images to `charts/` and edit `program.json`. The format is described in [HOW-IT-WORKS.md](HOW-IT-WORKS.md#data-format). Box coordinates are in pixels of the chart image.
3. Build:

   ```bash
   python3 scripts/build.py degrees/your-program     # one degree
   python3 scripts/build.py --all                    # every degree, plus the blank editor
   ```

   Add `--program-tab` if you want to keep editing names and rules in the editor.

A practical mix: place the boxes in the editor, where you can see them, then bring the result back into the folder:

```bash
python3 scripts/import_editor.py ~/Downloads/YOUR_DegreePlan_EDITOR_v7.2_….html degrees/your-program          # shows what changed
python3 scripts/import_editor.py ~/Downloads/YOUR_DegreePlan_EDITOR_v7.2_….html degrees/your-program --write  # writes program.json and charts/
```

The same script brings in an editor file that the program owner edited and sent back.

## Rules only some degrees use

`program.json` can switch on extra rules under `specialRules`. They only run for the degrees that list them.

| Rule | What it does | Used by |
|---|---|---|
| `teSubstitution` | When a student is one group short, N electives (with enough credits) all in the same group replace the missing group course. Each elective needs its group in the course's `disc` field (the **Elective discipline** column on the Courses tab). | UAA BSCE (footnote 3) |

```jsonc
"specialRules": {
  "teSubstitution": { "label": "Footnote 3", "electives": 3, "credits": 9,
    "note": "Footnote 3 requires a GPA of 3.00 or higher before enrolling in the third technical elective. Confirm with your advisor." }
}
```

A new rule goes in `compute()` in `src/app.js`, behind a check for `SR().yourRule`, with a test in `tests/rules.test.js`.
