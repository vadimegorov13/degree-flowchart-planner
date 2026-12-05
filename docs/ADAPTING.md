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
  - **Group rule name**, **One group is called a**, **Students must pick:** for a "choose N of these groups" requirement, like "4 of 5 disciplines" in the example. If your program has none, leave the groups empty in step 5.
  - **Elective pool name** and **Elective code:** for example "Free electives" / `FE`. These label the elective slots on the chart.
  - **Departments for unlisted electives**, **Lowest level:** an upper-level course from these departments that isn't on the approved list still fills an elective slot, with a "check with your advisor" warning.
  - **General education name:** what your school calls the requirements a student fills from a list of classes (`GER`, `Gen ed`, `Core`). It names the lists in step 4.

### 3. Courses tab: add your course list

1. Click **Import from a file** and choose a CSV file or an Excel workbook (.xlsx) with one course on each row. You can also paste the rows.

   | Course | Title | Credits | Offered | On elective list |
   |---|---|---|---|---|
   | ME A101 | Intro to Mechanical Engineering | 3 | Fall | |
   | ME A202 | Statics | 3 | Fall, Spring, Summer | |
   | ME A454 | Robotics | 3 | | yes |

   The columns can be in any order and have any names. Above each column you choose what it holds: the course number (the only one needed), name, credits, terms, prerequisites, GER lists, on elective list. If your file keeps the subject and the number in two columns (`ME` and `101`), choose **Subject, if separate** for the first.

   *Terms* are the terms the course runs in: `Fall, Spring`, or the letters `F`, `S` and `R` (Summer) in any combination. A new course with no terms in the file gets the ones ticked under **Options**, Fall and Spring to start with. They drive the black "wrong semester" warning, so a course that doesn't run in the summer is flagged if a student puts it there.

   Before anything changes, the **Check** list shows each course in the file and what will happen to it: new courses, and courses that are already in the list (they are not added twice, and the row says where the file differs). A course repeated in the file is listed once, and rows without a course number are named above the list. Untick a course to leave it out of the import.
2. Fix up single courses in the table: the Fall / Spring / Summer checkboxes, **Prerequisites** (course numbers separated by commas, `ME 202, MATH 251`; a student who schedules the course without all of them in an earlier term sees it in black with an error, so leave out courses that may be taken in the same term), credits and names. **Add course** adds one course.
3. Add **Equivalent course numbers** if courses have been renumbered (`ME A410 = ME A422`): the first number is the one on the chart, and older ones count for the same box.

Course numbers follow the pattern `DEPT A123`. Typing `DEPT 123` is converted automatically. A placeholder code such as `TE1` can be anything without a space.

### 4. Courses tab, GER lists: classes students choose from a list

Use this for boxes on your chart that say "a Humanities class" instead of naming one course. Skip it if your chart has none. A general education box that names its course needs no list (see step 5). The lists are step B on the Courses tab, under the course list; click **GER lists** at the top of the tab to jump there.

1. Click **Add a GER list** and give it a short **code** made of letters (`HU`) and a **name** (Humanities). Students type the code in their plan. A **GER** column appears in the course list.
2. Put classes on the list. A list's classes are ordinary rows of the course list with the list's code in their GER cell, so any of these work:
   - **Import classes**, in the list's row: choose a file of the list's classes, as in step 3. Every course in it goes on the list; ones that are new are added to the course list too. To bring a list up to date later, import the new file and tick **Take the classes that are not in this file off the list**.
   - Type the code in a course's **GER** cell. Several codes are separated by commas: `HU, AKNS`.
   - Click **Show** in the list's row, then **Add course**: the new course goes on that list.
3. **Show** narrows the course list to one list, where you tick the terms each class runs in and fix names like for any course.

A class can be on more than one list; it then fills a box of each. The lists are shared by all catalog years.

### 5. Flowcharts tab: add your chart and place the boxes

1. **Step 1, Catalog year:** click **+ Add catalog year**. Enter a 4-digit code (`2627` for 2026–27), a label, and your chart image. The first year you add becomes the default.
2. **Step 2, groups:** set up your "pick N" groups, or remove all rows if you don't have one. Each row has a name and its course numbers, separated by commas.
3. **Step 3, boxes:** click **Draw new box** and drag a rectangle over each course box on your chart. In **Box settings**, type what fills it:

   | You type | Meaning |
   |---|---|
   | `MATH A251` | one course |
   | `CHEM A105 + CHEM A105L` | both belong in the box (it splits into two strips) |
   | `MATH A251 \| MATH A251F` | either one |

   For elective boxes, set **Type** to *Elective slot* and number them 1, 2, 3… in the order they should fill.

   For a box filled from a list, set **Type** to *GER box* and choose the list. If the chart has two boxes for the same list (two Social Science classes, say), make both GER boxes; **Fill order** decides which one gets the student's earlier class.

   For a box that names its course but counts as a general education requirement (the UAA charts draw `WRTG 111` in the GER color), keep **Type** as *Course box* and tick **This course is a GER course**. The student's GER summary counts it with the GER boxes.
4. Use **Duplicate** for rows of similar boxes, the arrow keys to nudge (Shift for 10 px), and the search field to find a box again.

### 6. Directions and testing

- **Directions tab:** rewrite the student help text for your program, and check it with **Preview**.
- **Plan (student view) tab:** enter a realistic plan and check that every box colors in. Type a list's code, such as `HU`, to check that its classes come up.

### 7. Save and share

- **Download editor file**, or Ctrl+S. Keep this file; it's your working copy.
- **Download template.** This is the file you give to students and advisors.

When a new catalog comes out, open your editor file, add the year (copying boxes from the previous year saves most of the work), and download both files again.

## Option B: from source

Each degree is a folder in `degrees/`:

```
degrees/your-program/
  program.json      names, rules, special rules, courses, GER lists, catalog years, box positions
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
