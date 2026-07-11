/**
 * RSNA · App raíz — arranque del núcleo, entrada por rol y shell.
 * Flujo: iniciar repositorio → sembrar si está vacío → pantalla de entrada →
 * al autenticar, cargar SOLO las extensiones del rol → shell con sus paneles.
 */
import { useEffect, useMemo, useState } from "react";
import { Repositorio } from "./nucleo/almacen/repositorio";
import { sembrar } from "./nucleo/almacen/semilla";
import { Autenticacion, ETIQUETA_ROL, USUARIOS_DEMO, type Sesion } from "./nucleo/auth/auth";
import { Auditoria } from "./nucleo/auditoria/auditoria";
import { BusDeEventos } from "./nucleo/eventos/bus";
import { pasarelaIA } from "./nucleo/ia/pasarela";
import { cargarExtensionesDeRol, type ResultadoCarga } from "./nucleo/extensiones/registro";
import type { ContextoExtension } from "./nucleo/extensiones/tipos";
import { TEMAS, aplicarTema, restaurarTema, temaPorDefecto } from "./nucleo/ui/tema";

// ---------- Pantalla de entrada ----------

function Entrada({ auth, alEntrar, alReiniciar }: { auth: Autenticacion; alEntrar: (s: Sesion) => void; alReiniciar: () => void }) {
  const [error, setError] = useState<string | null>(null);

  function entrarComo(practitionerId: string, pin: string) {
    try {
      alEntrar(auth.entrar(practitionerId, pin));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
  }

  return (
    <div className="entrada">
      <div className="caja">
        <h1>RSNA</h1>
        <p className="lema">
          Núcleo FHIR con extensiones de IA por rol. <strong>La IA propone; tú firmas.</strong>
        </p>
        <label>Entrar como (usuarios de demostración)</label>
        {USUARIOS_DEMO.map((u) => (
          <button key={u.practitionerId} className="usuario-demo" onClick={() => entrarComo(u.practitionerId, u.pin)}>
            <span className="avatar">{u.nombre.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
            <span>
              <strong>{u.nombre}</strong>
              <br />
              <small>{ETIQUETA_ROL[u.rol]} · carga solo su extensión</small>
            </span>
          </button>
        ))}
        {error && <p style={{ color: "var(--alerta)" }}>{error}</p>}
        <p className="nota-pie">
          Prototipo con datos ficticios. La autenticación real será el proveedor de identidad del servicio de salud
          (permisos estilo SMART on FHIR ya modelados).{" "}
          <button style={{ fontSize: "0.72rem", padding: "0.15rem 0.5rem" }} onClick={alReiniciar}>
            Reiniciar datos de demostración
          </button>
        </p>
      </div>
    </div>
  );
}

// ---------- Shell ----------

function Shell({ ctx, alSalir }: { ctx: ContextoExtension; alSalir: () => void }) {
  const [carga, setCarga] = useState<ResultadoCarga | null>(null);
  const [panelActivo, setPanelActivo] = useState<string | null>(null);
  // Tema por usuario (etapa adicional, punto 1): se restaura el del perfil al montar.
  const [tema, setTema] = useState(() => restaurarTema(ctx.sesion.practitionerId));

  useEffect(() => {
    let vivo = true;
    cargarExtensionesDeRol(ctx.sesion.rol, ctx).then((r) => {
      if (!vivo) return;
      setCarga(r);
      setPanelActivo(r.paneles[0]?.id ?? null);
    });
    return () => {
      vivo = false;
    };
  }, [ctx]);

  if (!carga) return <div style={{ padding: "2rem" }}>Cargando la extensión de tu rol…</div>;

  const Panel = carga.paneles.find((p) => p.id === panelActivo)?.Componente;

  const navegacion = (claseActivo: string) =>
    carga.paneles.map((p) => (
      <button key={p.id} className={p.id === panelActivo ? claseActivo : ""} onClick={() => setPanelActivo(p.id)}>
        <span className="icono">{p.icono}</span> <span>{p.titulo}</span>
      </button>
    ));

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          RSNA<small>{ctx.sesion.nombre} · {ctx.sesion.rol}</small>
        </div>
        <nav>{navegacion("activo")}</nav>
        <div className="pie">
          <label style={{ color: "inherit", fontSize: "0.72rem" }}>Tema de color (se guarda en tu perfil)</label>
          <select
            value={tema}
            onChange={(e) => {
              setTema(e.target.value);
              aplicarTema(ctx.sesion.practitionerId, e.target.value);
            }}
          >
            {TEMAS.map((t) => (
              <option key={t.id} value={t.id} title={t.descripcion}>{t.nombre}</option>
            ))}
          </select>
          {carga.cargadas.map((m) => (
            <div key={m.id}>
              ▣ {m.nombre} v{m.version}
              <br />
              <span style={{ opacity: 0.7 }}>Mapa: {m.codigosMapa.join(", ")}</span>
            </div>
          ))}
          {carga.errores.map((e) => (
            <div key={e.id} style={{ color: "#f3c0b8" }}>⚠ {e.id}: {e.motivo}</div>
          ))}
          <button onClick={alSalir}>Cerrar sesión</button>
        </div>
      </aside>
      <main className="contenido">{Panel ? <Panel /> : <p>Esta sesión no tiene paneles.</p>}</main>
      <div className="pestanas-inferiores">{navegacion("activo")}</div>
    </div>
  );
}

// ---------- Raíz ----------

export default function App() {
  const repo = useMemo(() => new Repositorio(), []);
  const auth = useMemo(() => new Autenticacion(), []);
  const [listo, setListo] = useState(false);
  const [sesion, setSesion] = useState<Sesion | null>(null);

  useEffect(() => {
    repo.iniciar().then(() => {
      if (repo.estaVacio) sembrar(repo); // primera vez: datos ficticios de demo
      setListo(true);
    });
  }, [repo]);

  if (!listo) return <div style={{ padding: "2rem" }}>Iniciando el núcleo…</div>;

  if (!sesion)
    return (
      <Entrada
        auth={auth}
        alEntrar={setSesion}
        alReiniciar={() => {
          // Vaciar y resembrar: útil tras actualizar la app (los datos viejos de
          // IndexedDB no conocen las piezas nuevas: planta, agenda, roles…).
          repo.vaciar().then(() => {
            sembrar(repo);
          });
        }}
      />
    );

  const ctx: ContextoExtension = {
    repo,
    auth,
    sesion,
    auditoria: new Auditoria(repo, auth),
    eventos: new BusDeEventos(),
    ia: pasarelaIA,
  };

  return (
    <Shell
      ctx={ctx}
      alSalir={() => {
        auth.salir();
        temaPorDefecto();
        setSesion(null);
      }}
    />
  );
}
