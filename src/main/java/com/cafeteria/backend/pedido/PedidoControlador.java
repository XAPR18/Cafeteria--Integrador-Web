package com.cafeteria.backend.pedido;

import com.cafeteria.backend.pedido.dto.PedidoDtos.AbrirPedido;
import com.cafeteria.backend.pedido.dto.PedidoDtos.CantidadItem;
import com.cafeteria.backend.pedido.dto.PedidoDtos.Cobro;
import com.cafeteria.backend.pedido.dto.PedidoDtos.PedidoRespuesta;
import com.cafeteria.backend.pedido.dto.PedidoDtos.ResumenVentas;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@Tag(name = "Pedidos y ventas", description = "El personal registra pedidos por mesa y emite la nota de venta; el administrador ve las ventas")
public class PedidoControlador {
    private final PedidoServicio servicio;
    private final Clock reloj;

    public PedidoControlador(PedidoServicio servicio, Clock reloj) {
        this.servicio = servicio;
        this.reloj = reloj;
    }

    @GetMapping("/pedidos/abiertos")
    @Operation(summary = "ADMIN/EMPLEADO: pedidos abiertos (mesas que se estan atendiendo)")
    public List<PedidoRespuesta> abiertos() {
        return servicio.abiertos();
    }

    @GetMapping("/pedidos")
    @Operation(summary = "ADMIN/EMPLEADO: notas de venta emitidas en un dia (por defecto, hoy)")
    public List<PedidoRespuesta> pagados(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fecha) {
        return servicio.pagadosDel(fecha != null ? fecha : LocalDate.now(reloj));
    }

    @GetMapping("/pedidos/{id}")
    @Operation(summary = "ADMIN/EMPLEADO: un pedido con sus lineas")
    public PedidoRespuesta obtener(@PathVariable Long id) {
        return servicio.obtener(id);
    }

    @PostMapping("/pedidos")
    @Operation(summary = "ADMIN/EMPLEADO: abrir un pedido para una mesa (la mesa pasa a OCUPADA)")
    public ResponseEntity<PedidoRespuesta> abrir(@Valid @RequestBody AbrirPedido solicitud, Authentication auth) {
        PedidoRespuesta creado = servicio.abrir(solicitud.mesaId(), auth.getName());
        return ResponseEntity.created(URI.create("/api/pedidos/" + creado.id())).body(creado);
    }

    @PutMapping("/pedidos/{id}/items")
    @Operation(summary = "ADMIN/EMPLEADO: fijar la cantidad de un producto en el pedido (0 lo quita)")
    public PedidoRespuesta fijarCantidad(@PathVariable Long id, @Valid @RequestBody CantidadItem item) {
        return servicio.fijarCantidad(id, item.productoId(), item.cantidad());
    }

    @PostMapping("/pedidos/{id}/cobrar")
    @Operation(summary = "ADMIN/EMPLEADO: cobrar el pedido y emitir la nota de venta (la mesa queda libre)")
    public PedidoRespuesta cobrar(@PathVariable Long id, @Valid @RequestBody Cobro cobro) {
        return servicio.cobrar(id, cobro.metodoPago());
    }

    @PostMapping("/pedidos/{id}/anular")
    @Operation(summary = "ADMIN/EMPLEADO: anular un pedido abierto (la mesa queda libre)")
    public PedidoRespuesta anular(@PathVariable Long id) {
        return servicio.anular(id);
    }

    @GetMapping("/ventas/resumen")
    @Operation(summary = "ADMIN: ventas de hoy y de los ultimos 7 dias, productos y secciones mas vendidos")
    public ResumenVentas resumen() {
        return servicio.resumen();
    }
}
