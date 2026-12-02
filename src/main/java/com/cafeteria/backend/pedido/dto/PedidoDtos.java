package com.cafeteria.backend.pedido.dto;

import com.cafeteria.backend.pedido.EstadoPedido;
import com.cafeteria.backend.pedido.MetodoPago;
import com.cafeteria.backend.pedido.Pedido;
import com.cafeteria.backend.pedido.PedidoItem;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** Contratos JSON del modulo de pedidos y ventas. */
public final class PedidoDtos {
    private PedidoDtos() {
    }

    public record AbrirPedido(@NotNull(message = "Elige una mesa") Long mesaId) {
    }

    /** Cantidad final del producto en el pedido; 0 lo quita. */
    public record CantidadItem(
            @NotNull(message = "Elige un producto") Long productoId,
            @NotNull(message = "Indica la cantidad")
            @Min(value = 0, message = "La cantidad no puede ser negativa")
            @Max(value = 99, message = "La cantidad maxima por producto es 99") Integer cantidad) {
    }

    public record Cobro(@NotNull(message = "Elige el metodo de pago") MetodoPago metodoPago) {
    }

    public record ItemRespuesta(Long productoId, String nombre, BigDecimal precioUnitario, int cantidad,
                                BigDecimal subtotal) {
        static ItemRespuesta de(PedidoItem i) {
            return new ItemRespuesta(i.getProductoId(), i.getNombre(), i.getPrecioUnitario(), i.getCantidad(),
                    i.getSubtotal());
        }
    }

    public record PedidoRespuesta(
            Long id,
            String numero,
            Long mesaId,
            Integer mesaNumero,
            EstadoPedido estado,
            BigDecimal total,
            MetodoPago metodoPago,
            String atendidoPor,
            LocalDateTime abiertoEn,
            LocalDateTime cerradoEn,
            int unidades,
            List<ItemRespuesta> items) {
        public static PedidoRespuesta de(Pedido p) {
            List<ItemRespuesta> items = p.getItems().stream().map(ItemRespuesta::de).toList();
            int unidades = items.stream().mapToInt(ItemRespuesta::cantidad).sum();
            return new PedidoRespuesta(p.getId(), p.getNumero(), p.getMesa().getId(), p.getMesa().getNumero(),
                    p.getEstado(), p.getTotal(), p.getMetodoPago(), p.getAtendidoPor().getNombre(),
                    p.getAbiertoEn(), p.getCerradoEn(), unidades, items);
        }
    }

    // ------------------------------------------------------------ estadisticas del administrador

    public record VentaDia(LocalDate fecha, BigDecimal total, int pedidos) {
    }

    public record ProductoVendido(Long productoId, String nombre, int unidades, BigDecimal total) {
    }

    public record VentaSeccion(String seccion, int unidades, BigDecimal total) {
    }

    public record ResumenVentas(
            LocalDate fecha,
            BigDecimal totalHoy,
            int pedidosHoy,
            BigDecimal totalSemana,
            int pedidosSemana,
            BigDecimal ticketPromedio,
            int mesasAtendiendo,
            List<VentaDia> ultimos7Dias,
            List<ProductoVendido> masVendidos,
            List<VentaSeccion> porSeccion,
            List<PedidoRespuesta> ventasHoy) {
    }
}
