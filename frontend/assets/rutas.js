import { api } from "./api.js";

const $ = selector => document.querySelector(selector);
const lista = $("#lista");
const vacio = $("#vacio");
const estadoPagina = $("#rutas-status");
const dialogoRuta = $("#dialogo-ruta");
const formRuta = $("#form-ruta");
const estadoForm = $("#form-status");
const dialogoBorrar = $("#dialogo-borrar");
const formBorrar = $("#form-borrar");
const estadoBorrar = $("#borrar-status");
const botonesFiltro = document.querySelectorAll("[data-filtro]");

const DIFICULTAD = { facil: "Fácil", media: "Media", dificil: "Difícil" };
const estado = { rutas: [], filtro: "todas", busqueda: "", editando: null, borrando: null };
let ultimaCarga = 0;

function mostrar(elemento, mensaje = "", tipo = "error") {
    elemento.textContent = mensaje;
    if (mensaje) elemento.dataset.kind = tipo;
    else delete elemento.dataset.kind;
}

function mensajeDe(error) {
    return error.status ? error.message : "No se pudo conectar con el servidor. Revisa tu conexión.";
}

function sesionVencida(error) {
    if (error.status !== 401) return false;
    location.replace("/login");
    return true;
}

/* El contenido siempre entra con textContent: ningún dato del servidor se interpreta como HTML. */
function nodo(etiqueta, clase, texto, ...hijos) {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (texto !== null && texto !== undefined) elemento.textContent = texto;
    elemento.append(...hijos);
    return elemento;
}

function formatoDistancia(metros) {
    if (metros === null || metros === undefined) return "—";
    if (metros < 1000) return `${Math.round(metros)} m`;
    return `${(metros / 1000).toLocaleString("es-MX", { maximumFractionDigits: 2 })} km`;
}

function formatoDuracion(minutos) {
    if (minutos === null || minutos === undefined) return "—";
    if (minutos < 60) return `${minutos} min`;
    const horas = Math.floor(minutos / 60);
    const resto = minutos % 60;
    return resto ? `${horas} h ${resto} min` : `${horas} h`;
}

