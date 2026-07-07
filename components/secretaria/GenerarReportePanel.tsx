"use client";

import { useMemo, useState } from "react";
import { DateInput } from "@/components/ui/DateInput";
import { CarreraSelect } from "@/components/ui/CarreraSelect";
import { ActionButton } from "@/components/ui/ActionButton";
import {
  filasReporteACsv,
  mapFilaReporte,
  nombreArchivoReporte,
  rangoPeriodoReporte,
  type PeriodoReporte
} from "@/lib/reportes-solicitudes";
import {
  filtrarSolicitudesReporte,
  formatPieReporte,
  type FiltroTipoReporte
} from "@/lib/reportes-filtros";
import { TIPOS_REPORTE_SOLICITUD } from "@/lib/reportes-tipo";
import { labelTipoSolicitud } from "@/lib/solicitud-tipo-labels";
import type { SolicitudListRow } from "@/lib/solicitudes-filters";
import { nombreSolicitante } from "@/lib/solicitudes-filters";

type Props = Readonly<{
  rows: SolicitudListRow[];
  generadorNombre: string;
  tipoInicial?: FiltroTipoReporte;
}>;

type FormatoReporte = "csv" | "xlsx" | "pdf";

const PERIODOS: ReadonlyArray<{ id: PeriodoReporte; label: string }> = [
  { id: "semanal", label: "Semanal" },
  { id: "mensual", label: "Mensual" },
  { id: "anual", label: "Anual" }
];

