package com.cafeteria.backend.pedido;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class PedidoIntegracionTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    private Cookie login(String email, String clave) throws Exception {
        return mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "clave", clave))))
                .andExpect(status().isOk()).andReturn().getResponse().getCookie("CAFE_TOKEN");
    }

    private Cookie admin() throws Exception {
        return login("admin@cafecatorce.local", "Cafe14.Local!2026");
    }

    private Cookie empleadoNuevo() throws Exception {
        String email = "empleado-" + UUID.randomUUID() + "@cafe.test";
        mvc.perform(post("/api/cuentas").cookie(admin()).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("nombre", "Empleada Caja", "email", email,
                        "clave", "Empleado.Caja!2026", "rol", "EMPLEADO"))))
                .andExpect(status().isCreated());
        return login(email, "Empleado.Caja!2026");
    }

    private JsonNode leer(String cuerpo) throws Exception {
        return json.readTree(cuerpo);
    }

    private JsonNode mesaLibre(Cookie quien) throws Exception {
        JsonNode mesas = leer(mvc.perform(get("/api/mesas").cookie(quien)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        JsonNode abiertos = leer(mvc.perform(get("/api/pedidos/abiertos").cookie(quien))
                .andReturn().getResponse().getContentAsString());
        for (JsonNode m : mesas) {
            boolean ocupada = false;
            for (JsonNode p : abiertos) ocupada |= p.get("mesaId").asLong() == m.get("id").asLong();
            if (!ocupada) return m;
        }
        throw new IllegalStateException("No quedan mesas libres para la prueba");
    }

    private JsonNode productos() throws Exception {
        return leer(mvc.perform(get("/api/catalogo/productos")).andReturn().getResponse().getContentAsString());
    }

    private JsonNode abrir(Cookie quien, long mesaId, int esperado) throws Exception {
        return leer(mvc.perform(post("/api/pedidos").cookie(quien).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"mesaId\":" + mesaId + "}")).andExpect(status().is(esperado))
                .andReturn().getResponse().getContentAsString());
    }

    private JsonNode fijar(Cookie quien, long pedidoId, long productoId, int cantidad, int esperado) throws Exception {
        return leer(mvc.perform(put("/api/pedidos/" + pedidoId + "/items").cookie(quien).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"productoId\":" + productoId + ",\"cantidad\":" + cantidad + "}"))
                .andExpect(status().is(esperado)).andReturn().getResponse().getContentAsString());
    }

    @Test
    void elEmpleadoRegistraCobraYEmiteNotaDeVenta() throws Exception {
        Cookie empleado = empleadoNuevo();
        JsonNode mesa = mesaLibre(empleado);
        long mesaId = mesa.get("id").asLong();
        JsonNode carta = productos();
        JsonNode cafe = carta.get(0);
        JsonNode pan = carta.get(1);

        JsonNode pedido = abrir(empleado, mesaId, 201);
        long id = pedido.get("id").asLong();
        assertThat(pedido.get("estado").asText()).isEqualTo("ABIERTO");
        assertThat(pedido.get("atendidoPor").asText()).isEqualTo("Empleada Caja");
        // la mesa queda ocupada y no admite un segundo pedido abierto
        mvc.perform(get("/api/mesas").cookie(empleado)).andExpect(status().isOk());
        abrir(empleado, mesaId, 400);

        fijar(empleado, id, cafe.get("id").asLong(), 2, 200);
        JsonNode conPan = fijar(empleado, id, pan.get("id").asLong(), 3, 200);
        BigDecimal esperado = new BigDecimal(cafe.get("precio").asText()).multiply(BigDecimal.valueOf(2))
                .add(new BigDecimal(pan.get("precio").asText()).multiply(BigDecimal.valueOf(3)));
        assertThat(new BigDecimal(conPan.get("total").asText())).isEqualByComparingTo(esperado);
        assertThat(conPan.get("unidades").asInt()).isEqualTo(5);

        // cambiar la cantidad reemplaza (no suma) y 0 quita la linea
        JsonNode menos = fijar(empleado, id, pan.get("id").asLong(), 0, 200);
        assertThat(menos.get("items")).hasSize(1);
        fijar(empleado, id, pan.get("id").asLong(), 1, 200);
        fijar(empleado, id, cafe.get("id").asLong(), 100, 400);   // tope por producto
        fijar(empleado, id, 999_999L, 1, 404);                    // producto inexistente

        mvc.perform(post("/api/pedidos/" + id + "/cobrar").cookie(empleado).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"metodoPago\":\"YAPE_PLIN\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("PAGADO"))
                .andExpect(jsonPath("$.numero").value(String.format("NV-%06d", id)))
                .andExpect(jsonPath("$.metodoPago").value("YAPE_PLIN"));

        // cobrado ya no se modifica y la mesa vuelve a estar libre para otro pedido
        fijar(empleado, id, cafe.get("id").asLong(), 1, 400);
        long otro = abrir(empleado, mesaId, 201).get("id").asLong();
        mvc.perform(post("/api/pedidos/" + otro + "/cobrar").cookie(empleado).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"metodoPago\":\"EFECTIVO\"}"))
                .andExpect(status().isBadRequest()); // pedido vacio
        mvc.perform(post("/api/pedidos/" + otro + "/anular").cookie(empleado).with(csrf()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.estado").value("ANULADO"));

        // la nota de venta aparece en las del dia
        JsonNode delDia = leer(mvc.perform(get("/api/pedidos").cookie(empleado)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        boolean esta = false;
        for (JsonNode p : delDia) esta |= p.get("id").asLong() == id;
        assertThat(esta).isTrue();
    }

    @Test
    void soloElAdministradorVeElResumenDeVentas() throws Exception {
        Cookie empleado = empleadoNuevo();
        long mesaId = mesaLibre(empleado).get("id").asLong();
        JsonNode cafe = productos().get(0);
        long id = abrir(empleado, mesaId, 201).get("id").asLong();
        fijar(empleado, id, cafe.get("id").asLong(), 4, 200);
        mvc.perform(post("/api/pedidos/" + id + "/cobrar").cookie(empleado).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"metodoPago\":\"EFECTIVO\"}")).andExpect(status().isOk());

        mvc.perform(get("/api/ventas/resumen").cookie(empleado)).andExpect(status().isForbidden());
        JsonNode resumen = leer(mvc.perform(get("/api/ventas/resumen").cookie(admin())).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertThat(resumen.get("ultimos7Dias")).hasSize(7);
        assertThat(resumen.get("pedidosHoy").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(new BigDecimal(resumen.get("totalHoy").asText())).isPositive();
        assertThat(resumen.get("masVendidos").size()).isGreaterThanOrEqualTo(1);
        assertThat(resumen.get("porSeccion").size()).isGreaterThanOrEqualTo(1);
    }

    @Test
    void visitantesYClientesNoRegistranPedidos() throws Exception {
        mvc.perform(get("/api/pedidos/abiertos")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/pedidos").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"mesaId\":1}"))
                .andExpect(status().isUnauthorized());
    }
}
