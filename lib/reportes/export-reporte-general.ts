import ExcelJS from "exceljs";
import { PassThrough } from "stream";
import type { FilaReporte } from "@/lib/reportes-solicitudes";

const COLUMNAS = [
  "Trámite",
  "Solicitante",
  "Tipo",
  "Carrera",
  "Estado",
  "Periodo",
  "Motivo",
  "Fecha ingreso"
] as const;

function filaAValores(f: FilaReporte): string[] {
  return [f.tramite, f.solicitante, f.tipo, f.carrera, f.estado, f.periodo, f.motivo, f.fechaIngreso];
}

export async function buildReporteGeneralXlsx(
  filas: readonly FilaReporte[],
  titulo: string,
  pie: string
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Reporte SAVA");

  sheet.mergeCells("A1:H1");
  sheet.getCell("A1").value = titulo;
  sheet.getCell("A1").font = { bold: true, size: 14 };

  const headerRow = sheet.addRow([...COLUMNAS]);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0FA" } };
    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" }
    };
  });

  for (const fila of filas) {
    const row = sheet.addRow(filaAValores(fila));
    row.eachCell((cell) => {
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" }
      };
    });
  }

  if (pie.trim()) {
    sheet.addRow([]);
    const pieRow = sheet.addRow([pie]);
    sheet.mergeCells(`A${pieRow.number}:H${pieRow.number}`);
    pieRow.getCell(1).font = { italic: true, size: 10 };
  }

  sheet.columns = [
    { width: 12 },
    { width: 28 },
    { width: 22 },
    { width: 18 },
    { width: 16 },
    { width: 22 },
    { width: 36 },
    { width: 20 }
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function buildReporteGeneralPdf(
  filas: readonly FilaReporte[],
  titulo: string,
  pie: string
): Promise<Buffer> {
  const pdfkitMod = await import("pdfkit");
  const PDFDocument =
    (pdfkitMod as { default?: typeof import("pdfkit") }).default ?? (pdfkitMod as unknown as typeof import("pdfkit"));

  const doc = new PDFDocument({ margin: 40, size: "A4", layout: "landscape" });
  const stream = new PassThrough();
  const chunks: Buffer[] = [];

  doc.pipe(stream);
  stream.on("data", (chunk: Buffer) => chunks.push(chunk));

  const done = new Promise<Buffer>((resolve, reject) => {
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });

  doc.font("Helvetica-Bold").fontSize(14).text(titulo, { align: "center" });
  doc.moveDown(0.75);

  const colWidths = [55, 95, 85, 70, 65, 85, 120, 75];
  const startX = 40;
  let y = doc.y;

  function drawRow(values: string[], bold = false) {
    if (y > 520) {
      doc.addPage({ layout: "landscape", margin: 40 });
      y = 40;
    }
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
    let x = startX;
    for (let i = 0; i < values.length; i++) {
      doc.text(values[i] ?? "—", x, y, { width: colWidths[i], lineBreak: false });
      x += colWidths[i];
    }
    y += 14;
  }

  drawRow([...COLUMNAS], true);

  for (const fila of filas) {
    drawRow(filaAValores(fila));
  }

  if (pie.trim()) {
    y += 8;
    doc.font("Helvetica-Oblique").fontSize(8).text(pie, startX, y, { width: 740 });
  }

  doc.end();
  return done;
}
