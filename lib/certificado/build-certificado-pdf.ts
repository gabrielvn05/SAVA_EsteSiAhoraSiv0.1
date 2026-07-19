import fs from "fs";
import path from "path";
import { PassThrough } from "stream";
import { buildOficioDocxBuffer } from "@/lib/certificado/build-oficio-docx";
import { convertDocxToPdf } from "@/lib/certificado/convert-docx-to-pdf";
import { FACULTAD_DEFAULT } from "@/lib/certificado/constants";
import { oficioExtractedMediaDir } from "@/lib/certificado/pack-oficio-template";
import { convertHtmlToPdf } from "@/lib/certificado/convert-html-to-pdf";
import { renderOficioHtml } from "@/lib/certificado/render-oficio-html";
import { buildOficioReplacements, type OficioDestinatario } from "@/lib/certificado/oficio-placeholders";

export type CertificadoTipo = "enfermedad" | "viaje" | "calamidad_domestica" | "falta_marcado";

export type BuildCertificadoInput = Readonly<{
  solicitante: { nombres: string; apellidos: string; email?: string | null };
  tipo: CertificadoTipo;
  tipo_personal?: import("@/lib/certificado/tipo-personal").TipoPersonal;
  fecha_inicio: string;
  fecha_fin: string;
  motivo: string;
  detalle: Record<string, unknown>;
}>;

export type BuildPdfResult = Readonly<{
  buffer: Buffer;
  source: "libreoffice" | "playwright" | "pdfkit";
}>;

const PAGE_MARGINS = { top: 57, left: 79, right: 40, bottom: 62 };

