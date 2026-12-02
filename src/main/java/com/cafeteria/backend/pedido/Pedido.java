package com.cafeteria.backend.pedido;

import com.cafeteria.backend.mesa.Mesa;
import com.cafeteria.backend.seguridad.Cuenta;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/** Pedido de una mesa. El total lo calcula siempre el servidor a partir de sus lineas. */
@Entity
@Table(name = "pedidos")
public class Pedido {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Numero de la nota de venta (NV-000001). Se asigna al cobrar. */
    @Column(unique = true, length = 20)
    private String numero;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "mesa_id", nullable = false)
    private Mesa mesa;

    /** Empleado o administrador que atendio la mesa. */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "cuenta_id", nullable = false)
    private Cuenta atendidoPor;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private EstadoPedido estado;

    @Column(nullable = false, precision = 8, scale = 2)
    private BigDecimal total = BigDecimal.ZERO;

    @Enumerated(EnumType.STRING)
    @Column(name = "metodo_pago", length = 20)
    private MetodoPago metodoPago;

    @Column(name = "abierto_en", nullable = false)
    private LocalDateTime abiertoEn;

    @Column(name = "cerrado_en")
    private LocalDateTime cerradoEn;

    @OneToMany(mappedBy = "pedido", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id")
    private List<PedidoItem> items = new ArrayList<>();

    protected Pedido() {
    }

    public Pedido(Mesa mesa, Cuenta atendidoPor, LocalDateTime abiertoEn) {
        this.mesa = mesa;
        this.atendidoPor = atendidoPor;
        this.abiertoEn = abiertoEn;
        this.estado = EstadoPedido.ABIERTO;
    }

    /** Fija la cantidad de un producto: 0 lo quita del pedido. */
    void fijarCantidad(Long productoId, String nombre, BigDecimal precio, int cantidad) {
        Optional<PedidoItem> linea = items.stream().filter(i -> i.getProductoId().equals(productoId)).findFirst();
        if (cantidad == 0) {
            linea.ifPresent(items::remove);
        } else if (linea.isPresent()) {
            linea.get().setCantidad(cantidad);
        } else {
            items.add(new PedidoItem(this, productoId, nombre, precio, cantidad));
        }
        total = items.stream().map(PedidoItem::getSubtotal).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    void cerrar(EstadoPedido estado, MetodoPago metodo, LocalDateTime cuando) {
        this.estado = estado;
        this.metodoPago = metodo;
        this.cerradoEn = cuando;
    }

    void setNumero(String numero) { this.numero = numero; }

    public Long getId() { return id; }
    public String getNumero() { return numero; }
    public Mesa getMesa() { return mesa; }
    public Cuenta getAtendidoPor() { return atendidoPor; }
    public EstadoPedido getEstado() { return estado; }
    public BigDecimal getTotal() { return total; }
    public MetodoPago getMetodoPago() { return metodoPago; }
    public LocalDateTime getAbiertoEn() { return abiertoEn; }
    public LocalDateTime getCerradoEn() { return cerradoEn; }
    public List<PedidoItem> getItems() { return items; }
}
