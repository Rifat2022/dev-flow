/**
 * Report export to PDF (jsPDF + autotable) and Excel (write-excel-file).
 * Both libraries are loaded only when someone exports, so they don't slow down the first page load.
 */

export type ExportCell = string | number | null | undefined;

/** One table: a heading, column names and rows. Key/value summaries are tables with two columns. */
export interface ExportTable {
  heading: string;
  head: string[];
  rows: ExportCell[][];
}

export interface ExportDoc {
  title: string;
  /** e.g. the person or project and the date range */
  subtitle?: string;
  tables: ExportTable[];
  /** Without extension. */
  fileName: string;
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'report';

export async function exportPdf(doc: ExportDoc) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ orientation: doc.tables.some(t => t.head.length > 6) ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const margin = 40;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text(doc.title, margin, 50);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(110);
  if (doc.subtitle) pdf.text(doc.subtitle, margin, 68);
  pdf.text(`Generated ${new Date().toLocaleString()}`, margin, doc.subtitle ? 82 : 68);
  pdf.setTextColor(0);

  let y = doc.subtitle ? 104 : 90;
  for (const t of doc.tables) {
    if (y > pdf.internal.pageSize.getHeight() - 80) { pdf.addPage(); y = 50; }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text(t.heading, margin, y);
    autoTable(pdf, {
      startY: y + 8,
      head: [t.head],
      body: t.rows.map(r => r.map(c => (c ?? '—').toString())),
      margin: { left: margin, right: margin },
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [99, 102, 241], textColor: 255 },
      alternateRowStyles: { fillColor: [245, 246, 250] },
      // Numbers line up on the right, as on screen.
      didParseCell: d => { if (d.section === 'body' && typeof t.rows[d.row.index]?.[d.column.index] === 'number') d.cell.styles.halign = 'right'; },
    });
    y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 28;
  }
  pdf.save(`${safeName(doc.fileName)}.pdf`);
}

export async function exportExcel(doc: ExportDoc) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  // One sheet per table, so each can be sorted and filtered on its own in Excel.
  const used = new Set<string>();
  const sheets = doc.tables.map(t => {
    let name = safeName(t.heading).replace(/[[\]]/g, '').slice(0, 31);
    for (let i = 2; used.has(name); i++) name = `${name.slice(0, 28)} ${i}`;
    used.add(name);
    const data = [
      t.head.map(h => ({ value: h, fontWeight: 'bold' as const, backgroundColor: '#E0E7FF' })),
      ...t.rows.map(r => r.map(c => (c === null || c === undefined || c === '' ? null : typeof c === 'number' ? { value: c, type: Number } : { value: String(c), type: String }))),
    ];
    const columns = t.head.map((h, i) => ({
      width: Math.min(45, Math.max(h.length, ...t.rows.map(r => (r[i] ?? '').toString().length)) + 2),
    }));
    return { data, sheet: name, columns };
  });
  await writeXlsxFile(sheets as never).toFile(`${safeName(doc.fileName)}.xlsx`);
}
