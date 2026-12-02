package com.cafeteria.backend.pedido;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PedidoRepositorio extends JpaRepository<Pedido, Long> {

    boolean existsByMesaIdAndEstado(Long mesaId, EstadoPedido estado);

    @Query("select distinct p from Pedido p join fetch p.mesa join fetch p.atendidoPor left join fetch p.items where p.id = :id")
    Optional<Pedido> completo(@Param("id") Long id);

    @Query("""
            select distinct p from Pedido p join fetch p.mesa join fetch p.atendidoPor left join fetch p.items
            where p.estado = :estado order by p.abiertoEn""")
    List<Pedido> conEstado(@Param("estado") EstadoPedido estado);

    /** Pedidos cobrados en un rango [desde, hasta): base de la nota de venta del dia y de las estadisticas. */
    @Query("""
            select distinct p from Pedido p join fetch p.mesa join fetch p.atendidoPor left join fetch p.items
            where p.estado = com.cafeteria.backend.pedido.EstadoPedido.PAGADO
              and p.cerradoEn >= :desde and p.cerradoEn < :hasta order by p.cerradoEn desc""")
    List<Pedido> pagadosEntre(@Param("desde") LocalDateTime desde, @Param("hasta") LocalDateTime hasta);

    boolean existsByMesaId(Long mesaId);
}
