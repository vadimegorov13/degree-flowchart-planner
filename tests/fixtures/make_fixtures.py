#!/usr/bin/env python3
"""Rebuilds the spreadsheet files the import tests read. Run from the repo root: python3 tests/fixtures/make_fixtures.py

humanities.xlsx is written by openpyxl (pip install openpyxl), so it has the shape of a real workbook:
shared strings, numbers stored as numbers, two sheets. handmade.xlsx is put together by hand to cover what
other programs write: text stored in the cell, text in several runs, tags with a prefix, cells without a
position, a file stored without compression.
"""
import pathlib
import zipfile

HERE = pathlib.Path(__file__).resolve().parent


def humanities():
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Humanities"
    ws.append(["Course", "Title", "Credits", "Offered"])
    ws.append(["PHIL A201", "Introduction to Philosophy", 3, "Fall, Spring"])
    ws.append(["ENGL A121", "Introduction to Literature", 3, "Fall, Spring, Summer"])
    ws.append(["HIST A101", "Western Civilization I & II", 3, None])
    ws.append([])
    ws.append(["MUS A121", "Music Appreciation", 3, "Spring"])
    wb.create_sheet("Notes").append(["Updated for 2026"])
    wb.save(HERE / "humanities.xlsx")


def handmade():
    ns = 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    files = {
        "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
        "xl/workbook.xml": f'<?xml version="1.0"?><x:workbook {ns}><x:sheets><x:sheet name="List &amp; more" sheetId="7" r:id="rId3"/></x:sheets></x:workbook>',
        "xl/_rels/workbook.xml.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                      '<Relationship Id="rId1" Type="x/styles" Target="styles.xml"/>'
                                      '<Relationship Id="rId3" Type="x/worksheet" Target="/xl/worksheets/data.xml"/></Relationships>',
        "xl/sharedStrings.xml": f'<?xml version="1.0"?><x:sst {ns}><x:si><x:t>Subject</x:t></x:si>'
                                '<x:si><x:r><x:rPr><x:b/></x:rPr><x:t xml:space="preserve">Intro to </x:t></x:r><x:r><x:t>Logic</x:t></x:r><x:rPh><x:t>ignored</x:t></x:rPh></x:si>'
                                '<x:si/></x:sst>',
        "xl/worksheets/data.xml": f'<?xml version="1.0"?><x:worksheet {ns}><x:cols><x:col min="1" max="1"/></x:cols><x:sheetData>'
                                  '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="inlineStr"><x:is><x:t>Number</x:t></x:is></x:c>'
                                  '<x:c r="C1" t="str"><x:f>"Ti"&amp;"tle"</x:f><x:v>Title</x:v></x:c><x:c r="E1" t="inlineStr"><x:is><x:t>Elective</x:t></x:is></x:c></x:row>'
                                  '<x:row r="3"><x:c t="inlineStr"><x:is><x:t>PHIL</x:t></x:is></x:c><x:c><x:v>101</x:v></x:c><x:c t="s"><x:v>1</x:v></x:c>'
                                  '<x:c t="s"><x:v>2</x:v></x:c><x:c t="b"><x:v>1</x:v></x:c></x:row>'
                                  '<x:row r="4"><x:c r="A4" t="inlineStr"><x:is><x:t>BIOL</x:t></x:is></x:c><x:c r="B4"><x:v>102.0</x:v></x:c>'
                                  '<x:c r="C4" t="inlineStr"><x:is><x:t>Tom &amp; Jerry&#39;s Biology_x000A_Lab</x:t></x:is></x:c><x:c r="D4" s="2"/></x:row>'
                                  '</x:sheetData></x:worksheet>',
    }
    with zipfile.ZipFile(HERE / "handmade.xlsx", "w") as z:
        for name, text in files.items():
            # One file is stored as it is, the rest are compressed: a reader has to handle both.
            z.writestr(name, text, compress_type=zipfile.ZIP_STORED if name == "xl/workbook.xml" else zipfile.ZIP_DEFLATED)


if __name__ == "__main__":
    humanities()
    handmade()
    print("wrote", ", ".join(p.name for p in sorted(HERE.glob("*.xlsx"))))
