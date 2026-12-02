package com.cafeteria.backend.pedido;

import com.cafeteria.backend.common.RecursoNoEncontradoException;
import com.cafeteria.backend.common.ReglaNegocioException;
import com.cafeteria.backend.mesa.EstadoMesa;
import com.cafeteria.backend.mesa.Mesa;
import com.cafeteria.backend.mesa.MesaJpaRepository;
import com.cafeteria.backend.pedido.dto.PedidoDtos.PedidoRespuesta;
import com.cafeteria.backend.pedido.dto.PedidoDtos.ProductoVendido;
import com.cafeteria.backend.pedido.dto.PedidoDtos.ResumenVentas;
import com.cafeteria.backend.pedido.dto.PedidoDtos.VentaDia;
import com.cafeteria.backend.pedido.dto.PedidoDtos.VentaSeccion;
import com.cafeteria.backend.producto.Producto;
import com.cafeteria.backend.producto.ProductoJpaRepository;
import com.cafeteria.backend.seccion.Seccion;
import com.cafeteria.backend.seccion.SeccionJpaRepository;
import com.cafeteria.backend.seguridad.Cuenta;
import com.cafeteria.backend.seguridad.CuentaRepositorio;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Pedidos de mesa y nota de venta. Reglas:
 * una mesa tiene a lo sumo un pedido abierto; solo se venden productos disponibles;
 * el precio y el total los pone el servidor; abrir ocupa la mesa y cobrar o anular la libera.
 */
@Service
@Transactional
public class PedidoServicio {
    private final PedidoRepositorio pedidos;
    private final MesaJpaRepository mesas;
    private final ProductoJpaRepository productos;
    private final SeccionJpaRepository secciones;
    private final CuentaRepositorio cuentas;
    private final Clock reloj;

    public PedidoServicio(PedidoRepositorio pedidos, MesaJpaRepository mesas, ProductoJpaRepository productos,
                          SeccionJpaRepository secciones, CuentaRepositorio cuentas, Clock reloj) {
        this.pedidos = pedidos;
        this.mesas = mesas;
        this.productos = productos;
        this.secciones = secciones;
        this.cuentas = cuentas;
        this.reloj = reloj;
    }

    @Transactional(readOnly = true)
    public List<PedidoRespuesta> abiertos() {
        return pedidos.conEstado(EstadoPedido.ABIERTO).stream().map(PedidoRespuesta::de).toList();
    }

    @Transactional(readOnly = true)
    public PedidoRespuesta obtener(Long id) {
        return PedidoRespuesta.de(buscar(id));
    }

    /** Notas de venta emitidas en un dia (para reimprimir). */
    @Transactional(readOnly = true)
    public List<PedidoRespuesta> pagadosDel(LocalDate dia) {
        return pedidos.pagadosEntre(dia.atStartOfDay(), dia.plusDays(1).atStartOfDay()).stream()
                .map(PedidoRespuesta::de).toList();
    }

    public PedidoRespuesta abrir(Long mesaId, String emailPersonal) {
        // Bloquea la fila de la mesa: dos empleados que abren la misma mesa a la vez se atienden en orden.
        Mesa mesa = mesas.bloquear(mesaId).orElseThrow(() -> RecursoNoEncontradoException.de("mesa", mesaId));
        if (pedidos.existsByMesaIdAndEstado(mesaId, EstadoPedido.ABIERTO)) {
            throw new ReglaNegocioException("La mesa " + mesa.getNumero() + " ya tiene un pedido abierto");
        }
        Cuenta personal = cuentas.findByEmail(emailPersonal)
                .orElseThrow(() -> new RecursoNoEncontradoException("No se encontro la cuenta del personal"));
        mesa.setEstado(EstadoMesa.OCUPADA);
        Pedido pedido = pedidos.save(new Pedido(mesa, personal, LocalDateTime.now(reloj)));
        return PedidoRespuesta.de(pedido);
    }

    public PedidoRespuesta fijarCantidad(Long pedidoId, Long productoId, int cantidad) {
        Pedido pedido = abierto(pedidoId);
        Producto producto = productos.findById(productoId)
                .orElseThrow(() -> RecursoNoEncontradoException.de("producto", productoId));
        boolean yaEsta = pedido.getItems().stream().anyMatch(i -> i.getProductoId().equals(productoId));
        // Un producto agotado no se puede agregar, pero si quitar o reducir si ya estaba en el pedido.
        if (!producto.isDisponible() && !yaEsta && cantidad > 0) {
            throw new ReglaNegocioException(producto.getNombre() + " no esta disponible ahora");
        }
        pedido.fijarCantidad(productoId, producto.getNombre(), producto.getPrecio(), cantidad);
        return PedidoRespuesta.de(pedidos.saveAndFlush(pedido));
    }

