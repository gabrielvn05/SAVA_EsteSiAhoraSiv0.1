import { NextResponse } from "next/server";
import { getUserProfile, requireAuth } from "@/lib/auth";
import {
  buildControlAsistenciaXlsx,
  mapFilaControlAsistencia,
  nombreArchivoControlAsistencia
} from "@/lib/reportes/control-asistencia-xlsx";
import {
  buildReporteGeneralPdf,
  buildReporteGeneralXlsx
} from "@/lib/reportes/export-reporte-general";
import { mapFilaReporte, nombreArchivoReporte } from "@/lib/reportes-solicitudes";
import type { SolicitudListRow } from "@/lib/solicitudes-filters";

export const runtime = "nodejs";

type VarianteXlsx = "general" | "uleam-marcacion";

type Body = {
  format?: unknown;
  variant?: unknown;
  rows?: unknown;
  generadoPor?: unknown;
  titulo?: unknown;
  pie?: unknown;
  sufijo?: unknown;
};

function normalizeRow(raw: unknown): SolicitudListRow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.tipo !== "string" || typeof r.created_at !== "string") return null;

  let profiles = r.profiles as SolicitudListRow["profiles"] | SolicitudListRow["profiles"][] | null | undefined;
  if (Array.isArray(profiles)) profiles = profiles[0] ?? null;

  const detalle = r.detalle;
  return {
    id: r.id,
    creado_por: String(r.creado_por ?? ""),
    tipo: r.tipo,
    estado: String(r.estado ?? ""),
    fecha_inicio: String(r.fecha_inicio ?? ""),
    fecha_fin: String(r.fecha_fin ?? ""),
    motivo: String(r.motivo ?? ""),
    justificativo_nombre: r.justificativo_nombre != null ? String(r.justificativo_nombre) : null,
    created_at: r.created_at,
    detalle: detalle && typeof detalle === "object" && !Array.isArray(detalle) ? (detalle as Record<string, unknown>) : null,
    profiles: profiles ?? null
  };
}

/** Genera reporte en XLSX o PDF según filtros aplicados en el panel. */
export async function POST(req: Request) {
  const { user } = await requireAuth();
  const profile = await getUserProfile(user.id);
  if (profile.rol !== "secretaria" && profile.rol !== "decano" && profile.rol !== "superusuario") {
    return NextResponse.json({ error: "No autorizado." }, { status: 403 });
  }

  const body = (await req.json()) as Body;
  const format = body.format === "pdf" ? "pdf" : "xlsx";
  const variant: VarianteXlsx = body.variant === "uleam-marcacion" ? "uleam-marcacion" : "general";

  const rawRows = Array.isArray(body.rows) ? body.rows : [];
  const rows = rawRows.map(normalizeRow).filter((r): r is SolicitudListRow => r !== null);

  if (rows.length === 0) {
    return NextResponse.json({ error: "No hay solicitudes para el reporte." }, { status: 400 });
  }

  const generadoPor =
    typeof body.generadoPor === "string" && body.generadoPor.trim()
      ? body.generadoPor.trim()
      : `${profile.nombres} ${profile.apellidos}`.trim();

  const titulo =
    typeof body.titulo === "string" && body.titulo.trim() ? body.titulo.trim() : "Reporte de solicitudes SAVA";
  const pie = typeof body.pie === "string" ? body.pie : "";
  const sufijo = typeof body.sufijo === "string" && body.sufijo.trim() ? body.sufijo.trim() : "general";

  try {
    if (format === "pdf") {
      const filas = rows.map((r) => mapFilaReporte({ ...r, profiles: r.profiles ?? null }));
      const buffer = await buildReporteGeneralPdf(filas, titulo, pie);
      const nombre = nombreArchivoReporte(sufijo, "pdf");
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${nombre}"`
        }
      });
    }

    if (variant === "uleam-marcacion") {
      const marcacion = rows.filter((r) => r.tipo === "falta_marcado");
      if (marcacion.length === 0) {
        return NextResponse.json({ error: "No hay solicitudes de marcación para el formato ULEAM." }, { status: 400 });
      }
      const filas = marcacion.map(mapFilaControlAsistencia);
      const buffer = await buildControlAsistenciaXlsx(filas, { generadoPor });
      const nombre = nombreArchivoControlAsistencia();
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${nombre}"`
        }
      });
    }

    const filas = rows.map((r) => mapFilaReporte({ ...r, profiles: r.profiles ?? null }));
    const buffer = await buildReporteGeneralXlsx(filas, titulo, pie);
    const nombre = nombreArchivoReporte(sufijo, "xlsx");
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${nombre}"`
      }
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo generar el reporte.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
