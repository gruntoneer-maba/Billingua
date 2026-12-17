import { T } from '../i18n';
import { lineNet, totals } from '../core/calc';
import { epcPayload, qrMatrix, qrPath } from '../core/epc';
import { countryName, label, PAYMENT_MEANS } from '../core/codes';
import { date, docTitle, money, qty, t, unitName, type Lang } from '../core/labels';
import type { Invoice, Party } from '../core/model';

function PartyBlock({ p, lang, heading }: { p: Party; lang: Lang; heading: string }) {
  const a = p.address;
  const lines = [
    a.line1,
    a.line2,
    [a.postcode, a.city].filter(Boolean).join(' '),
    a.country ? countryName(a.country) : '',
    p.vatId ? `${t(lang, 'vat')} ${p.vatId}` : '',
    p.legalId ? `${t(lang, 'regNo')} ${p.legalId}` : '',
  ].filter(Boolean);
  return (
    <div class="pb">
      <div class="ph">{heading}</div>
      <strong>{p.name || '—'}</strong>
      {lines.map((l) => (
        <div>{l}</div>
      ))}
    </div>
  );
}

/** A faithful on-screen rendering of the printed invoice, with a stamp that says whether it is ready to send. */
export function Paper({ inv, lang, stamp }: { inv: Invoice; lang: Lang; stamp?: preact.ComponentChildren }) {
  const tot = totals(inv);
  const m = (x: number) => money(x, inv.currency || 'EUR', lang);
  const title = docTitle(lang, inv.typeCode);
  const p = inv.payment;
  const epc = epcPayload(inv);
  const qr = epc ? qrMatrix(epc) : null;
  const meta: [string, string][] = (
    [
      [t(lang, 'number'), inv.number],
      [t(lang, 'date'), date(inv.issueDate, lang)],
      [t(lang, 'due'), date(inv.dueDate, lang)],
      [t(lang, 'delivery'), date(inv.deliveryDate, lang)],
      [t(lang, 'buyerRef'), inv.buyerReference],
      [t(lang, 'orderRef'), inv.orderReference],
      [t(lang, 'precedingInvoice'), inv.precedingInvoice],
    ] as [string, string][]
  ).filter(([, v]) => v);
  return (
    <article class="paper" lang={lang} aria-label={T('Invoice preview')}>
      {stamp}
      <header class="pp-head">
        <div>
          <h3>{inv.seller.name || T('Your business')}</h3>
          <div class="muted small">
            {[inv.seller.address.line1, [inv.seller.address.postcode, inv.seller.address.city].filter(Boolean).join(' '), inv.seller.address.country && countryName(inv.seller.address.country)]
              .filter(Boolean)
              .join(' · ')}
          </div>
          <div class="muted small">{[inv.seller.contactName, inv.seller.contactPhone, inv.seller.contactEmail].filter(Boolean).join(' · ')}</div>
        </div>
        <div class="pp-title">
          <div class="doc">{title}</div>
          <dl>
            {meta.map(([k, v]) => (
              <>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </>
            ))}
          </dl>
        </div>
      </header>
      <section class="pp-parties">
        <PartyBlock p={inv.buyer} lang={lang} heading={t(lang, 'to')} />
        {(inv.deliverTo.name || inv.deliverTo.address.country) && (
          <PartyBlock p={{ ...inv.buyer, name: inv.deliverTo.name, address: inv.deliverTo.address, vatId: '', legalId: '' }} lang={lang} heading={t(lang, 'deliverTo')} />
        )}
      </section>
      <table class="pp-lines">
        <thead>
          <tr>
            <th>{t(lang, 'item')}</th>
            <th class="num">{t(lang, 'qty')}</th>
            <th class="num">{t(lang, 'unitPrice')}</th>
            <th class="num">{t(lang, 'vatPct')}</th>
            <th class="num">{t(lang, 'amount')}</th>
          </tr>
        </thead>
        <tbody>
          {inv.lines.map((l) => (
            <tr>
              <td>
                {l.name || <span class="muted">—</span>}
                {l.description && <div class="muted small">{l.description}</div>}
                {l.allowance ? (
                  <div class="muted small">
                    −{m(l.allowance)} {l.allowanceReason || t(lang, 'discount')}
                  </div>
                ) : null}
              </td>
              <td class="num">
                {qty(l.quantity, lang)} {unitName(l.unit, lang)}
              </td>
              <td class="num">{m(l.price)}</td>
              <td class="num">{l.vatCategory === 'S' || l.vatRate ? `${qty(l.vatRate, lang)}%` : l.vatCategory}</td>
              <td class="num strong">{m(lineNet(l))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table class="pp-totals">
        <tbody>
          <tr>
            <td>{t(lang, 'subtotal')}</td>
            <td class="num">{m(tot.lineTotal)}</td>
          </tr>
          {inv.allowancesCharges.map((a) => (
            <tr>
              <td>
                {a.charge ? t(lang, 'charge') : t(lang, 'allowance')}
                {a.reason ? `: ${a.reason}` : ''}
              </td>
              <td class="num">
                {a.charge ? '' : '−'}
                {m(a.amount)}
              </td>
            </tr>
          ))}
          {tot.groups.map((g) => (
            <tr>
              <td>{t(lang, 'vatOn', { rate: g.category === 'S' || g.rate ? `${qty(g.rate, lang)}%` : g.category, base: m(g.taxable) })}</td>
              <td class="num">{m(g.tax)}</td>
            </tr>
          ))}
          <tr class="grand">
            <td>{t(lang, 'total')}</td>
            <td class="num">{m(tot.taxInclusive)}</td>
          </tr>
          {tot.prepaid ? (
            <>
              <tr>
                <td>{t(lang, 'prepaid')}</td>
                <td class="num">−{m(tot.prepaid)}</td>
              </tr>
              <tr class="grand">
                <td>{t(lang, 'amountDue')}</td>
                <td class="num">{m(tot.payable)}</td>
              </tr>
            </>
          ) : null}
        </tbody>
      </table>
      {tot.groups.some((g) => g.exemptionReason) && (
        <p class="small">
          <strong>{t(lang, 'exemption')}:</strong> {tot.groups.map((g) => g.exemptionReason).filter(Boolean).join('; ')}
        </p>
      )}
      {(p.means || p.iban || p.terms) && (
        <section class="pp-pay small">
          {qr && (
            <figure class="pp-qr">
              <svg viewBox={`-2 -2 ${qr.length + 4} ${qr.length + 4}`} role="img" aria-label={t(lang, 'scanToPay')}>
                <path d={qrPath(qr)} fill="#1b1f29" />
              </svg>
              <figcaption>{t(lang, 'scanToPay')}</figcaption>
            </figure>
          )}
          <div class="ph">{t(lang, 'payment')}</div>
          {p.means && <div>{label(PAYMENT_MEANS, p.means)}</div>}
          {p.iban && (
            <div>
              {t(lang, 'iban')} {p.iban.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim()}
              {p.bic && ` · ${t(lang, 'bic')} ${p.bic}`}
            </div>
          )}
          {p.reference && (
            <div>
              {t(lang, 'reference')} {p.reference}
            </div>
          )}
          {p.terms && <div>{p.terms}</div>}
        </section>
      )}
      {inv.notes && <p class="small pre">{inv.notes}</p>}
      <footer class="pp-foot muted small">{[inv.seller.name, inv.seller.legalInfo, inv.seller.vatId && `${t(lang, 'vat')} ${inv.seller.vatId}`].filter(Boolean).join(' · ')}</footer>
    </article>
  );
}
