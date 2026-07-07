"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { actualizarSolicitud } from "@/app/actions";
import { PageHeader } from "@/components/PageHeader";
import { MultiFileUpload } from "@/components/ui/MultiFileUpload";
import { ActionButton } from "@/components/ui/ActionButton";
import { LoadingOverlay } from "@/components/ui/LoadingOverlay";
import type { AnexoSolicitud } from "@/lib/solicitud-anexos";

type Props = Readonly<{
  solicitudId: string;
  tipo: string;
  fechaInicio: string;
  fechaFin: string;
  motivo: string;
  justificativoNombre: string | null;
  anexos: AnexoSolicitud[];
  minFechaInicio: string;
}>;

export function EditarSolicitudForm({
  solicitudId,
  tipo,
  fechaInicio,
  fechaFin,
  motivo,
  justificativoNombre,
  anexos,
  minFechaInicio
}: Props) {
  const [nuevosAnexos, setNuevosAnexos] = useState<File[]>([]);
  const [quitarPaths, setQuitarPaths] = useState<Set<string>>(new Set());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleQuitar(path: string) {
    setQuitarPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const fd = new FormData(e.currentTarget);
      for (const path of quitarPaths) {
        fd.append("eliminar_anexos", path);
      }
      for (const archivo of nuevosAnexos) {
        fd.append("anexos", archivo);
      }
      await actualizarSolicitud(solicitudId, fd);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la solicitud.");
      setGuardando(false);
    }
  }

  const anexosVisibles = anexos.filter((a) => !quitarPaths.has(a.path));

  return (
    <section className="stack">
      {guardando ? <LoadingOverlay label="Guardando cambios…" /> : null}
      <PageHeader
        title="Editar solicitud"
        subtitle="Actualice los datos, quite documentos de respaldo o agregue nuevos al final de la lista."
        actions={
          <Link href={`/solicitudes/${solicitudId}`} className="btn btn--secondary">
            Ver detalle
          </Link>
        }
      />
      <article className="card stack" style={{ maxWidth: 720 }}>
        {error ? (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        ) : null}

        <form onSubmit={onSubmit} className="stack">
          <div>
            <label htmlFor="tipo">Tipo de trámite</label>
            <select id="tipo" name="tipo" required defaultValue={tipo}>
              <option value="justificacion">Justificación</option>
              <option value="viaje">Por viaje</option>
              <option value="enfermedad">Por enfermedad</option>
              <option value="calamidad_domestica">Calamidad doméstica</option>
              <option value="falta_marcado">Reporte de novedad en marcación</option>
              <option value="permiso">Permiso</option>
            </select>
          </div>
          <div className="form-grid form-grid--2">
            <div>
              <label htmlFor="fecha_inicio">Fecha inicio</label>
              <input
                id="fecha_inicio"
                name="fecha_inicio"
                type="date"
                required
                min={minFechaInicio}
                defaultValue={fechaInicio}
              />
              <p className="field-hint">Máximo 3 meses hacia atrás (mínimo permitido: {minFechaInicio}).</p>
            </div>
            <div>
              <label htmlFor="fecha_fin">Fecha fin</label>
              <input id="fecha_fin" name="fecha_fin" type="date" required defaultValue={fechaFin} />
            </div>
          </div>
          <div>
            <label htmlFor="motivo">Motivo y detalle</label>
            <textarea id="motivo" name="motivo" rows={5} required defaultValue={motivo} />
          </div>

          <div className="stack" style={{ gap: "0.65rem" }}>
            <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Oficio institucional (Word)</h3>
            <p className="field-hint" style={{ margin: 0 }}>
              {justificativoNombre ?? "—"} — este archivo <strong>no se reemplaza</strong> al agregar documentos de
              respaldo.
            </p>
          </div>

          <div className="stack" style={{ gap: "0.65rem" }}>
            <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Documentos de respaldo</h3>
            <p className="field-hint" style={{ margin: 0 }}>
              Seleccione un archivo y quítelo si se envió por error. Los archivos nuevos se agregan al final; los
              existentes se conservan.
            </p>

            {anexos.length > 0 ? (
              <ul className="multi-file-upload__list">
                {anexos.map((anexo, index) => {
                  const marcado = quitarPaths.has(anexo.path);
                  return (
                    <li
                      key={anexo.path}
                      className={`multi-file-upload__item${marcado ? " multi-file-upload__item--removed" : ""}`}
                    >
                      <span className="multi-file-upload__name">
                        {index + 1}. {anexo.nombre}
                        {marcado ? " (se eliminará al guardar)" : ""}
                      </span>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => toggleQuitar(anexo.path)}>
                        {marcado ? "Restaurar" : "Quitar"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="field-hint" style={{ margin: 0 }}>
                Sin documentos de respaldo.
              </p>
            )}

            {anexosVisibles.length > 0 ? (
              <p className="field-hint" style={{ margin: 0 }}>
                {anexosVisibles.length} documento{anexosVisibles.length === 1 ? "" : "s"} se conservará
                {anexosVisibles.length === 1 ? "" : "n"} después de guardar.
              </p>
            ) : null}
          </div>

          <div>
            <label>Agregar documentos al final (opcional)</label>
            <MultiFileUpload
              files={nuevosAnexos}
              onChange={setNuevosAnexos}
              addLabel="Seleccionar archivos"
              hint="PDF, PNG o JPG. Se añaden al final de la cola sin borrar los documentos existentes."
            />
          </div>

          <div className="row">
            <ActionButton type="submit" className="btn--primary" loading={guardando} loadingLabel="Guardando…">
              Guardar cambios
            </ActionButton>
            <Link href={`/solicitudes/${solicitudId}`} className="btn btn--secondary">
              Cancelar
            </Link>
          </div>
        </form>
      </article>
    </section>
  );
}