function mediaPath(name: string) {
  const dir = oficioExtractedMediaDir();
  const candidates = [
    path.join(dir, name),
    path.join(dir, "image1.png"),
    path.join(process.cwd(), "public", "templates", "oficio-media", name)
  ];
  if (name === "logo-facultad.png") {
    candidates.unshift(path.join(dir, "image1.png"));
  }
  if (name === "marca-uleam.png") {
    candidates.unshift(path.join(dir, "image2.png"));
  }
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

function parrafo(doc: any, text: string) {
  if (!text.trim()) return;
  doc.font("Times-Roman").fontSize(9.4).text(text, { align: "justify", lineGap: 1.2 });
  doc.moveDown(0.45);
}

function drawEncabezadoInstitucional(doc: any) {
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const startY = doc.y;
  const logoPath = mediaPath("logo-facultad.png");

  if (logoPath) {
    doc.image(logoPath, doc.page.margins.left, startY, { width: 175 });
  }

  const headerWidth = 265;
  const textX = doc.page.margins.left + pageWidth - headerWidth;
  doc.font("Times-BoldItalic").fontSize(15.5).fillColor("#000000");
  doc.text("Facultad Ciencias de la Vida y", textX, startY + 32, {
    width: headerWidth,
    align: "right",
    lineBreak: false
  });
  doc.text("Tecnologías", textX, startY + 50, { width: headerWidth, align: "right", lineBreak: false });
  doc.text("Decanato", textX, startY + 68, { width: headerWidth, align: "right", lineBreak: false });

  doc.y = startY + 92;
}

function drawMarcaAgua(doc: any) {
  const marcaPath = mediaPath("marca-uleam.png");
  if (!marcaPath) return;

  const marcaW = 330;
  const marcaX = (doc.page.width - marcaW) / 2;
  const marcaY = 165;

  doc.save();
  doc.opacity(0.08);
  doc.image(marcaPath, marcaX, marcaY, { width: marcaW });
  doc.restore();
  doc.opacity(1);
}

function drawTablaFirma(doc: any, r: ReturnType<typeof buildOficioReplacements>, decanoNombre: string) {
  const tableTop = doc.y;
  const innerWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const colWidth = innerWidth / 2;
  const leftX = doc.page.margins.left;
  const rightX = leftX + colWidth;
  const rowH = 135;

  doc.strokeColor("#000000").lineWidth(0.5);
  doc.rect(leftX, tableTop, colWidth - 6, rowH).stroke();
  doc.rect(rightX + 6, tableTop, colWidth - 6, rowH).stroke();

  doc.font("Times-Roman").fontSize(9.4).fillColor("#000000");
  doc.font("Times-Bold").text(r.nombre_solicitante, leftX + 10, tableTop + 10, { width: colWidth - 20 });
  doc.font("Times-Roman").text(r.cargo_firma, leftX + 10, tableTop + 76, { width: colWidth - 20 });
  doc.text(`Cédula: ${r.cedula}`, leftX + 10, tableTop + 92, { width: colWidth - 20 });
  doc.text(`Correo institucional: ${r.correo_docente}`, leftX + 10, tableTop + 106, { width: colWidth - 20 });
  doc.text(`Fecha de generación del documento: ${r.fecha_generacion}`, leftX + 10, tableTop + 120, {
    width: colWidth - 20
  });

  doc.text("Aprobado por:", rightX + 16, tableTop + 76, { width: colWidth - 22 });
  doc.font("Times-Bold").text(decanoNombre, rightX + 16, tableTop + 108, { width: colWidth - 22 });
  doc.font("Times-Roman").text(`Decano de la ${FACULTAD_DEFAULT}`, rightX + 16, tableTop + 122, {
    width: colWidth - 22
  });

  doc.y = tableTop + rowH + 12;
}

function drawCuerpoOficio(doc: any, input: BuildCertificadoInput, destinatario: OficioDestinatario) {
  const r = buildOficioReplacements(input, destinatario);
  const decanoNombre = `${destinatario.nombres} ${destinatario.apellidos}`.trim();

  drawMarcaAgua(doc);

  doc.font("Times-Roman").fontSize(9.4).fillColor("#000000");
  doc.text(`OFICIO N° ${r.numero_oficio}`, { align: "left" });
  doc.moveDown(0.6);

  doc.text(destinatario.titulo, { align: "left" });
  doc.moveDown(0.35);
  doc.text(decanoNombre, { align: "left" });
  doc.moveDown(0.35);
  doc.text(`Decano de la ${destinatario.facultad}`, { align: "left" });
  doc.moveDown(0.35);
  doc.text("Presente. -", { align: "left" });
  doc.moveDown(0.7);

  doc.text(`Asunto: ${r.tipo_tramite}`, { align: "left" });
  doc.moveDown(0.7);

  doc.text("De mi consideración:", { align: "left" });
  doc.moveDown(0.55);

  parrafo(doc, r.cuerpo_parrafo_1);
  parrafo(doc, r.cuerpo_parrafo_2);
  parrafo(doc, r.cuerpo_parrafo_3);
  if (r.cuerpo_parrafo_4?.trim()) parrafo(doc, r.cuerpo_parrafo_4);

  doc.moveDown(0.7);
  doc.text("Atentamente,", { align: "left" });
  doc.moveDown(2);
  drawTablaFirma(doc, r, decanoNombre);
}

async function buildPdfKitFallback(input: BuildCertificadoInput, destinatario: OficioDestinatario): Promise<Buffer> {
  const pdfkitMod = await import("pdfkit");
  const PDFDocument =
    (pdfkitMod as { default?: typeof import("pdfkit") }).default ?? (pdfkitMod as unknown as typeof import("pdfkit"));

  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: PAGE_MARGINS.top, bottom: PAGE_MARGINS.bottom, left: PAGE_MARGINS.left, right: PAGE_MARGINS.right }
    });

    const stream = new PassThrough();
    const chunks: Buffer[] = [];
    stream.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
    doc.pipe(stream);

    drawEncabezadoInstitucional(doc);
    drawCuerpoOficio(doc, input, destinatario);
    doc.end();
  });
}

/** Genera PDF desde plantilla Word, HTML o replica visual con PDFKit para produccion serverless. */
export async function buildCertificadoPdf(
  input: BuildCertificadoInput,
  destinatario: OficioDestinatario
): Promise<BuildPdfResult> {
  const detalle = { facultad: FACULTAD_DEFAULT, ...input.detalle };

  try {
    const docx = await buildOficioDocxBuffer({ ...input, detalle }, destinatario);
    const pdfFromDocx = await convertDocxToPdf(docx);
    if (pdfFromDocx && pdfFromDocx.length > 0) {
      return { buffer: pdfFromDocx, source: "libreoffice" };
    }
  } catch {
    // siguiente motor
  }

  const html = renderOficioHtml({ ...input, detalle }, destinatario);
  const pdfFromHtml = await convertHtmlToPdf(html);
  if (pdfFromHtml && pdfFromHtml.length > 0) {
    return { buffer: pdfFromHtml, source: "playwright" };
  }

  const buffer = await buildPdfKitFallback({ ...input, detalle }, destinatario);
  return { buffer, source: "pdfkit" };
}

/** @deprecated Use buildCertificadoPdf */
export async function buildCertificadoPdfBuffer(
  input: BuildCertificadoInput,
  destinatario: OficioDestinatario
): Promise<Buffer> {
  const { buffer } = await buildCertificadoPdf(input, destinatario);
  return buffer;
}
