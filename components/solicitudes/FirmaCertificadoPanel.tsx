"use client";

import { type MouseEvent, useEffect, useRef, useState } from "react";
import { ActionButton } from "@/components/ui/ActionButton";
import { DocumentViewer } from "@/components/ui/DocumentViewer";

type SignaturePosition = Readonly<{
  page: number;
  x: number;
  y: number;
}>;

type Props = Readonly<{
  pdfBlob: Blob | null;
  previewPdfUrl: string | null;
  nombrePdf: string;
  disabled?: boolean;
  signedPreviewUrl?: string | null;
  onSigned: (file: File, previewUrl: string) => void;
  onClearSigned?: () => void;
}>;

const DEFAULT_POSITION: SignaturePosition = { page: 1, x: 50, y: 78 };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function FirmaCertificadoPanel({
  pdfBlob,
  previewPdfUrl,
  nombrePdf,
  disabled = false,
  signedPreviewUrl,
  onSigned,
  onClearSigned
}: Props) {
  const p12Ref = useRef<HTMLInputElement>(null);
  const [p12File, setP12File] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [position, setPosition] = useState<SignaturePosition>(DEFAULT_POSITION);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [renderingPdf, setRenderingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sourcePdf = pdfBlob;
    const targetCanvas = canvasRef.current;
    if (!sourcePdf?.size || !targetCanvas) return;
    const pdfToRender = sourcePdf;
    const canvasToRender = targetCanvas;

    let cancelled = false;

    async function renderPage() {
      setRenderingPdf(true);
      setPdfError(null);
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";

        const data = await pdfToRender.arrayBuffer();
        const pdf = await pdfjs.getDocument({ data }).promise;
        if (cancelled) return;

        setPageCount(pdf.numPages);
        const pageNumber = Math.min(position.page, pdf.numPages);
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const containerWidth = canvasToRender.parentElement?.clientWidth ?? 820;
        const scale = Math.min(1.7, Math.max(1, (containerWidth - 24) / baseViewport.width));
        const viewport = page.getViewport({ scale });
        const context = canvasToRender.getContext("2d");
        if (!context) throw new Error("No se pudo preparar la vista del PDF.");

        const outputScale = window.devicePixelRatio || 1;
        canvasToRender.width = Math.floor(viewport.width * outputScale);
        canvasToRender.height = Math.floor(viewport.height * outputScale);
        canvasToRender.style.width = `${viewport.width}px`;
        canvasToRender.style.height = `${viewport.height}px`;
        context.setTransform(outputScale, 0, 0, outputScale, 0, 0);
        await page.render({ canvasContext: context, viewport }).promise;
      } catch (e) {
        if (!cancelled) setPdfError(e instanceof Error ? e.message : "No se pudo cargar la pagina del PDF.");
      } finally {
        if (!cancelled) setRenderingPdf(false);
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
    };
  }, [pdfBlob, position.page]);

  function moverFirma(e: MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setPosition((current) => ({
      ...current,
      x: clamp(((e.clientX - rect.left) / rect.width) * 100, 6, 94),
      y: clamp(((e.clientY - rect.top) / rect.height) * 100, 6, 94)
    }));
  }

  async function firmarCertificado() {
    if (!pdfBlob?.size) {
      setError("Genere primero la vista previa del oficio.");
      return;
    }
    if (!p12File?.size) {
      setError("Seleccione su certificado digital (.p12 o .pfx).");
      return;
    }
    if (!password.trim()) {
      setError("Ingrese la contraseña del certificado digital.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("pdf", new File([pdfBlob], nombrePdf, { type: "application/pdf" }));
      fd.append("p12", p12File);
      fd.append("password", password);
      fd.append("signaturePage", String(position.page));
      fd.append("signatureX", position.x.toFixed(2));
      fd.append("signatureY", position.y.toFixed(2));

      const res = await fetch("/api/certificado/firmar", {
        method: "POST",
        credentials: "include",
        body: fd
      });

      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? "No se pudo firmar el PDF.");
      }

      const signedBlob = await res.blob();
      if (!signedBlob.size) throw new Error("El PDF firmado está vacío.");

      const signedFile = new File([signedBlob], nombrePdf.replace(/\.pdf$/i, "-firmado.pdf"), {
        type: "application/pdf"
      });
      const url = URL.createObjectURL(signedBlob);
      onSigned(signedFile, url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo firmar el PDF.");
    } finally {
      setBusy(false);
    }
  }

  function limpiarFirma() {
    setP12File(null);
    setPassword("");
    setError(null);
    setPosition(DEFAULT_POSITION);
    if (p12Ref.current) p12Ref.current.value = "";
    onClearSigned?.();
  }

  return (
    <div className="stack" style={{ gap: "0.75rem" }}>
      <p className="field-hint" style={{ margin: 0 }}>
        Firme el oficio PDF con su certificado digital. El archivo .p12/.pfx solo se usa para validar la contraseña y firmar; no se almacena.
      </p>

      {signedPreviewUrl ? (
        <div className="stack" style={{ gap: "0.5rem" }}>
          <div className="alert alert--success" role="status">
            PDF firmado correctamente. Se adjuntará al enviar la solicitud.
          </div>
          <DocumentViewer
            title="PDF firmado electrónicamente"
            fileName={nombrePdf.replace(/\.pdf$/i, "-firmado.pdf")}
            src={signedPreviewUrl}
            downloadHref={signedPreviewUrl}
            direct
          />
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn--secondary btn--sm" disabled={disabled || busy} onClick={limpiarFirma}>
              Firmar de nuevo
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="form-grid form-grid--2">
            <div>
              <label htmlFor="certificado-p12">Certificado digital (.p12/.pfx) *</label>
              <input
                ref={p12Ref}
                id="certificado-p12"
                className="file-input"
                type="file"
                accept=".p12,.pfx,application/x-pkcs12"
                disabled={disabled || busy}
                onChange={(e) => {
                  setP12File(e.target.files?.[0] ?? null);
                  setError(null);
                }}
              />
            </div>
            <div>
              <label htmlFor="certificado-p12-password">Contraseña del certificado *</label>
              <input
                id="certificado-p12-password"
                type="password"
                autoComplete="off"
                placeholder="Contraseña del .p12/.pfx"
                value={password}
                disabled={disabled || busy}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <div className="stack" style={{ gap: "0.5rem" }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "end", gap: 12 }}>
              <div>
                <label htmlFor="firma-pagina">Página del PDF</label>
                <input
                  id="firma-pagina"
                  type="number"
                  min={1}
                  max={pageCount}
                  step={1}
                  value={position.page}
                  disabled={disabled || busy}
                  style={{ maxWidth: 120 }}
                  onChange={(e) =>
                    setPosition((current) => ({
                      ...current,
                      page: Math.max(1, Math.floor(Number(e.target.value) || 1))
                    }))
                  }
                />
              </div>
              <p className="field-hint" style={{ margin: 0 }}>
                Haga clic directamente sobre la hoja para fijar la firma en ese lugar.
              </p>
            </div>

            {previewPdfUrl ? (
              <div className="firma-pdf-positioner">
                {renderingPdf ? (
                  <div className="firma-pdf-positioner__status" role="status">
                    <span className="inline-loading__spinner" aria-hidden />
                    <span>Cargando pagina...</span>
                  </div>
                ) : null}
                {pdfError ? (
                  <div className="alert alert--error" role="alert">
                    {pdfError}
                  </div>
                ) : null}
                <button
                  type="button"
                  className="firma-pdf-positioner__page"
                  disabled={disabled || busy || renderingPdf || Boolean(pdfError)}
                  onClick={moverFirma}
                  aria-label="Seleccionar ubicacion visible de la firma en el PDF"
                >
                  <canvas ref={canvasRef} className="firma-pdf-positioner__canvas" />
                  <span
                    className="firma-pdf-positioner__mark"
                    style={{
                      left: `${position.x}%`,
                      top: `${position.y}%`
                    }}
                  >
                    Firmado electronicamente
                  </span>
                </button>
              </div>
            ) : (
              <div className="alert alert--warning" role="status">
                Genere la vista previa del oficio para colocar la firma sobre el documento.
              </div>
            )}
          </div>

          <div className="row" style={{ gap: 8 }}>
            <ActionButton
              className="btn--secondary"
              type="button"
              loading={busy}
              loadingLabel="Firmando..."
              disabled={disabled || !pdfBlob}
              onClick={() => firmarCertificado()}
            >
              Firmar PDF
            </ActionButton>
            <button type="button" className="btn btn--secondary" disabled={disabled || busy} onClick={() => setPosition(DEFAULT_POSITION)}>
              Restablecer posición
            </button>
          </div>
        </>
      )}

      {error ? (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
}
