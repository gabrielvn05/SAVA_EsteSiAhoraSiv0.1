import { getUserProfile, requireAuth } from "@/lib/auth";
import { isoDateUTC, threeMonthsAgoUTC } from "@/lib/fechas";
import { fetchSolicitudParaUsuario } from "@/lib/solicitud-access";
import { anexosDesdeDetalle } from "@/lib/solicitud-anexos";
import { EditarSolicitudForm } from "@/components/solicitudes/EditarSolicitudForm";
import Link from "next/link";

type Params = { id: string };

export default async function EditarSolicitudPage({ params }: Readonly<{ params: Params }>) {
  const { user } = await requireAuth();
  const profile = await getUserProfile(user.id);
  const esStaff =
    profile.rol === "secretaria" || profile.rol === "decano" || profile.rol === "superusuario";
  const minFechaInicio = isoDateUTC(threeMonthsAgoUTC());
  const supabaseBase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

  const data = await fetchSolicitudParaUsuario(
    params.id,
    user.id,
    esStaff,
    "id, tipo, fecha_inicio, fecha_fin, motivo, justificativo_nombre, detalle, creado_por, estado"
  );

  if (!data) {
    return (
      <section className="card">
        <p>Solicitud no encontrada.</p>
      </section>
    );
  }

  if (data.estado !== "en_revision_secretaria") {
    return (
      <section className="card stack">
        <p>Esta solicitud ya no puede editarse porque avanzó en el proceso de aprobación.</p>
        <Link href={`/solicitudes/${params.id}`} className="btn btn--secondary">
          Ver detalle
        </Link>
      </section>
    );
  }

  const anexos = anexosDesdeDetalle((data.detalle as Record<string, unknown> | null) ?? null, supabaseBase);

  return (
    <EditarSolicitudForm
      solicitudId={params.id}
      tipo={data.tipo}
      fechaInicio={data.fecha_inicio}
      fechaFin={data.fecha_fin}
      motivo={data.motivo}
      justificativoNombre={data.justificativo_nombre}
      anexos={anexos}
      minFechaInicio={minFechaInicio}
    />
  );
}