function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export function GenerarReportePanel({ rows, generadorNombre, tipoInicial = "" }: Props) {
  const [periodo, setPeriodo] = useState<PeriodoReporte>("mensual");
  const [tipo, setTipo] = useState<FiltroTipoReporte>(tipoInicial);
  const [carrera, setCarrera] = useState("");
  const [usuario, setUsuario] = useState("");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [formato, setFormato] = useState<FormatoReporte>("csv");
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtradas = useMemo(
    () =>
      filtrarSolicitudesReporte(rows, {
        periodo,
        tipo,
        carrera,
        usuario,
        fechaDesde,
        fechaHasta
      }),
    [rows, periodo, tipo, carrera, usuario, fechaDesde, fechaHasta]
  );

  const filasMarcacion = useMemo(() => filtradas.filter((r) => r.tipo === "falta_marcado"), [filtradas]);
  const filas = useMemo(() => filtradas.map((r) => mapFilaReporte({ ...r, profiles: r.profiles ?? null })), [filtradas]);
  const meta = rangoPeriodoReporte(periodo);
  const pie = formatPieReporte(generadorNombre);
  const sufijo = tipo || "general";
  const titulo = `Reporte SAVA — ${meta.label}`;

  const usaExcelUleam =
    formato === "xlsx" && (tipo === "falta_marcado" || (tipo === "" && filasMarcacion.length > 0));

  async function generarReporte() {
    if (filas.length === 0) return;
    setGenerando(true);
    setError(null);

    try {
      if (formato === "csv") {
        const csv = filasReporteACsv(filas, pie);
        const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
        descargarBlob(blob, nombreArchivoReporte(`${sufijo}-${periodo}`, "csv"));
        return;
      }

      const res = await fetch("/api/reportes/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          format: formato,
          variant: usaExcelUleam ? "uleam-marcacion" : "general",
          rows: usaExcelUleam ? (tipo === "falta_marcado" ? filtradas : filasMarcacion) : filtradas,
          generadoPor: generadorNombre,
          titulo,
          pie,
          sufijo: `${sufijo}-${periodo}`
        })
      });

      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? "No se pudo generar el reporte.");
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      const nombre =
        match?.[1] ?? nombreArchivoReporte(`${sufijo}-${periodo}`, formato === "pdf" ? "pdf" : "xlsx");
      descargarBlob(blob, nombre);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar el reporte.");
    } finally {
      setGenerando(false);
    }
  }

  return (
    <section className="stack">
      <article className="card stack">
        <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Reportes generales</h2>
        <p className="field-hint" style={{ margin: 0 }}>
          Filtre por tipo de trámite, periodo, fechas, carrera o solicitante. Elija el formato y genere un único
          archivo de descarga.
        </p>

        <div className="solicitud-filters">
          <div>
            <label htmlFor="reporte-tipo">Tipo de trámite</label>
            <select id="reporte-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as FiltroTipoReporte)}>
              <option value="">Todos los tipos</option>
              {TIPOS_REPORTE_SOLICITUD.map((t) => (
                <option key={t.slug} value={t.tipo}>
                  {labelTipoSolicitud(t.tipo)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="reporte-usuario">Solicitante / usuario</label>
            <input
              id="reporte-usuario"
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              placeholder="Buscar por nombre..."
            />
          </div>
          <div>
            <label htmlFor="reporte-carrera">Carrera</label>
            <CarreraSelect
              id="reporte-carrera"
              value={carrera}
              onChange={(e) => setCarrera(e.target.value)}
              includeAllOption
            />
          </div>
          <div>
            <label htmlFor="reporte-desde">Fecha desde</label>
            <DateInput id="reporte-desde" value={fechaDesde} onChange={(e) => setFechaDesde(e.target.value)} />
          </div>
          <div>
            <label htmlFor="reporte-hasta">Fecha hasta</label>
            <DateInput id="reporte-hasta" value={fechaHasta} onChange={(e) => setFechaHasta(e.target.value)} />
          </div>
        </div>

        <div className="reporte-periodo-tabs" role="tablist" aria-label="Periodo del reporte">
          {PERIODOS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={periodo === p.id}
              className={`reporte-periodo-tabs__btn${periodo === p.id ? " reporte-periodo-tabs__btn--active" : ""}`}
              onClick={() => setPeriodo(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <p className="field-hint" style={{ margin: 0 }}>
          {meta.label}
          {fechaDesde || fechaHasta ? ` · filtro ${fechaDesde || "…"} — ${fechaHasta || "…"}` : ""} · {filas.length}{" "}
          solicitud{filas.length === 1 ? "" : "es"}
        </p>
        <p className="field-hint" style={{ margin: 0 }}>
          {pie}
        </p>

        <div className="form-grid form-grid--2" style={{ maxWidth: 520 }}>
          <div>
            <label htmlFor="reporte-formato">Formato de descarga</label>
            <select id="reporte-formato" value={formato} onChange={(e) => setFormato(e.target.value as FormatoReporte)}>
              <option value="csv">CSV (.csv)</option>
              <option value="xlsx">Excel (.xlsx)</option>
              <option value="pdf">PDF (.pdf)</option>
            </select>
            {usaExcelUleam ? (
              <p className="field-hint" style={{ margin: "0.35rem 0 0" }}>
                Excel ULEAM de control de asistencia (marcación).
              </p>
            ) : null}
          </div>
          <div className="row" style={{ alignItems: "flex-end" }}>
            <ActionButton
              type="button"
              className="btn--primary"
              disabled={filas.length === 0 || generando}
              loading={generando}
              loadingLabel="Generando…"
              onClick={() => void generarReporte()}
            >
              Generar y descargar
            </ActionButton>
          </div>
        </div>

        {error ? (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        ) : null}
      </article>

      <article className="card card--flat">
        <div className="table-wrap">
          <table className="data-table data-table--compact">
            <thead>
              <tr>
                <th>Trámite</th>
                <th>Solicitante</th>
                <th>Tipo</th>
                <th>Carrera</th>
                <th>Estado</th>
                <th>Periodo</th>
                <th>Fecha ingreso</th>
              </tr>
            </thead>
            <tbody>
              {filas.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", color: "var(--color-text-muted)" }}>
                    No hay solicitudes con estos filtros.
                  </td>
                </tr>
              ) : (
                filas.map((f, i) => (
                  <tr key={filtradas[i]?.id ?? `${f.tramite}-${i}`}>
                    <td>{f.tramite}</td>
                    <td>{nombreSolicitante(filtradas[i]) || f.solicitante}</td>
                    <td>{f.tipo}</td>
                    <td>{f.carrera}</td>
                    <td>{f.estado}</td>
                    <td>{f.periodo}</td>
                    <td>{new Date(f.fechaIngreso).toLocaleString("es-EC")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
