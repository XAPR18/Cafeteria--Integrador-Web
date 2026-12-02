import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Observable, Subject, catchError, concatMap, forkJoin, of, tap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { Mesa, MetodoPago, Pedido, Producto, Seccion } from '../../core/modelos';
import { ESTADOS_MESA, METODOS_PAGO, SOLES, ZONAS, mensajeDeError } from '../../core/textos';
import { NotaVenta } from './nota-venta';

/**
 * Registrar pedido: pantalla táctil del personal.
 * 1) toca una mesa, 2) toca productos (cada toque suma uno), 3) "Cobrar e imprimir" emite la nota de venta.
 * El servidor calcula precios y totales; aquí solo se muestran.
 */
@Component({
  selector: 'app-pedidos',
  imports: [NotaVenta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../panel.css',
  template: `
    <div class="encabezado">
      <div><h1>Registrar pedido</h1><p>Toca una mesa, agrega productos y cobra. La nota de venta se imprime o se guarda en PDF.</p></div>
      <button type="button" class="btn btn--borde" (click)="verNotasHoy.set(!verNotasHoy())">
        <i class="fa-solid fa-receipt"></i> Notas de hoy <span class="insignia insignia--oro">{{ notasHoy().length }}</span>
      </button>
    </div>

    @if (error(); as e) {
      <div class="alerta alerta--error" style="margin-bottom: 1rem"><i class="fa-solid fa-circle-exclamation"></i>{{ e }}
        <button type="button" class="btn-icono" style="margin-left: auto" (click)="error.set(null)" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button></div>
    }

    @if (verNotasHoy()) {
      <section class="tarjeta notas-hoy">
        <div class="tarjeta__cabecera"><h2>Notas de venta de hoy</h2><span class="texto-tenue num">{{ soles(totalNotasHoy()) }}</span></div>
        @if (notasHoy().length === 0) {
          <div class="vacio"><i class="fa-solid fa-receipt"></i><p>Todavía no se ha cobrado ningún pedido hoy.</p></div>
        } @else {
          <ul>
            @for (n of notasHoy(); track n.id) {
              <li><strong class="num">{{ n.numero }}</strong><span>Mesa {{ n.mesaNumero }} · {{ hora(n.cerradoEn!) }} · {{ METODOS[n.metodoPago!].texto }}</span>
                <b class="num">{{ soles(n.total) }}</b>
                <button type="button" class="btn btn--sm btn--borde" (click)="abrirNota(n, false)"><i class="fa-solid fa-print"></i> Ver</button></li>
            }
          </ul>
        }
      </section>
    }

    <div class="caja">
      <div class="caja__izquierda">
        <section class="mesas" aria-label="Mesas">
          @if (cargando()) {
            @for (i of [1,2,3,4,5,6]; track i) { <div class="esqueleto" style="height: 86px"></div> }
          }
          @for (m of mesas(); track m.id) {
            @let ped = pedidoDe(m.id);
            <button type="button" class="mesa" [class.mesa--elegida]="m.id === mesaId()" [class.mesa--atendiendo]="!!ped"
                    [class.mesa--reservada]="!ped && m.estado === 'RESERVADA'" (click)="elegirMesa(m)" [attr.aria-pressed]="m.id === mesaId()">
              <span class="mesa__num num">{{ m.numero }}</span>
              <span class="mesa__info">{{ ZONAS[m.zona] }} · {{ m.capacidad }} pers.</span>
              @if (ped) { <span class="mesa__total num">{{ soles(ped.total) }}</span> }
              @else { <span class="mesa__estado">{{ ESTADOS_MESA[m.estado].texto }}</span> }
            </button>
          }
        </section>

        <section class="tarjeta carta">
          <div class="secciones" role="tablist" aria-label="Secciones de la carta">
            <button type="button" role="tab" [class.activa]="seccionId() === null" [attr.aria-selected]="seccionId() === null" (click)="seccionId.set(null)">Todo</button>
            @for (s of secciones(); track s.id) {
              <button type="button" role="tab" [class.activa]="seccionId() === s.id" [attr.aria-selected]="seccionId() === s.id" (click)="seccionId.set(s.id)">{{ s.nombre }}</button>
            }
          </div>
          @if (!mesa()) {
            <div class="vacio"><i class="fa-solid fa-hand-pointer"></i><h3>Primero elige una mesa</h3><p>Toca una mesa de arriba para empezar su pedido.</p></div>
          } @else {
            <div class="productos">
              @for (p of productosVisibles(); track p.id) {
                <button type="button" class="producto" [disabled]="!p.disponible" (click)="sumar(p, 1)">
                  <span class="producto__foto" [style.background-image]="p.imagenUrl ? 'url(&quot;' + p.imagenUrl + '&quot;)' : null"></span>
                  <span class="producto__nombre">{{ p.nombre }}</span>
                  <span class="producto__precio num">{{ p.disponible ? soles(p.precio) : 'Agotado' }}</span>
                  @if (cantidadDe(p.id); as c) { <span class="producto__cant num">{{ c }}</span> }
                </button>
              }
            </div>
          }
        </section>
      </div>

      <aside class="tarjeta ticket" aria-label="Pedido de la mesa">
        @if (mesa(); as m) {
          <div class="ticket__cabecera">
            <div><small>Pedido</small><h2>Mesa <span class="num">{{ m.numero }}</span></h2></div>
            @if (pedido(); as p) { <span class="insignia insignia--aviso">Abierto {{ hora(p.abiertoEn) }}</span> }
            @else { <span class="insignia insignia--neutro">Sin pedido</span> }
          </div>
          @if (pedido()?.items?.length) {
            <ul class="lineas">
              @for (i of pedido()!.items; track i.productoId) {
                <li>
                  <div class="linea__texto"><strong>{{ i.nombre }}</strong><small class="num">{{ soles(i.precioUnitario) }} c/u</small></div>
                  <div class="contador">
                    <button type="button" (click)="cambiar(i.productoId, i.nombre, i.precioUnitario, i.cantidad - 1)" [attr.aria-label]="'Quitar uno de ' + i.nombre"><i class="fa-solid" [class.fa-minus]="i.cantidad > 1" [class.fa-trash-can]="i.cantidad === 1"></i></button>
                    <span class="num">{{ i.cantidad }}</span>
                    <button type="button" (click)="cambiar(i.productoId, i.nombre, i.precioUnitario, i.cantidad + 1)" [attr.aria-label]="'Agregar uno de ' + i.nombre"><i class="fa-solid fa-plus"></i></button>
                  </div>
                  <b class="num linea__sub">{{ soles(i.subtotal) }}</b>
                </li>
              }
            </ul>
          } @else {
            <div class="vacio ticket__vacio"><i class="fa-solid fa-mug-saucer"></i><p>Toca los productos para agregarlos al pedido de la mesa {{ m.numero }}.</p></div>
          }
          <div class="ticket__pie">
            <div class="ticket__total"><span>{{ pedido()?.unidades ?? 0 }} artículos</span><div><small>Total</small><strong class="num">{{ soles(pedido()?.total ?? 0) }}</strong></div></div>
            @if (eligiendoPago()) {
              <div class="pagos">
                <span>¿Cómo paga la mesa?</span>
                @for (mp of METODOS_LISTA; track mp) {
                  <button type="button" class="btn btn--oro" [disabled]="ocupado()" (click)="cobrar(mp)"><i class="fa-solid" [class]="'fa-solid ' + METODOS[mp].icono"></i> {{ METODOS[mp].texto }}</button>
                }
                <button type="button" class="btn btn--fantasma" (click)="eligiendoPago.set(false)">Volver</button>
              </div>
            } @else {
              <button type="button" class="btn btn--oro btn--bloque btn--grande" [disabled]="!pedido()?.items?.length || ocupado()" (click)="eligiendoPago.set(true)">
                <i class="fa-solid fa-cash-register"></i> Cobrar e imprimir
              </button>
              @if (pedido()) {
                <button type="button" class="btn btn--fantasma btn--bloque" [disabled]="ocupado()" (click)="anular()"><i class="fa-solid fa-ban"></i> Anular pedido</button>
              }
            }
          </div>
        } @else {
          <div class="vacio"><i class="fa-solid fa-chair"></i><h3>Ninguna mesa elegida</h3><p>Las mesas con monto en dorado tienen un pedido abierto.</p></div>
        }
      </aside>
    </div>

    @if (nota(); as n) {
      <app-nota-venta [pedido]="n.pedido" [imprimirAlAbrir]="n.imprimir" (cerrar)="nota.set(null)" />
    }
  `,
  styles: `
    .caja { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 1.25rem; align-items: start; }
    .caja__izquierda { display: grid; gap: 1.25rem; min-width: 0; }
    @media (max-width: 1100px) { .caja { grid-template-columns: 1fr; } .ticket { position: static !important; } }

    .mesas { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: .7rem; }
    .mesa { display: grid; gap: .15rem; justify-items: start; text-align: left; min-height: 86px; padding: .75rem .85rem; border-radius: 14px;
      background: var(--papel); border: 2px solid var(--linea); box-shadow: var(--sombra-sm); transition: transform .12s, border-color .12s, box-shadow .12s; touch-action: manipulation; }
    .mesa:active { transform: scale(.97); }
    .mesa__num { font-family: var(--serif); font-size: 1.6rem; line-height: 1; font-weight: 600; }
    .mesa__info { font-size: .72rem; color: var(--tinta-suave); }
    .mesa__estado { font-size: .72rem; color: var(--ok); font-weight: 600; }
    .mesa--reservada .mesa__estado { color: var(--aviso); }
    .mesa__total { font-size: .85rem; font-weight: 700; color: #7a5520; }
    .mesa--atendiendo { background: var(--oro-claro); border-color: rgba(185,139,69,.45); }
    .mesa--elegida { border-color: var(--espresso); box-shadow: 0 0 0 3px rgba(30,23,18,.12), var(--sombra); background: var(--espresso); color: var(--crema); }
    .mesa--elegida .mesa__info { color: rgba(247,241,231,.65); } .mesa--elegida .mesa__total { color: var(--oro); }

    .carta { overflow: hidden; }
    .secciones { display: flex; gap: .4rem; padding: .8rem; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid var(--linea); }
    .secciones button { flex: none; min-height: 44px; padding: 0 1.1rem; border-radius: var(--pill); font-weight: 600; font-size: .9rem; color: var(--tinta-suave); background: var(--crema-2); border: 1px solid var(--linea); }
    .secciones button.activa { background: var(--espresso); color: var(--crema); border-color: var(--espresso); }
    .productos { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: .8rem; padding: 1rem; }
    .producto { position: relative; display: grid; grid-template-rows: 96px auto auto; text-align: left; border-radius: 14px; overflow: hidden;
      background: var(--papel); border: 1px solid var(--linea); box-shadow: var(--sombra-sm); transition: transform .1s, box-shadow .12s; touch-action: manipulation; }
    .producto:hover:not(:disabled) { box-shadow: var(--sombra); }
    .producto:active:not(:disabled) { transform: scale(.96); }
    .producto:disabled { opacity: .45; cursor: not-allowed; }
    .producto__foto { background: var(--crema-2) center / cover; }
    .producto__nombre { padding: .55rem .7rem 0; font-weight: 600; font-size: .9rem; line-height: 1.25; }
    .producto__precio { padding: .2rem .7rem .65rem; color: #7a5520; font-weight: 700; font-size: .9rem; }
    .producto__cant { position: absolute; top: .45rem; right: .45rem; min-width: 30px; height: 30px; padding: 0 .4rem; border-radius: 15px; display: grid; place-items: center;
      background: var(--espresso); color: var(--oro); font-weight: 700; font-size: .9rem; box-shadow: 0 4px 10px rgba(0,0,0,.25); }

    .ticket { position: sticky; top: 1rem; display: flex; flex-direction: column; max-height: calc(100vh - 2rem); overflow: hidden; }
    .ticket__cabecera { display: flex; justify-content: space-between; align-items: center; gap: .5rem; padding: 1rem 1.25rem; border-bottom: 1px solid var(--linea); }
    .ticket__cabecera small { font-size: .7rem; letter-spacing: .14em; text-transform: uppercase; color: var(--tinta-tenue); }
    .ticket__cabecera h2 { font-size: 1.5rem; }
    .ticket__vacio { padding: 2rem 1rem; }
    .lineas { overflow-y: auto; padding: .25rem 1rem; flex: 1; }
    .lineas li { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "texto sub" "contador sub"; gap: .35rem .75rem; align-items: center; padding: .7rem 0; border-bottom: 1px solid var(--linea); }
    .linea__texto { grid-area: texto; display: grid; min-width: 0; } .linea__texto small { color: var(--tinta-tenue); font-size: .78rem; }
    .linea__sub { grid-area: sub; font-size: 1rem; }
    .contador { grid-area: contador; display: inline-flex; align-items: center; gap: .3rem; }
    .contador button { width: 40px; height: 40px; border-radius: 10px; background: var(--crema-2); border: 1px solid var(--linea-fuerte); color: var(--tinta); touch-action: manipulation; }
    .contador button:active { transform: scale(.94); }
    .contador span { min-width: 28px; text-align: center; font-weight: 700; font-size: 1.05rem; }
    .ticket__pie { display: grid; gap: .6rem; padding: 1rem 1.25rem 1.25rem; border-top: 1px solid var(--linea); background: var(--crema-2); }
    .ticket__total { display: flex; justify-content: space-between; align-items: flex-end; }
    .ticket__total span { color: var(--tinta-suave); font-size: .85rem; }
    .ticket__total div { display: grid; text-align: right; } .ticket__total small { font-size: .7rem; letter-spacing: .14em; text-transform: uppercase; color: var(--tinta-tenue); }
    .ticket__total strong { font-family: var(--serif); font-size: 2rem; line-height: 1.1; }
    .btn--grande { min-height: 56px; font-size: 1.05rem; }
    .pagos { display: grid; gap: .5rem; } .pagos > span { font-weight: 600; font-size: .9rem; }
    .pagos .btn { min-height: 50px; justify-content: flex-start; }

    .notas-hoy { margin-bottom: 1.25rem; }
    .notas-hoy ul { padding: .25rem 1.25rem .75rem; max-height: 280px; overflow-y: auto; }
    .notas-hoy li { display: flex; align-items: center; gap: .9rem; padding: .6rem 0; border-bottom: 1px solid var(--linea); }
    .notas-hoy li:last-child { border-bottom: none; }
    .notas-hoy li span { flex: 1; color: var(--tinta-suave); font-size: .88rem; }
  `,
})
export class PedidosPagina {
  private readonly api = inject(ApiService);
  protected readonly ZONAS = ZONAS;
  protected readonly ESTADOS_MESA = ESTADOS_MESA;
  protected readonly METODOS = METODOS_PAGO;
  protected readonly METODOS_LISTA: MetodoPago[] = ['EFECTIVO', 'TARJETA', 'YAPE_PLIN'];

  protected readonly mesas = signal<Mesa[]>([]);
  protected readonly productos = signal<Producto[]>([]);
  protected readonly secciones = signal<Seccion[]>([]);
  protected readonly abiertos = signal<Pedido[]>([]);
  protected readonly notasHoy = signal<Pedido[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly mesaId = signal<number | null>(null);
  protected readonly seccionId = signal<number | null>(null);
  protected readonly eligiendoPago = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly verNotasHoy = signal(false);
  protected readonly nota = signal<{ pedido: Pedido; imprimir: boolean } | null>(null);

  protected readonly mesa = computed(() => this.mesas().find(m => m.id === this.mesaId()) ?? null);
  protected readonly pedido = computed(() => this.abiertos().find(p => p.mesaId === this.mesaId()) ?? null);
  protected readonly productosVisibles = computed(() => {
    const s = this.seccionId();
    return this.productos().filter(p => s === null || p.seccionId === s);
  });
  protected readonly totalNotasHoy = computed(() => this.notasHoy().reduce((t, n) => t + n.total, 0));

  /** Cambios pendientes de enviar: se mandan en orden para que los toques rápidos no se pisen. */
  private readonly cola = new Subject<() => Observable<Pedido | null>>();
  private pendientes = 0;

  constructor() {
    forkJoin([this.api.mesas.listar(), this.api.catalogo.productos(), this.api.catalogo.secciones(),
      this.api.pedidos.abiertos(), this.api.pedidos.delDia()]).subscribe({
      next: ([m, p, s, a, n]) => {
        this.mesas.set([...m].sort((x, y) => x.numero - y.numero));
        this.productos.set(p); this.secciones.set(s); this.abiertos.set(a); this.notasHoy.set(n);
        this.cargando.set(false);
      },
      error: e => { this.error.set(mensajeDeError(e)); this.cargando.set(false); },
    });

    const sub = this.cola.pipe(concatMap(paso => paso().pipe(
      tap(p => { this.pendientes--; if (p && this.pendientes === 0) this.guardarAbierto(p); }),
      catchError(e => {
        this.pendientes--;
        this.error.set(mensajeDeError(e));
        this.recargarAbiertos();
        return of(null);
      }),
    ))).subscribe();
    // Si otro equipo atiende la misma sala, refresca las mesas abiertas cada 20 s.
    const intervalo = setInterval(() => { if (this.pendientes === 0 && !this.ocupado()) this.recargarAbiertos(); }, 20000);
    inject(DestroyRef).onDestroy(() => { sub.unsubscribe(); clearInterval(intervalo); });
  }

  protected pedidoDe(mesaId: number) { return this.abiertos().find(p => p.mesaId === mesaId) ?? null; }
  protected cantidadDe(productoId: number) { return this.pedido()?.items.find(i => i.productoId === productoId)?.cantidad ?? 0; }

  protected elegirMesa(m: Mesa) {
    this.mesaId.set(m.id);
    this.eligiendoPago.set(false);
    this.error.set(null);
  }

  protected sumar(p: Producto, n: number) {
    this.cambiar(p.id, p.nombre, p.precio, this.cantidadDe(p.id) + n);
  }

  /** Fija la cantidad: se ve al instante y se confirma con el servidor (que es quien calcula el total). */
  protected cambiar(productoId: number, nombre: string, precio: number, cantidad: number) {
    const mesaId = this.mesaId();
    if (mesaId === null || cantidad < 0) return;
    if (cantidad > 99) { this.error.set('La cantidad máxima por producto es 99'); return; }
    this.eligiendoPago.set(false);
    this.actualizarLocal(mesaId, productoId, nombre, precio, cantidad);
    this.encolar(() => {
      const abierto = this.abiertos().find(p => p.mesaId === mesaId && p.id > 0);
      // El primer producto abre el pedido de la mesa (y la marca como ocupada).
      const pedido$ = abierto ? of(abierto) : this.api.pedidos.abrir(mesaId).pipe(tap(p => this.fijarId(mesaId, p.id)));
      return pedido$.pipe(concatMap(p => this.api.pedidos.fijarCantidad(p.id, productoId, cantidad)));
    });
  }

  protected cobrar(metodo: MetodoPago) {
    const p = this.pedido();
    if (!p) return;
    this.ocupado.set(true);
    this.encolar(() => this.api.pedidos.cobrar(this.pedido()!.id, metodo).pipe(tap(pagado => {
      this.abiertos.update(l => l.filter(x => x.id !== pagado.id));
      this.notasHoy.update(l => [pagado, ...l]);
      this.mesas.update(l => l.map(m => m.id === pagado.mesaId ? { ...m, estado: 'DISPONIBLE' as const } : m));
      this.eligiendoPago.set(false);
      this.ocupado.set(false);
      this.abrirNota(pagado, true);
    }), catchError(e => { this.ocupado.set(false); throw e; }), concatMap(() => of(null))));
  }

  protected anular() {
    const p = this.pedido();
    if (!p || !confirm(`¿Anular el pedido de la mesa ${p.mesaNumero}? Se perderán los productos anotados.`)) return;
    this.ocupado.set(true);
    this.encolar(() => this.api.pedidos.anular(this.pedido()!.id).pipe(tap(a => {
      this.abiertos.update(l => l.filter(x => x.id !== a.id));
      this.mesas.update(l => l.map(m => m.id === a.mesaId ? { ...m, estado: 'DISPONIBLE' as const } : m));
      this.ocupado.set(false);
    }), catchError(e => { this.ocupado.set(false); throw e; }), concatMap(() => of(null))));
  }

  protected abrirNota(pedido: Pedido, imprimir: boolean) { this.nota.set({ pedido, imprimir }); }
  protected soles(n: number) { return SOLES.format(n); }
  protected hora(iso: string) { return new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }); }

  // ------------------------------------------------------------------ apoyo

  private encolar(paso: () => Observable<Pedido | null>) {
    this.pendientes++;
    this.cola.next(paso);
  }

  /** Refleja el cambio en pantalla antes de que responda el servidor. */
  private actualizarLocal(mesaId: number, productoId: number, nombre: string, precio: number, cantidad: number) {
    this.abiertos.update(lista => {
      const mesa = this.mesas().find(m => m.id === mesaId)!;
      const actual: Pedido = lista.find(p => p.mesaId === mesaId) ?? {
        id: -mesaId, numero: null, mesaId, mesaNumero: mesa.numero, estado: 'ABIERTO', total: 0, metodoPago: null,
        atendidoPor: '', abiertoEn: new Date().toISOString(), cerradoEn: null, unidades: 0, items: [],
      };
      let items = actual.items.filter(i => i.productoId !== productoId || cantidad > 0)
        .map(i => i.productoId === productoId ? { ...i, cantidad, subtotal: i.precioUnitario * cantidad } : i);
      if (cantidad > 0 && !items.some(i => i.productoId === productoId)) {
        items = [...items, { productoId, nombre, precioUnitario: precio, cantidad, subtotal: precio * cantidad }];
      }
      const nuevo = { ...actual, items, total: items.reduce((t, i) => t + i.subtotal, 0), unidades: items.reduce((t, i) => t + i.cantidad, 0) };
      return [...lista.filter(p => p.mesaId !== mesaId), nuevo];
    });
    this.mesas.update(l => l.map(m => m.id === mesaId ? { ...m, estado: 'OCUPADA' as const } : m));
  }

  /** Cuando el servidor crea el pedido, el borrador local recibe su id real. */
  private fijarId(mesaId: number, id: number) {
    this.abiertos.update(l => l.map(p => p.mesaId === mesaId ? { ...p, id } : p));
  }

  private guardarAbierto(p: Pedido) {
    this.abiertos.update(l => [...l.filter(x => x.mesaId !== p.mesaId), p]);
  }

  private recargarAbiertos() {
    this.api.pedidos.abiertos().subscribe({ next: a => this.abiertos.set(a), error: () => { /* se reintenta en el siguiente ciclo */ } });
  }
}
