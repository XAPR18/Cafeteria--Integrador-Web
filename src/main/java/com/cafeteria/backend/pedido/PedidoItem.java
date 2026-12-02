package com.cafeteria.backend.pedido;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;

/** Linea de un pedido. Guarda nombre y precio del momento de la venta (la carta puede cambiar despues). */
@Entity
@Table(name = "pedido_items")
public class PedidoItem {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "pedido_id", nullable = false)
    private Pedido pedido;

    @Column(name = "producto_id", nullable = false)
    private Long productoId;

    @Column(nullable = false, length = 80)
    private String nombre;

    @Column(name = "precio_unitario", nullable = false, precision = 6, scale = 2)
    private BigDecimal precioUnitario;

    @Column(nullable = false)
    private int cantidad;

    @Column(nullable = false, precision = 8, scale = 2)
    private BigDecimal subtotal;

    protected PedidoItem() {
    }

    PedidoItem(Pedido pedido, Long productoId, String nombre, BigDecimal precioUnitario, int cantidad) {
        this.pedido = pedido;
        this.productoId = productoId;
        this.nombre = nombre;
        this.precioUnitario = precioUnitario;
        setCantidad(cantidad);
    }

    void setCantidad(int cantidad) {
        this.cantidad = cantidad;
        this.subtotal = precioUnitario.multiply(BigDecimal.valueOf(cantidad));
    }

    public Long getId() { return id; }
    public Long getProductoId() { return productoId; }
    public String getNombre() { return nombre; }
    public BigDecimal getPrecioUnitario() { return precioUnitario; }
    public int getCantidad() { return cantidad; }
    public BigDecimal getSubtotal() { return subtotal; }
}
