import { NextResponse } from "next/server";
import signpdf from "@signpdf/signpdf";
import { P12Signer } from "@signpdf/signer-p12";
import { plainAddPlaceholder } from "@signpdf/placeholder-plain";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/route";

export const runtime = "nodejs";

type SignaturePosition = Readonly<{
  page: number;
  xPercent: number;
  yPercent: number;
}>;

const SIGNATURE_WIDTH = 190;
const SIGNATURE_HEIGHT = 58;

function clampPercent(value: FormDataEntryValue | null, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(100, Math.max(0, parsed));
}

function parseSignaturePosition(formData: FormData): SignaturePosition {
  return {
    page: Math.max(1, Math.floor(Number(formData.get("signaturePage")) || 1)),
    xPercent: clampPercent(formData.get("signatureX"), 50),
    yPercent: clampPercent(formData.get("signatureY"), 78)
  };
}

async function addVisibleSignatureMark(pdfBuffer: Buffer, position: SignaturePosition, signerName: string) {
  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pages = pdfDoc.getPages();
  const targetPage = pages[Math.min(position.page - 1, pages.length - 1)] ?? pages[0];
  const { width, height } = targetPage.getSize();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const markWidth = Math.min(SIGNATURE_WIDTH, width - 32);
  const markHeight = SIGNATURE_HEIGHT;
  const centerX = (position.xPercent / 100) * width;
  const centerFromTop = (position.yPercent / 100) * height;
  const x = Math.min(Math.max(16, centerX - markWidth / 2), width - markWidth - 16);
  const y = Math.min(Math.max(16, height - centerFromTop - markHeight / 2), height - markHeight - 16);

  targetPage.drawRectangle({
    x,
    y,
    width: markWidth,
    height: markHeight,
    borderColor: rgb(0.12, 0.28, 0.48),
    borderWidth: 1,
    color: rgb(0.96, 0.98, 1),
    opacity: 0.92
  });
  targetPage.drawText("Firmado electronicamente", {
    x: x + 10,
    y: y + markHeight - 19,
    size: 9,
    font: boldFont,
    color: rgb(0.06, 0.18, 0.32)
  });
  targetPage.drawText(signerName.slice(0, 48), {
    x: x + 10,
    y: y + markHeight - 34,
    size: 8,
    font,
    color: rgb(0.08, 0.12, 0.18)
  });
  targetPage.drawText(new Date().toLocaleString("es-EC", { timeZone: "America/Guayaquil" }), {
    x: x + 10,
    y: y + 10,
    size: 7,
    font,
    color: rgb(0.28, 0.34, 0.42)
  });

  const bytes = await pdfDoc.save({ useObjectStreams: false });
  return Buffer.from(bytes);
}

export async function POST(req: Request) {
  const supabase = createSupabaseRouteHandlerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const formData = await req.formData();
  const pdfFile = formData.get("pdf");
  const p12File = formData.get("p12");
  const password = typeof formData.get("password") === "string" ? formData.get("password") : "";

  if (!(pdfFile instanceof File) || pdfFile.size === 0) {
    return NextResponse.json({ error: "Falta el PDF a firmar." }, { status: 400 });
  }
  if (!(p12File instanceof File) || p12File.size === 0) {
    return NextResponse.json({ error: "Falta el certificado .p12." }, { status: 400 });
  }

  const pdfBuffer = Buffer.from(await pdfFile.arrayBuffer());
  const p12Buffer = Buffer.from(await p12File.arrayBuffer());
  const position = parseSignaturePosition(formData);
  const signerName = user.email ?? "Solicitante";

  try {
    const visiblePdfBuffer = await addVisibleSignatureMark(pdfBuffer, position, signerName);
    const pdfWithPlaceholder = plainAddPlaceholder({
      pdfBuffer: visiblePdfBuffer,
      reason: "Firma electrónica del solicitante (certificado de justificación).",
      contactInfo: user.email ?? "sava",
      name: signerName,
      location: "Ecuador"
    });

    const signer = new P12Signer(p12Buffer, { passphrase: String(password ?? "") });
    const signedPdf = await signpdf.sign(pdfWithPlaceholder, signer);

    return new NextResponse(signedPdf, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="certificado-firmado.pdf"'
      }
    });
  } catch (e) {
    const rawMessage = e instanceof Error ? e.message : "No se pudo firmar el PDF.";
    const message =
      /password|passphrase|mac|decrypt|pkcs|p12|asn1/i.test(rawMessage)
        ? "No se pudo validar el certificado. Revise el archivo .p12/.pfx y la contrasena."
        : rawMessage;
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
