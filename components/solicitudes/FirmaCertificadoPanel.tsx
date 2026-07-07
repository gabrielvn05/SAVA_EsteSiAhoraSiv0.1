"use client";

import { type MouseEvent, useRef, useState } from "react";
import { ActionButton } from "@/components/ui/ActionButton";
import { DocumentViewer } from "@/components/ui/DocumentViewer";

type SignaturePosition = Readonly<{
  page: number;
  x: number;
  y: number;
}>;

type Props = Readonly<{
  pdfBlob: Blob | null;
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError("Ingrese la contrasena del certificado digital.");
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
      if (!signedBlob.size) throw new Error("El PDF firmado esta vacio.");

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
        Firme el oficio PDF con su certificado digital. El archivo .p12/.pfx solo se usa para validar la contrasena y firmar; no se almacena.
      </p>

      {signedPreviewUrl ? (
        <div className="stack" style={{ gap: "0.5rem" }}>
          <div className="alert alert--success" role="status">
            PDF firmado correctamente. Se adjuntara al enviar la solicitud.
          </div>
          <DocumentViewer
            title="PDF firmado electronicamente"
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
              <label htmlFor="certificado-p12-password">Contrasena del certificado *</label>
              <input
                id="certificado-p12-password"
                type="password"
                autoComplete="off"
                placeholder="Contrasena del .p12/.pfx"
                value={password}
                disabled={disabled || busy}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid form-grid--2" style={{ alignItems: "start" }}>
            <div>
              <label htmlFor="firma-pagina">Pagina donde se coloca la firma</label>
              <input
                id="firma-pagina"
                type="number"
                min={1}
                step={1}
                value={position.page}
                disabled={disabled || busy}
                onChange={(e) =>
                  setPosition((current) => ({
                    ...current,
                    page: Math.max(1, Math.floor(Number(e.target.value) || 1))
                  }))
                }
              />
              <p className="field-hint" style={{ marginTop: "0.35rem" }}>
                Si el PDF tiene menos paginas, se usara la ultima disponible.
              </p>
            </div>

            <div>
              <label>Ubicacion visible de la firma</label>
              <button
                type="button"
                disabled={disabled || busy}
                onClick={moverFirma}
                aria-label="Seleccionar ubicacion visible de la firma en el PDF"
                style={{
                  position: "relative",
                  width: "100%",
                  maxWidth: 230,
                  aspectRatio: "210 / 297",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  background:
                    "linear-gradient(#ffffff, #ffffff), repeating-linear-gradient(180deg, transparent 0 28px, rgba(15, 23, 42, 0.06) 28px 29px)",
                  boxShadow: "inset 0 0 0 10px rgba(15, 23, 42, 0.03)",
                  cursor: disabled || busy ? "not-allowed" : "crosshair",
                  display: "block"
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    left: `${position.x}%`,
                    top: `${position.y}%`,
                    width: "46%",
                    minWidth: 92,
                    height: 42,
                    transform: "translate(-50%, -50%)",
                    border: "1px solid #1d4ed8",
                    borderRadius: 4,
                    background: "rgba(219, 234, 254, 0.88)",
                    color: "#1e3a8a",
                    fontSize: 10,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    textAlign: "center",
                    padding: 4,
                    pointerEvents: "none"
                  }}
                >
                  Firma visible
                </span>
              </button>
              <p className="field-hint" style={{ marginTop: "0.35rem" }}>
                Haga clic en la hoja para elegir donde aparecera la firma.
              </p>
            </div>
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
              Restablecer posicion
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
