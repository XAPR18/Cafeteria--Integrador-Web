package com.cafeteria.backend.pedido;

/** Un pedido nace ABIERTO, se cobra (PAGADO) o se anula (ANULADO). Los dos ultimos son definitivos. */
public enum EstadoPedido {
    ABIERTO,
    PAGADO,
    ANULADO
}
