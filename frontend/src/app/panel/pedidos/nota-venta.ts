import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, input, output } from '@angular/core';
import { Pedido } from '../../core/modelos';
import { METODOS_PAGO, SOLES } from '../../core/textos';

/**
 * Nota de venta: comprobante interno que se entrega a la mesa al cobrar.
 * No es boleta ni factura electrónica (esas requieren emisión ante SUNAT).
 * Se imprime con el diálogo del navegador; sin impresora, se elige "Guardar como PDF".
 */
@Component({
  selector: 'app-nota-venta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-fondo nota-fondo" (click)="cerrar.emit()">
      <div class="nota-marco" (click)="$event.stopPropagation()" role="dialog" aria-label="Nota de venta">
        <div class="nota-acciones no-imprimir">
          <button type="button" class="btn btn--oro" (click)="imprimir()"><i class="fa-solid fa-print"></i> Imprimir / Guardar PDF</button>
          <button type="button" class="btn btn--borde" (click)="cerrar.emit()">Cerrar</button>
        </div>

        @let p = pedido();
        <article class="nota-venta">
          <header class="nv-cabecera">
            <img src="Image/Café 14 - logo.svg" alt="" width="54" height="54">
            <h1>Café Catorce</h1>
            <p>Cafetería de especialidad</p>
            <p>Av. Principal esq. Los Sauces</p>
            <p>cafecatorce14&#64;gmail.com · +51 999 999 999</p>
          </header>

          <div class="nv-titulo">
            <strong>NOTA DE VENTA</strong>
            <span class="num">{{ p.numero }}</span>
          </div>

          <dl class="nv-datos">
            <div><dt>Fecha</dt><dd class="num">{{ fecha(p.cerradoEn ?? p.abiertoEn) }}</dd></div>
            <div><dt>Hora</dt><dd class="num">{{ hora(p.cerradoEn ?? p.abiertoEn) }}</dd></div>
            <div><dt>Mesa</dt><dd class="num">{{ p.mesaNumero }}</dd></div>
            <div><dt>Atendió</dt><dd>{{ p.atendidoPor }}</dd></div>
          </dl>

          <table class="nv-items">
            <thead><tr><th>Cant.</th><th>Descripción</th><th class="der">P. unit.</th><th class="der">Importe</th></tr></thead>
            <tbody>
              @for (i of p.items; track i.productoId) {
                <tr><td class="num">{{ i.cantidad }}</td><td>{{ i.nombre }}</td>
                  <td class="der num">{{ soles(i.precioUnitario) }}</td><td class="der num">{{ soles(i.subtotal) }}</td></tr>
              }
            </tbody>
          </table>

          <div class="nv-total">
            <span>{{ p.unidades }} {{ p.unidades === 1 ? 'artículo' : 'artículos' }}</span>
            <div><small>TOTAL</small><strong class="num">{{ soles(p.total) }}</strong></div>
          </div>
          @if (p.metodoPago) { <p class="nv-pago">Pagado con <b>{{ METODOS[p.metodoPago].texto }}</b></p> }

          <footer class="nv-pie">
            <p>¡Gracias por tu visita! Vuelve pronto.</p>
            <p class="nv-legal">Documento interno de control. No es boleta ni factura electrónica.</p>
          </footer>
        </article>
      </div>
    </div>
  `,
  styles: `
    .nota-fondo { align-items: flex-start; overflow-y: auto; padding: 2rem 1rem; }
    .nota-marco { display: grid; gap: 1rem; justify-items: center; margin: 0 auto; }
    .nota-acciones { display: flex; gap: .5rem; }
    .nota-venta { width: 80mm; max-width: 100%; background: #fff; color: #111; padding: 7mm 6mm; font-family: "Inter", system-ui, sans-serif;
      font-size: 12px; line-height: 1.35; box-shadow: var(--sombra-lg); border-radius: 4px; }
    .nv-cabecera { text-align: center; display: grid; justify-items: center; gap: 1px; padding-bottom: 8px; border-bottom: 1px dashed #999; }
    .nv-cabecera img { border-radius: 50%; margin-bottom: 4px; }
    .nv-cabecera h1 { font-family: "Fraunces", Georgia, serif; font-size: 18px; margin: 0; }
    .nv-cabecera p { margin: 0; font-size: 10.5px; color: #444; }
    .nv-titulo { display: grid; justify-items: center; padding: 8px 0; border-bottom: 1px dashed #999; }
    .nv-titulo strong { letter-spacing: .18em; font-size: 13px; }
    .nv-titulo span { font-size: 13px; font-weight: 600; }
    .nv-datos { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 10px; padding: 8px 0; border-bottom: 1px dashed #999; margin: 0; }
    .nv-datos div { display: flex; gap: 4px; } .nv-datos dt { color: #555; } .nv-datos dt::after { content: ":"; } .nv-datos dd { margin: 0; font-weight: 600; }
    .nv-items { width: 100%; border-collapse: collapse; margin: 6px 0; }
    .nv-items th { font-size: 10px; text-transform: uppercase; color: #555; text-align: left; padding: 3px 2px; border-bottom: 1px solid #ccc; }
    .nv-items td { padding: 3px 2px; vertical-align: top; }
    .der { text-align: right; }
    .nv-total { display: flex; justify-content: space-between; align-items: flex-end; border-top: 1px dashed #999; padding-top: 8px; }
    .nv-total span { color: #555; }
    .nv-total div { text-align: right; display: grid; } .nv-total small { font-size: 10px; letter-spacing: .16em; color: #555; }
    .nv-total strong { font-size: 20px; }
    .nv-pago { text-align: right; margin: 2px 0 0; color: #333; }
    .nv-pie { text-align: center; margin-top: 10px; padding-top: 8px; border-top: 1px dashed #999; }
    .nv-pie p { margin: 0; }
    .nv-legal { font-size: 9.5px; color: #666; margin-top: 3px !important; }
  `,
})
export class NotaVenta {
  readonly pedido = input.required<Pedido>();
  /** Abre el diálogo de impresión apenas se muestra (al cobrar). */
  readonly imprimirAlAbrir = input(false);
  readonly cerrar = output<void>();
  protected readonly METODOS = METODOS_PAGO;

  constructor() {
    afterNextRender(() => { if (this.imprimirAlAbrir()) setTimeout(() => this.imprimir(), 350); });
  }

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * Imprime solo la nota: la copia a un iframe oculto con los estilos de la página y abre el diálogo
   * de impresión ahí. Así no salen el panel ni páginas en blanco, y "Guardar como PDF" da un ticket limpio.
   */
  protected imprimir() {
    const nota = this.host.nativeElement.querySelector('.nota-venta');
    if (!nota) return;
    const marco = document.createElement('iframe');
    marco.setAttribute('aria-hidden', 'true');
    marco.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(marco);
    const doc = marco.contentDocument!;
    const estilos = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]')).map(e => e.outerHTML).join('');
    doc.open();
    doc.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><base href="${document.baseURI}">
      <title>Nota de venta ${this.pedido().numero ?? ''} - Cafe Catorce</title>${estilos}
      <style>@page { margin: 8mm; } html, body { margin: 0; background: #fff; }
        body { display: flex; justify-content: center; } .nota-venta { box-shadow: none !important; border-radius: 0 !important; }</style>
      </head><body>${nota.outerHTML}</body></html>`);
    doc.close();
    const titulo = document.title;
    document.title = `Nota de venta ${this.pedido().numero ?? ''} - Cafe Catorce`;
    setTimeout(() => {
      marco.contentWindow?.focus();
      marco.contentWindow?.print();
      document.title = titulo;
      setTimeout(() => marco.remove(), 1500);
    }, 400);
  }
  protected soles(n: number) { return SOLES.format(n); }
  protected fecha(iso: string) { return new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
  protected hora(iso: string) { return new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }); }
}
