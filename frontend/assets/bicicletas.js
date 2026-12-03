import { api } from "./api.js";

const statusEl = document.querySelector("#bici-status");
const form = document.querySelector("#bici-form");
const formTitle = document.querySelector("#form-title");
const btnSubmit = document.querySelector("#btn-submit");
const btnCancelar = document.querySelector("#btn-cancelar");
const listaEl = document.querySelector("#lista-bicicletas");
const logoutBtn = document.querySelector("#logout");

const fields = {
    id: document.querySelector("#bicicleta_id"),
    nombre: document.querySelector("#nombre"),
    tipo: document.querySelector("#tipo"),
    marca: document.querySelector("#marca"),
    modelo: document.querySelector("#modelo"),
    rodada: document.querySelector("#rodada"),
    activa: document.querySelector("#activa"),
};

function setStatus(msg, kind = "error") {
    statusEl.textContent = msg;
    if (msg && kind === "success") {
        statusEl.dataset.kind = "success";
    } else {
        delete statusEl.dataset.kind;
    }
}

function resetForm() {
    form.reset();
    fields.id.value = "";
    fields.activa.checked = true;
    formTitle.textContent = "Registrar nueva bicicleta";
    btnSubmit.textContent = "Guardar bicicleta";
    btnCancelar.hidden = true;
}

function cargarEnFormulario(bici) {
    fields.id.value = bici.bicicleta_id;
    fields.nombre.value = bici.nombre ?? "";
    fields.tipo.value = bici.tipo;
    fields.marca.value = bici.marca ?? "";
    fields.modelo.value = bici.modelo ?? "";
    fields.rodada.value = bici.rodada ?? "";
    fields.activa.checked = Boolean(bici.activa);

    formTitle.textContent = `Editando bicicleta #${bici.bicicleta_id}`;
    btnSubmit.textContent = "Actualizar bicicleta";
    btnCancelar.hidden = false;
    fields.nombre.focus();
}

function renderBicicletas(bicicletas) {
    listaEl.replaceChildren();

    if (!bicicletas.length) {
        const empty = document.createElement("p");
        empty.textContent = "Aún no tienes bicicletas registradas.";
        listaEl.appendChild(empty);
        return;
    }

    for (const bici of bicicletas) {
        const card = document.createElement("article");
        card.className = "card";

        const title = document.createElement("h3");
        title.textContent = bici.nombre || `Bicicleta ${bici.tipo}`;

        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = bici.activa ? "Activa" : "Inactiva";

        const detalles = document.createElement("p");
        const specs = [
            `Tipo: ${bici.tipo}`,
            bici.marca ? `Marca: ${bici.marca}` : null,
            bici.modelo ? `Modelo: ${bici.modelo}` : null,
            bici.rodada ? `Rodada: ${bici.rodada}` : null,
        ].filter(Boolean);
        detalles.textContent = specs.join(" · ");

        const acciones = document.createElement("div");
        acciones.className = "actions-row";

        const btnEditar = document.createElement("button");
        btnEditar.type = "button";
        btnEditar.className = "secondary";
        btnEditar.textContent = "Editar";
        btnEditar.addEventListener("click", () => cargarEnFormulario(bici));

        const btnEliminar = document.createElement("button");
        btnEliminar.type = "button";
        btnEliminar.className = "secondary";
        btnEliminar.textContent = "Eliminar";
        btnEliminar.addEventListener("click", () => eliminarBicicleta(bici));

        acciones.append(btnEditar, btnEliminar);
        card.append(title, badge, detalles, acciones);
        listaEl.appendChild(card);
    }
}

async function cargarBicicletas() {
    try {
        const data = await api("/api/bicicletas");
        renderBicicletas(data.bicicletas || []);
    } catch (error) {
        setStatus(error.message, "error");
    }
}

async function eliminarBicicleta(bici) {
    const etiqueta = bici.nombre || `#${bici.bicicleta_id}`;
    if (!confirm(`¿Seguro que deseas eliminar "${etiqueta}"?`)) {
        return;
    }

    try {
        const res = await api(`/api/bicicletas/${bici.bicicleta_id}`, {
            method: "DELETE",
        });
        setStatus(res.mensaje || "Bicicleta eliminada.", "success");
        if (fields.id.value === String(bici.bicicleta_id)) {
            resetForm();
        }
        await cargarBicicletas();
    } catch (error) {
        setStatus(error.message, "error");
    }
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    btnSubmit.disabled = true;

    const payload = {
        nombre: fields.nombre.value || null,
        tipo: fields.tipo.value,
        marca: fields.marca.value || null,
        modelo: fields.modelo.value || null,
        rodada: fields.rodada.value || null,
        activa: fields.activa.checked,
    };

    const id = fields.id.value;
    const url = id ? `/api/bicicletas/${id}` : "/api/bicicletas";
    const method = id ? "PUT" : "POST";

    try {
        await api(url, {
            method,
            body: JSON.stringify(payload),
        });
        setStatus(
            id ? "Bicicleta actualizada correctamente." : "Bicicleta registrada correctamente.",
            "success"
        );
        resetForm();
        await cargarBicicletas();
    } catch (error) {
        setStatus(error.message, "error");
    } finally {
        btnSubmit.disabled = false;
    }
});

btnCancelar.addEventListener("click", () => {
    resetForm();
    setStatus("");
});

logoutBtn.addEventListener("click", async () => {
    logoutBtn.disabled = true;
    try {
        await api("/api/auth/logout", { method: "POST" });
        location.replace("/login");
    } catch (error) {
        setStatus(error.message, "error");
        logoutBtn.disabled = false;
    }
});

cargarBicicletas();
