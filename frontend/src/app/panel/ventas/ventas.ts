import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { Pedido, ResumenVentas } from '../../core/modelos';
import { METODOS_PAGO, SOLES, fechaCorta, fechaLarga, mensajeDeError } from '../../core/textos';
import { NotaVenta } from '../pedidos/nota-venta';

/** Panel de ventas del administrador: hoy, últimos 7 días, productos y secciones más vendidos. */
@Component({
  selector: 'app-ventas',
  imports: [RouterLink, NotaVenta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../panel.css',
  template: `
    <div class="encabezado">
      <div><h1>Ventas</h1><p>{{ r() ? fechaLarga(r()!.fecha) : 'Cargando…' }} · notas de venta cobradas.</p></div>
      <div style="display: flex; gap: .5rem">
        <button type="button" class="btn btn--borde" (click)="cargar()"><i class="fa-solid fa-rotate"></i> Actualizar</button>
        <a routerLink="/admin/pedidos" class="btn btn--oscuro"><i class="fa-solid fa-cash-register"></i> Registrar pedido</a>
      </div>
    </div>

    @if (error(); as e) {
      <div class="alerta alerta--error"><i class="fa-solid fa-circle-exclamation"></i>{{ e }}</div>
    } @else {
      <div class="kpis">
        <div class="tarjeta kpi"><div class="kpi__icono"><i class="fa-solid fa-sack-dollar"></i></div>
          <div><strong class="num">{{ r() ? soles(r()!.totalHoy) : '—' }}</strong><span>Ventas de hoy</span></div></div>
        <div class="tarjeta kpi"><div class="kpi__icono" style="background: var(--info-bg); color: var(--info)"><i class="fa-solid fa-receipt"></i></div>
          <div><strong class="num">{{ r()?.pedidosHoy ?? '—' }}</strong><span>Notas de venta hoy</span></div></div>
        <div class="tarjeta kpi"><div class="kpi__icono" style="background: var(--ok-bg); color: var(--ok)"><i class="fa-solid fa-calendar-week"></i></div>
          <div><strong class="num">{{ r() ? soles(r()!.totalSemana) : '—' }}</strong><span>Últimos 7 días · {{ r()?.pedidosSemana ?? 0 }} notas</span></div></div>
        <div class="tarjeta kpi"><div class="kpi__icono" style="background: var(--neutro-bg); color: var(--neutro)"><i class="fa-solid fa-scale-balanced"></i></div>
          <div><strong class="num">{{ r() ? soles(r()!.ticketPromedio) : '—' }}</strong><span>Ticket promedio</span></div></div>
        <div class="tarjeta kpi"><div class="kpi__icono" style="background: var(--aviso-bg); color: var(--aviso)"><i class="fa-solid fa-chair"></i></div>
          <div><strong class="num">{{ r()?.mesasAtendiendo ?? '—' }}</strong><span>Mesas con pedido abierto</span></div></div>
      </div>

      <div class="rejilla">
        <section class="tarjeta">
          <div class="tarjeta__cabecera"><h2>Ventas de los últimos 7 días</h2><span class="texto-tenue">soles por día</span></div>
          <div class="grafico" role="img" [attr.aria-label]="'Ventas por día: ' + resumenDias()">
            @for (d of dias(); track d.fecha) {
              <div class="barra" [class.barra--hoy]="d.hoy">
                <span class="barra__valor num">{{ d.total > 0 ? solesCorto(d.total) : '' }}</span>
                <div class="barra__cuerpo"><div [style.height.%]="d.pct"></div></div>
                <span class="barra__dia">{{ d.etiqueta }}</span>
                <span class="punta" role="tooltip"><b>{{ d.largo }}</b>{{ soles(d.total) }} · {{ d.pedidos }} {{ d.pedidos === 1 ? 'pedido' : 'pedidos' }}</span>
              </div>
            }
          </div>
        </section>

        <section class="tarjeta">
          <div class="tarjeta__cabecera"><h2>Ventas por sección</h2><span class="texto-tenue">7 días</span></div>
          @if (r()?.porSeccion?.length) {
            <ul class="hbarras">
              @for (s of secciones(); track s.seccion) {
                <li [title]="s.seccion + ': ' + soles(s.total) + ' · ' + s.unidades + ' unidades'">
                  <div class="hbarras__fila"><span>{{ s.seccion }}</span><b class="num">{{ soles(s.total) }}</b></div>
                  <div class="hbarras__pista"><div [style.width.%]="s.pct"></div></div>
                  <small class="num">{{ s.pctTotal }}% de la venta · {{ s.unidades }} unid.</small>
                </li>
              }
            </ul>
          } @else { <div class="vacio"><i class="fa-solid fa-layer-group"></i><p>Sin ventas en los últimos 7 días.</p></div> }
        </section>
      </div>

      <div class="rejilla" style="margin-top: 1.25rem">
        <section class="tarjeta">
          <div class="tarjeta__cabecera"><h2>Productos más vendidos</h2><span class="texto-tenue">unidades · 7 días</span></div>
          @if (r()?.masVendidos?.length) {
            <ol class="hbarras ranking">
              @for (p of top(); track p.productoId; let i = $index) {
                <li [title]="p.nombre + ': ' + p.unidades + ' unidades · ' + soles(p.total)">
                  <span class="ranking__pos num">{{ i + 1 }}</span>
                  <div>
                    <div class="hbarras__fila"><span>{{ p.nombre }}</span><b class="num">{{ p.unidades }} unid.</b></div>
                    <div class="hbarras__pista"><div [style.width.%]="p.pct"></div></div>
                    <small class="num">{{ soles(p.total) }}</small>
                  </div>
                </li>
              }
            </ol>
          } @else { <div class="vacio"><i class="fa-solid fa-mug-hot"></i><p>Aún no hay productos vendidos.</p></div> }
        </section>

        <section class="tarjeta">
          <div class="tarjeta__cabecera"><h2>Notas de venta de hoy</h2><span class="texto-tenue num">{{ r()?.ventasHoy?.length ?? 0 }}</span></div>
          @if (r()?.ventasHoy?.length) {
            <div class="tabla-envoltura">
              <table class="tabla">
                <thead><tr><th>N°</th><th>Hora</th><th>Mesa</th><th>Atendió</th><th>Pago</th><th style="text-align: right">Total</th><th></th></tr></thead>
                <tbody>
                  @for (p of r()!.ventasHoy; track p.id) {
                    <tr>
                      <td class="num"><strong>{{ p.numero }}</strong></td>
                      <td class="num">{{ hora(p.cerradoEn!) }}</td>
                      <td class="num">{{ p.mesaNumero }}</td>
                      <td>{{ p.atendidoPor }}</td>
                      <td>{{ METODOS[p.metodoPago!].texto }}</td>
                      <td class="num" style="text-align: right"><b>{{ soles(p.total) }}</b></td>
                      <td><button type="button" class="btn btn--sm btn--borde" (click)="nota.set(p)"><i class="fa-solid fa-receipt"></i> Nota</button></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else { <div class="vacio"><i class="fa-solid fa-receipt"></i><p>Todavía no hay ventas cobradas hoy.</p></div> }
        </section>
      </div>
    }

    @if (nota(); as n) { <app-nota-venta [pedido]="n" (cerrar)="nota.set(null)" /> }
  `,
  styles: `
    .kpis { grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); }
    .kpi strong { font-size: 1.2rem; white-space: nowrap; }
    .kpi { padding: 1rem; gap: .75rem; } .kpi__icono { width: 38px; height: 38px; }
    .tabla td, .tabla th { white-space: nowrap; }
    .rejilla { display: grid; grid-template-columns: 1.3fr 1fr; gap: 1.25rem; }
    @media (max-width: 1050px) { .rejilla { grid-template-columns: 1fr; } }
    .grafico { display: grid; grid-template-columns: repeat(7, 1fr); gap: .6rem; padding: 1.25rem; height: 270px; }
    .barra { position: relative; display: grid; grid-template-rows: auto 1fr auto; gap: .35rem; text-align: center; min-width: 0; }
    .barra__valor { font-size: .75rem; font-weight: 700; color: var(--tinta); white-space: nowrap; }
    .barra__cuerpo { display: flex; align-items: flex-end; border-bottom: 1px solid var(--linea-fuerte); }
    .barra__cuerpo div { width: 70%; margin: 0 auto; min-height: 2px; background: var(--oro); border-radius: 4px 4px 0 0; transition: height .4s; }
    .barra--hoy .barra__cuerpo div { background: var(--oro-2); }
    .barra:hover .barra__cuerpo div { filter: brightness(.92); }
    .barra__dia { font-size: .72rem; color: var(--tinta-suave); text-transform: capitalize; white-space: nowrap; }
    .barra--hoy .barra__dia { color: var(--tinta); font-weight: 700; }
    .punta { position: absolute; bottom: calc(100% - 1.5rem); left: 50%; transform: translateX(-50%); display: none; z-index: 2; white-space: nowrap;
      padding: .45rem .65rem; border-radius: 8px; background: var(--espresso); color: var(--crema); font-size: .78rem; box-shadow: var(--sombra); }
    .punta b { display: block; color: var(--oro); text-transform: capitalize; }
    .barra:hover .punta { display: block; }
    .hbarras { padding: .75rem 1.25rem 1.1rem; display: grid; gap: .85rem; }
    .hbarras__fila b { white-space: nowrap; }
    .hbarras__fila { display: flex; justify-content: space-between; gap: .75rem; font-size: .9rem; }
    .hbarras__pista { height: 10px; margin: .3rem 0 .2rem; background: var(--crema-2); border-radius: 4px; overflow: hidden; }
    .hbarras__pista div { height: 100%; background: var(--oro); border-radius: 0 4px 4px 0; transition: width .4s; }
    .hbarras small { color: var(--tinta-tenue); font-size: .76rem; }
    .ranking li { display: grid; grid-template-columns: 28px 1fr; gap: .6rem; align-items: start; }
    .ranking__pos { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: var(--crema-2); font-size: .8rem; font-weight: 700; color: var(--tinta-suave); }
    .ranking li:first-child .ranking__pos { background: var(--espresso); color: var(--oro); }
  `,
})
export class VentasPagina {
  private readonly api = inject(ApiService);
  protected readonly fechaLarga = fechaLarga;
  protected readonly METODOS = METODOS_PAGO;
  protected readonly r = signal<ResumenVentas | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly nota = signal<Pedido | null>(null);

  protected readonly dias = computed(() => {
    const r = this.r();
    if (!r) return [];
    const max = Math.max(1, ...r.ultimos7Dias.map(d => d.total));
    return r.ultimos7Dias.map(d => ({
      ...d, pct: (d.total / max) * 100, hoy: d.fecha === r.fecha,
      etiqueta: d.fecha === r.fecha ? 'Hoy' : fechaCorta(d.fecha).split(' ').slice(0, 2).join(' '),
      largo: fechaCorta(d.fecha),
    }));
  });
  protected readonly resumenDias = computed(() => this.dias().map(d => `${d.largo} ${this.soles(d.total)}`).join(', '));
  protected readonly top = computed(() => {
    const lista = this.r()?.masVendidos ?? [];
    const max = Math.max(1, ...lista.map(p => p.unidades));
    return lista.map(p => ({ ...p, pct: (p.unidades / max) * 100 }));
  });
  protected readonly secciones = computed(() => {
    const lista = this.r()?.porSeccion ?? [];
    const max = Math.max(1, ...lista.map(s => s.total));
    const suma = lista.reduce((t, s) => t + s.total, 0) || 1;
    return lista.map(s => ({ ...s, pct: (s.total / max) * 100, pctTotal: Math.round((s.total / suma) * 100) }));
  });

  constructor() {
    this.cargar();
    const intervalo = setInterval(() => this.cargar(), 60000);
    inject(DestroyRef).onDestroy(() => clearInterval(intervalo));
  }

  protected cargar() {
    this.api.ventas.resumen().subscribe({
      next: r => { this.r.set(r); this.error.set(null); },
      error: e => this.error.set(mensajeDeError(e)),
    });
  }

  protected soles(n: number) { return SOLES.format(n); }
  protected solesCorto(n: number) { return n >= 1000 ? 'S/ ' + (n / 1000).toFixed(1) + 'k' : 'S/ ' + Math.round(n); }
  protected hora(iso: string) { return new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }); }
}