const coordenada = (lat, lng) => lat === null || lng === null ? "—" : `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

function dato(titulo, valor) {
    return nodo("div", null, null, nodo("dt", null, titulo), nodo("dd", null, valor));
}

function boton(texto, accion, clase, nombreRuta) {
    const elemento = nodo("button", clase, texto);
    elemento.type = "button";
    elemento.dataset.accion = accion;
    elemento.setAttribute("aria-label", `${texto} ${nombreRuta}`);
    return elemento;
}

function tarjeta(ruta) {
    const etiquetas = nodo("p", "route-tags", null,
        nodo("span", "badge", ruta.publica ? "Pública" : "Privada"));
    if (ruta.es_mia) etiquetas.append(nodo("span", "badge mine", "Mía"));
    if (!ruta.activa) etiquetas.append(nodo("span", "badge off", "Inactiva"));

    const calificacion = ruta.calificacion_promedio === null
        ? "—"
        : `${ruta.calificacion_promedio.toLocaleString("es-MX")} ★ (${ruta.num_calificaciones})`;

    const articulo = nodo("article", "module route-card", null,
        nodo("div", "route-head", null,
            nodo("h2", null, ruta.nombre),
            nodo("span", `badge dif-${ruta.dificultad}`, DIFICULTAD[ruta.dificultad] || ruta.dificultad)),
        etiquetas,
        nodo("p", ruta.descripcion ? "route-desc" : "route-desc none", ruta.descripcion || "Sin descripción"),
        nodo("dl", "route-meta", null,
            dato("Distancia", formatoDistancia(ruta.distancia_m)),
            dato("Duración", formatoDuracion(ruta.duracion_estimada_min)),
            dato("Calificación", calificacion)),
        nodo("p", "route-coords", `Inicio ${coordenada(ruta.latitud_inicio, ruta.longitud_inicio)} → Fin ${coordenada(ruta.latitud_fin, ruta.longitud_fin)}`));
    articulo.dataset.id = ruta.id;
    const acciones = nodo("div", "actions-row");
    if (ruta.puede_favorita) {
        acciones.append(boton(ruta.es_favorita ? "★ Quitar de favoritas" : "☆ Guardar en favoritas",
            "favorita", "button-secondary", ruta.nombre));
    }
    if (ruta.puede_editar) {
        acciones.append(
            boton("Editar", "editar", "button-secondary", ruta.nombre),
            boton("Borrar", "borrar", "button-secondary danger-outline", ruta.nombre));
    }
    articulo.append(acciones);
    return articulo;
}

function rutasVisibles() {
    const texto = estado.busqueda.trim().toLowerCase();
    return estado.rutas.filter(ruta =>
        !texto || `${ruta.nombre} ${ruta.descripcion || ""}`.toLowerCase().includes(texto));
}

function pintar() {
    const visibles = rutasVisibles();
    lista.replaceChildren(...visibles.map(tarjeta));
    lista.setAttribute("aria-busy", "false");
    vacio.hidden = visibles.length > 0;
    const mensajesVacios = {
        todas: "Aún no hay rutas. Crea la primera con «Nueva ruta».",
        mias: "Todavía no has creado ninguna ruta.",
        publicas: "Todavía no hay rutas públicas.",
        favoritas: "Todavía no tienes favoritas. Puedes guardarlas desde «Todas»."
    };
    vacio.textContent = estado.rutas.length
        ? "Ninguna ruta coincide con la búsqueda."
        : mensajesVacios[estado.filtro];
}

async function cargar(mensaje = "") {
    const carga = ++ultimaCarga;
    vacio.hidden = true;
    lista.setAttribute("aria-busy", "true");
    mostrar(estadoPagina, "Cargando rutas…", "info");
    try {
        const { rutas } = await api(`/api/rutas?alcance=${estado.filtro}`);
        if (carga !== ultimaCarga) return;
        estado.rutas = rutas;
        pintar();
        mostrar(estadoPagina, mensaje, "success");
    } catch (error) {
        if (carga !== ultimaCarga || sesionVencida(error)) return;
        lista.setAttribute("aria-busy", "false");
        mostrar(estadoPagina, mensajeDe(error));
    }
}

function elegirFiltro(filtro) {
    estado.filtro = filtro;
    estado.rutas = [];
    lista.replaceChildren();
    for (const boton of botonesFiltro) {
        boton.setAttribute("aria-pressed", String(boton.dataset.filtro === filtro));
    }
}

/* Crear y editar */
function abrirFormulario(ruta) {
    estado.editando = ruta || null;
    formRuta.reset();
    mostrar(estadoForm);
    $("#titulo-ruta").textContent = ruta ? "Editar ruta" : "Nueva ruta";
    if (ruta) {
        const campos = formRuta.elements;
        campos.nombre.value = ruta.nombre ?? "";
        campos.descripcion.value = ruta.descripcion ?? "";
        for (const campo of ["latitud_inicio", "longitud_inicio", "latitud_fin", "longitud_fin"]) {
            campos[campo].value = ruta[campo] ?? "";
        }
        campos.distancia_km.value = ruta.distancia_m === null ? "" : String(Number((ruta.distancia_m / 1000).toFixed(5)));
        campos.duracion_estimada_min.value = ruta.duracion_estimada_min ?? "";
        campos.dificultad.value = ruta.dificultad;
        campos.publica.checked = ruta.publica;
        campos.activa.checked = ruta.activa;
    }
    dialogoRuta.showModal();
}

function leerFormulario() {
    const campos = formRuta.elements;
    const numero = campo => campos[campo].value === "" ? null : Number(campos[campo].value);
    const km = numero("distancia_km");
    return {
        nombre: campos.nombre.value.trim(),
        descripcion: campos.descripcion.value.trim() || null,
        latitud_inicio: numero("latitud_inicio"),
        longitud_inicio: numero("longitud_inicio"),
        latitud_fin: numero("latitud_fin"),
        longitud_fin: numero("longitud_fin"),
        distancia_m: km === null ? null : Math.round(km * 1000 * 100) / 100,
        duracion_estimada_min: numero("duracion_estimada_min"),
        dificultad: campos.dificultad.value,
        publica: campos.publica.checked,
        activa: campos.activa.checked
    };
}

formRuta.addEventListener("submit", async evento => {
    evento.preventDefault();
    const guardar = $("#guardar-ruta");
    const edicion = estado.editando;
    guardar.disabled = true;
    mostrar(estadoForm);
    try {
        await api(edicion ? `/api/rutas/${edicion.id}` : "/api/rutas", {
            method: edicion ? "PUT" : "POST",
            data: leerFormulario()
        });
        dialogoRuta.close();
        if (!edicion) {
            $("#buscar").value = "";
            estado.busqueda = "";
            elegirFiltro("mias");
        }
        await cargar(edicion ? "Ruta actualizada." : "Ruta creada.");
    } catch (error) {
        if (sesionVencida(error)) return;
        mostrar(estadoForm, mensajeDe(error));
        if (error.status === 403 || error.status === 404) {
            // La ruta ya no existe o dejó de ser tuya: se cierra y se refresca la lista.
            dialogoRuta.close();
            await cargar();
            mostrar(estadoPagina, mensajeDe(error));
        }
    } finally {
        guardar.disabled = false;
    }
});

/* Borrar */
function abrirBorrado(ruta) {
    estado.borrando = ruta;
    mostrar(estadoBorrar);
    $("#texto-borrar").textContent = `Se borrará «${ruta.nombre}».`;
    dialogoBorrar.showModal();
}

formBorrar.addEventListener("submit", async evento => {
    evento.preventDefault();
    const ruta = estado.borrando;
    if (!ruta) return;
    const confirmar = $("#confirmar-borrar");
    confirmar.disabled = true;
    mostrar(estadoBorrar);
    try {
        await api(`/api/rutas/${ruta.id}`, { method: "DELETE" });
        dialogoBorrar.close();
        await cargar("Ruta borrada.");
    } catch (error) {
        if (sesionVencida(error)) return;
        mostrar(estadoBorrar, mensajeDe(error));
        if (error.status === 403 || error.status === 404) {
            dialogoBorrar.close();
            await cargar();
            mostrar(estadoPagina, mensajeDe(error));
        }
    } finally {
        confirmar.disabled = false;
    }
});

async function cambiarFavorita(ruta, accion) {
    accion.disabled = true;
    try {
        await api(`/api/rutas/${ruta.id}/favorita`, { method: ruta.es_favorita ? "DELETE" : "PUT" });
        await cargar(ruta.es_favorita ? "Quitaste la ruta de favoritas." : "Guardaste la ruta en favoritas.");
    } catch (error) {
        if (!sesionVencida(error)) mostrar(estadoPagina, mensajeDe(error));
    } finally {
        accion.disabled = false;
    }
}

/* Eventos de la página */
$("#nueva-ruta").addEventListener("click", () => abrirFormulario(null));
$("#cancelar-ruta").addEventListener("click", () => dialogoRuta.close());
$("#cancelar-borrar").addEventListener("click", () => dialogoBorrar.close());

lista.addEventListener("click", evento => {
    const accion = evento.target.closest("button[data-accion]");
    if (!accion) return;
    const ruta = estado.rutas.find(actual => actual.id === accion.closest("article").dataset.id);
    if (!ruta) return;
    if (accion.dataset.accion === "editar") abrirFormulario(ruta);
    if (accion.dataset.accion === "borrar") abrirBorrado(ruta);
    if (accion.dataset.accion === "favorita") cambiarFavorita(ruta, accion);
});

for (const filtro of botonesFiltro) {
    filtro.addEventListener("click", () => {
        elegirFiltro(filtro.dataset.filtro);
        cargar();
    });
}

$("#buscar").addEventListener("input", evento => {
    estado.busqueda = evento.target.value;
    if (lista.getAttribute("aria-busy") !== "true") pintar();
});

cargar();
