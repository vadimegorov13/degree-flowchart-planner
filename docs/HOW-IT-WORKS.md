# How it works

## One file, three roles

Every HTML file contains the same application. Small JSON blocks inside the file decide what it is:

| Block | Purpose |
|---|---|
| `<script id="dp-data" type="application/json">` | Program data: names, rules, courses, catalog years, chart images, box positions |
| `<script id="dp-mode" type="application/json">` | `{"editor": true}` turns on the editor tabs |
| `<script id="dp-plan" type="application/json">` | Present only in a saved plan: that student's plan |
| `<script id="dp-app">` | The application (`src/app.js`) |

- **Template:** data and app, with no plan.
- **Saved plan:** a template plus `dp-plan`. Opening it loads that plan.
- **Editor:** data and app with `editor: true`. It can export new templates and editors.

To save, the app rebuilds the page from those blocks plus its own source text, then downloads the result. A browser can't write over an open file, so every save is a new file.

## Rules engine

`compute()` in `src/app.js` runs on every change.

1. **Entries:** every course in the grid gets a term code (`F24`, `S25`, `R25` for summer) from the first Fall year. The status is `done` (X), `ip` (IP) or `planned`. A course placed in a term that isn't in its `terms` list (summer included) gets status `err` (shown black) and an error. So does a course whose `prereqs` aren't all in an earlier term: missing from the plan, in the same term, or later. An old or new number of a prerequisite counts.
2. **Normalization:** `CE 432`, `ce432` and `CE A432` all become `CE A432`. Old course numbers are mapped to their current equivalent.
3. **Duplicates:** if a course appears more than once, only the latest occurrence counts, and a warning is shown.
4. **Course boxes:** each box has a list of alternatives, and each alternative is a list of courses that must all be present (one strip each). The alternative with the most matched courses wins.
5. **Pick-N groups:** for each group, the earliest matched course counts. A second course in the same group goes to the elective pool. If more than N groups are covered, the latest-scheduled group goes to the pool. Those boxes get an elective tag.
6. **GER boxes:** each list in `gers` fills the boxes that name it, in term order (a box's `slot` is its fill order when a chart has several). A box takes a class on the list, or the list's code typed as a placeholder: `HU`, or the older `HU1`. A class that already covers a course box stays there. A class on two lists fills a box of each, and its credits count once. Classes beyond the boxes go on to the next steps. A course box with `gerCourse` (a GER course the chart names, such as WRTG A111) is covered in step 3 like any course box; it is then reported with the GER boxes as `gerCourses`, and counts once every course in the box is scheduled.
7. **Elective boxes:** the pool is made of overflow from step 5, courses on the elective list, placeholder codes `TE1` and `TE2`, and unlisted upper-level courses from the configured departments (with a warning). It is sorted by term and fills the elective boxes by fill order (`te`): box 1, then box 2, and so on. Anything left over is listed as extra. Elective boxes and GER boxes are ordered by the same rule: fill order first, then from the top of the chart down, then left to right.
8. **Special rules:** rules a degree switches on in `specialRules`. `teSubstitution` (UAA BSCE footnote 3): if the student is one group short and N electives with enough credits share a group (from overflow, or the group's `electives`), the first N−1 fill the elective boxes and the last replaces the missing group course.
9. **Not on chart:** remaining courses are listed in the summary.

Each warning has a `kind`, `error` (wrong term, missing prerequisite, unknown course), `warn` (duplicate, unapproved or extra elective) or `info` (a note), and usually `at`, the plan row it is about. Errors and warnings show in a callout above the summary; clicking one jumps to its row.

Tests for the rules engine are in `tests/rules.test.js`: run `node --test` from the repository root.

## Importing courses

The editor's **Import from a file** reads a CSV file, an Excel workbook or pasted rows, all inside the page:

- `readTable(bytes)` turns the file into sheets of text cells. A text file is decoded (UTF-8, UTF-16 or Windows-1252) and split by `parseDelimited()`. An `.xlsx` workbook is a zip of XML files; `readXlsx()` unpacks it with the browser's `DecompressionStream`, so no library is bundled. Old `.xls` files are refused with a message.
- `guessColumns(rows)` finds the header row and what each column holds; the person can change it.
- `planImport(rows, options)` checks every row against the course list and returns what importing would do, without doing it: `new`, `update`, `same` (already there, nothing to change), `dup` (repeated in the file) or `skip` (no course number), with notes on anything to look at. `options.omit` lists the rows the person unticked in the Check step; they keep their status and are marked `omit`.
- `applyImport(plan)` carries it out, leaving out the rows marked `omit`.

**Export to a file** goes the other way: `coursesCsv()` writes the whole course list as CSV (UTF-8 with a byte order mark, for Excel), with the column names of the course list and the terms in one cell, so `guessColumns()` maps every column when the file is imported again. Re-importing adds and changes but never removes (see `planImport`).

These functions do not touch the page, so the tests cover them. `tests/fixtures/` holds the two workbooks they read.

## Data format

`degrees/<program>/program.json` (plus `charts/` and an optional `directions.html`, which the build embeds as `directionsDefault`):

```jsonc
{
  "schema": 1,
  "toolVersion": "7.3",
  "updated": "2026-11-30",
  "program": {
    "university": "UNIVERSITY OF ALASKA ANCHORAGE",
    "college": "College of Engineering",
    "formTitle": "Civil Engineering - Degree Plan Form",
    "degree": "Bachelor of Science in Civil Engineering",
    "short": "BSCE"
  },
  "rules": {
    "groupLabel": "Disciplines", "groupItem": "discipline", "groupPick": 4,
    "electiveLabel": "Technical electives", "electiveShort": "TE",
    "electiveDepts": ["CE", "ES", "ESM", "AE", "ENGR"], "electiveMinLevel": 3,
    "gerLabel": "GER"                               // what the lists below are called
  },
  "specialRules": {                                 // optional, per degree
    "teSubstitution": { "label": "Footnote 3", "electives": 3, "credits": 9, "note": "…GPA of 3.00…" }
  },
  "defaultCatalog": "2627",
  "equivalents": [["CE A410", "CE A422"]],          // first = number on the chart
  "courses": {
    "CE A432": { "name": "Steel Design", "terms": ["F"], "credits": 3, "prereqs": ["CE A431"] },
    "CE A403": { "name": "Arctic Engineering", "terms": ["S", "R"], "credits": 3 },
    "CE A454": { "name": "Timber Design", "terms": ["F"], "credits": 3, "te": true },
    "PHIL A201": { "name": "Introduction to Philosophy", "terms": ["F", "S"], "credits": 3 }
  },
  "gers": [                                         // shared by every catalog year
    { "code": "HU", "name": "Humanities", "credits": 3, "courses": ["PHIL A201", "ENGL A121"] },
    { "code": "SS", "name": "Social Sciences", "credits": 3, "courses": ["PSY A111"] }
  ],
  "disciplines": [                                  // the pick-N groups, shared by every catalog year
    { "name": "Structural", "codes": ["CE A432", "CE A433"], "electives": ["CE A451", "CE A454"] }
  ],
  "catalogs": {
    "2627": {
      "label": "2026–2027",
      "startYear": 2026,                              // default first Fall
      "image": "charts/2627.jpg",                    // PNG or JPG, or a data: URL
      "width": 1221, "height": 1582,                // image size in pixels
      "boxes": [
        { "x": 450, "y": 240, "w": 56, "h": 40, "req": [["CE A150"]] },
        { "x": 300, "y": 250, "w": 70, "h": 50, "req": [["CHEM A105", "CHEM A105L"]], "gerCourse": true },
        { "x": 120, "y": 560, "w": 85, "h": 55, "req": [["MATH A251"], ["MATH A251F"]] },
        { "x": 230, "y": 840, "w": 80, "h": 55, "te": 1 },
        { "x": 120, "y": 640, "w": 85, "h": 55, "ger": "HU" },
        { "x": 120, "y": 720, "w": 85, "h": 55, "ger": "SS", "slot": 1 },
        { "x": 120, "y": 900, "w": 85, "h": 55, "ger": "SS", "slot": 2 }
      ]
    }
  },
  "directions": "<p>Optional custom help HTML…</p>"
}
```

- `terms` lists the terms a course runs in: `F` Fall, `S` Spring, `R` Summer. An empty list turns the check off. Files from before 7.2 used `offered` (`"F"`, `"S"` or `""` for Fall and Spring); they convert when opened.
- `prereqs` lists the courses that must be scheduled in an earlier term. Leave it out for no check.
- `te` puts a course on the elective list.
- `disciplines` are the groups of the pick-N rule (`rules.groupLabel` names them). `codes` are a group's main courses, which count for it; each needs a box on the charts. `electives` are the electives in the group, used by `teSubstitution`. A course is in a group by its number, so renaming a group changes nothing else. Files from before 7.3 kept the groups in each catalog year and an elective's group in the course's `disc`; they convert when opened (if the years differ, the newest year's groups are kept, and the editor says so).
- `req` is a list of alternatives, and each alternative is a list of courses that all belong in the box.
- A box with `te: n` is an elective box, and *n* is its fill order.
- `gers` holds the lists of classes that fill GER boxes. `code` is what students type; `credits` is what the plan counts while only the code is in it. Every class in `courses` also needs an entry in `courses` at the top level, for its name and credits.
- `gerCourse` on a course box marks a GER requirement that names its course (the purple boxes with a course number on the UAA charts). The requirement summary counts those boxes with the GER boxes.
- A box with `ger: "HU"` is filled by any class on the HU list. `slot` is its fill order, only needed when a chart has more than one box for the same list: the lowest gets the earliest class.
- A plan may hold the list's code alone, or the code and a number (`HU1`, `SS2`), as plans made before the lists did. Both mean a class that isn't chosen yet.
- `x`, `y`, `w` and `h` are pixels in the chart image. Covers are drawn as percentages, so they scale at any zoom.

## Plan format

A saved plan's `dp-plan` block (and the older `.json` plan files) look like this:

```json
{
  "kind": "degree-plan", "program": "BSCE", "schema": 1, "savedWith": "7.3", "savedAt": "2026-11-30T21:30:00Z",
  "plan": {
    "name": "Ben Example", "id": "30000002", "advisor": "S. Hamel", "date": "2026-11-04",
    "catalog": "2425", "startYear": 2024, "showCovers": true,
    "years": [
      { "hasSummer": false,
        "fall":   [ { "code": "MATH A251", "done": "X" } ],
        "spring": [ { "code": "MATH A252", "done": "IP" } ],
        "summer": [] }
    ]
  }
}
```

Plans saved before 7.2 have `"kind": "bsce-degree-plan"` and no `program`; they still open. Opening a plan from a different degree shows a warning.

**Open plan** accepts a saved `.html` plan or a `.json` file. It takes the plan out and uses the current file's course data, which is how an older plan moves onto a newer template.