    public PedidoRespuesta cobrar(Long pedidoId, MetodoPago metodo) {
        Pedido pedido = abierto(pedidoId);
        if (pedido.getItems().isEmpty()) {
            throw new ReglaNegocioException("No se puede cobrar un pedido sin productos");
        }
        pedido.cerrar(EstadoPedido.PAGADO, metodo, LocalDateTime.now(reloj));
        pedido.setNumero(String.format("NV-%06d", pedido.getId()));
        pedido.getMesa().setEstado(EstadoMesa.DISPONIBLE);
        return PedidoRespuesta.de(pedido);
    }

    public PedidoRespuesta anular(Long pedidoId) {
        Pedido pedido = abierto(pedidoId);
        pedido.cerrar(EstadoPedido.ANULADO, null, LocalDateTime.now(reloj));
        pedido.getMesa().setEstado(EstadoMesa.DISPONIBLE);
        return PedidoRespuesta.de(pedido);
    }

    // ------------------------------------------------------------------ estadisticas

    /** Resumen del panel de ventas: hoy, los ultimos 7 dias, productos y secciones mas vendidos. */
    @Transactional(readOnly = true)
    public ResumenVentas resumen() {
        LocalDate hoy = LocalDate.now(reloj);
        LocalDate desde = hoy.minusDays(6);
        List<Pedido> semana = pedidos.pagadosEntre(desde.atStartOfDay(), hoy.plusDays(1).atStartOfDay());
        List<Pedido> deHoy = semana.stream().filter(p -> p.getCerradoEn().toLocalDate().equals(hoy)).toList();

        Map<LocalDate, List<Pedido>> porDia = semana.stream()
                .collect(Collectors.groupingBy(p -> p.getCerradoEn().toLocalDate()));
        List<VentaDia> dias = new ArrayList<>();
        for (LocalDate d = desde; !d.isAfter(hoy); d = d.plusDays(1)) {
            List<Pedido> lista = porDia.getOrDefault(d, List.of());
            dias.add(new VentaDia(d, suma(lista), lista.size()));
        }

        // Productos y secciones de la semana; los nombres salen de la linea (precio y nombre del momento).
        Map<Long, Producto> catalogo = productos.findAll().stream()
                .collect(Collectors.toMap(Producto::getId, Function.identity()));
        Map<Long, String> nombresSeccion = secciones.findAll().stream()
                .collect(Collectors.toMap(Seccion::getId, Seccion::getNombre));
        Map<Long, ProductoVendido> vendidos = new LinkedHashMap<>();
        Map<String, VentaSeccion> porSeccion = new LinkedHashMap<>();
        semana.stream().flatMap(p -> p.getItems().stream()).forEach(i -> {
            vendidos.merge(i.getProductoId(),
                    new ProductoVendido(i.getProductoId(), i.getNombre(), i.getCantidad(), i.getSubtotal()),
                    (a, b) -> new ProductoVendido(a.productoId(), a.nombre(), a.unidades() + b.unidades(),
                            a.total().add(b.total())));
            Producto prod = catalogo.get(i.getProductoId());
            String seccion = prod == null ? "Otros" : nombresSeccion.getOrDefault(prod.getSeccionId(), "Otros");
            porSeccion.merge(seccion, new VentaSeccion(seccion, i.getCantidad(), i.getSubtotal()),
                    (a, b) -> new VentaSeccion(a.seccion(), a.unidades() + b.unidades(), a.total().add(b.total())));
        });

        BigDecimal totalSemana = suma(semana);
        BigDecimal ticket = semana.isEmpty() ? BigDecimal.ZERO
                : totalSemana.divide(BigDecimal.valueOf(semana.size()), 2, RoundingMode.HALF_UP);
        return new ResumenVentas(hoy, suma(deHoy), deHoy.size(), totalSemana, semana.size(), ticket,
                pedidos.conEstado(EstadoPedido.ABIERTO).size(),
                dias,
                vendidos.values().stream()
                        .sorted(Comparator.comparingInt(ProductoVendido::unidades).reversed()
                                .thenComparing(ProductoVendido::total, Comparator.reverseOrder()))
                        .limit(8).toList(),
                porSeccion.values().stream().sorted(Comparator.comparing(VentaSeccion::total).reversed()).toList(),
                deHoy.stream().map(PedidoRespuesta::de).toList());
    }

    // ------------------------------------------------------------------ apoyo

    private Pedido buscar(Long id) {
        return pedidos.completo(id).orElseThrow(() -> RecursoNoEncontradoException.de("pedido", id));
    }

    private Pedido abierto(Long id) {
        Pedido pedido = buscar(id);
        if (pedido.getEstado() != EstadoPedido.ABIERTO) {
            throw new ReglaNegocioException("El pedido ya fue " + (pedido.getEstado() == EstadoPedido.PAGADO
                    ? "cobrado" : "anulado") + " y no se puede modificar");
        }
        return pedido;
    }

    private static BigDecimal suma(List<Pedido> lista) {
        return lista.stream().map(Pedido::getTotal).reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
