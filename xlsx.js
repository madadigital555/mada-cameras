'use strict';
// Smallest possible Excel writer: one right-to-left sheet of text cells, as an uncompressed zip. No library, works offline.
window.makeXlsx = (rows, sheet, widths) => {
  const esc = q => String(q).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pack = 'http://schemas.openxmlformats.org/package/2006', type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const cells = rows.map((r, y) => `<row r="${y + 1}">${r.map((q, i) => `<c r="${String.fromCharCode(65 + i)}${y + 1}" t="inlineStr"${y ? '' : ' s="1"'}><is><t>${esc(q)}</t></is></c>`).join('')}</row>`).join('');
  const files = {
    '[Content_Types].xml': `<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="${esc(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="12"/><name val="Arial"/></font><font><b/><sz val="12"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${main}"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${cells}</sheetData></worksheet>`,
  };
  const crc = bytes => { let r = ~0; for (const b of bytes) { r ^= b; for (let i = 0; i < 8; i++) r = r >>> 1 ^ (r & 1 ? 0xEDB88320 : 0); } return ~r >>> 0; };
  const record = (...fields) => { const d = new DataView(new ArrayBuffer(fields.reduce((a, [size]) => a + size, 0))); let at = 0; for (const [size, n] of fields) { size === 2 ? d.setUint16(at, n, true) : d.setUint32(at, n, true); at += size; } return new Uint8Array(d.buffer); };
  const body = [], index = [], text = new TextEncoder(); let at = 0, listed = 0;
  for (const [name, xml] of Object.entries(files)) {
    const n = text.encode(name), data = text.encode(head + xml), same = [[2, 20], [2, 0], [2, 0], [2, 0], [2, 0x21], [4, crc(data)], [4, data.length], [4, data.length], [2, n.length], [2, 0]];
    const local = record([4, 0x04034b50], ...same), entry = record([4, 0x02014b50], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]);
    body.push(local, n, data); index.push(entry, n); at += local.length + n.length + data.length; listed += entry.length + n.length;
  }
  const count = Object.keys(files).length;
  return new Blob([...body, ...index, record([4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, listed], [4, at], [2, 0])], { type: `${type}.sheet` });
};
