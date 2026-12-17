/** Plain-language guide: what e-invoicing is, which format each country wants, and what Billingua does. Dates as researched in December 2026. */
import { M, T } from '../i18n';
import { Rich } from './kit';

const MANDATES: { country: string; status: string; format: string }[] = [
  { country: M('Germany'), status: M('Everyone must be able to receive since Jan 2025. Businesses over €800k turnover must send from Jan 2027; everyone else from Jan 2028.'), format: M('XRechnung or Factur-X/ZUGFeRD (EN 16931 profile or higher)') },
  { country: M('France'), status: M('All businesses must receive, and large and mid-size ones must send, since 1 Sep 2026. Small and micro businesses must send from 1 Sep 2027, through an approved platform.'), format: M('Factur-X, UBL or CII') },
  { country: M('Belgium'), status: M('Mandatory for B2B since 1 Jan 2026. Fines apply since April 2026.'), format: M('Peppol BIS Billing 3.0') },
  { country: M('Poland'), status: M('KSeF is mandatory: large companies since Feb 2026 and others since Apr 2026, with the smallest from 2027.'), format: M('KSeF FA(3): Billingua creates and reads it') },
  { country: M('Croatia'), status: M('B2B and B2G mandatory since 1 Jan 2026.'), format: M('EN 16931 UBL') },
  { country: M('Slovakia'), status: M('Domestic B2B from 1 Jan 2027.'), format: M('Peppol BIS Billing 3.0') },
  { country: M('Spain'), status: M('B2B e-invoicing is expected from late 2027 for large companies and 2028 for others. VERI*FACTU billing-software rules apply from 2027.'), format: M('UBL, CII, Facturae or EDIFACT') },
  { country: M('Netherlands'), status: M('B2G since 2019. B2B is planned for July 2030.'), format: M('Peppol BIS / NLCIUS') },
  { country: M('Norway'), status: M('Sending is mandatory from 1 Jan 2027.'), format: M('EHF / Peppol BIS Billing 3.0') },
  { country: M('Italy'), status: M('Mandatory for all B2B and B2C invoices since 2019, through the SDI exchange system.'), format: M('FatturaPA: Billingua creates and reads it') },
  { country: M('Romania, Greece'), status: M('National clearance systems are already mandatory (RO e-Factura, myDATA).'), format: M('National formats (not produced by Billingua)') },
  { country: M('Whole EU (ViDA)'), status: M('E-invoicing becomes the default for cross-border B2B, with digital reporting, from 1 Jul 2030.'), format: M('EN 16931') },
  { country: M('Australia, New Zealand, Singapore, Japan, UAE'), status: M('These run on Peppol. The UAE becomes mandatory from 2027, Singapore from 2028.'), format: M('Peppol (PINT variants for some countries)') },
];

export function Guide({ go }: { go: (route: string) => void }) {
  return (
    <article class="guide">
      <section class="hero">
        <h1>{T('E-invoices, without the headache.')}</h1>
        <p>
          <Rich
            text={T(
              "Country after country is replacing PDF and paper invoices with **structured e-invoices**: files that the customer's accounting software reads automatically. Billingua creates, checks, opens and converts them for free, in your browser. Nothing you type or open ever leaves your device.",
            )}
          />
        </p>
        <div class="hero-actions">
          <button class="btn primary" onClick={() => go('create')}>
            {T('Create an invoice')}
          </button>
          <button class="btn" onClick={() => go('open')}>
            {T('Check an invoice I received')}
          </button>
        </div>
      </section>

      <section>
        <h2>{T('What counts as an e-invoice?')}</h2>
        <p>
          <Rich
            text={T(
              'A PDF on its own is *not* an e-invoice any more. An e-invoice is data in a standard structure, **EN 16931** in Europe, written in one of two XML syntaxes (UBL or CII). The formats you hear about are all built on that:',
            )}
          />
        </p>
        <ul class="cards">
          <li>
            <strong>Factur-X / ZUGFeRD</strong>
            <span>{T('A normal PDF that people can read, with the XML hidden inside. Easiest for small businesses, accepted in Germany and France.')}</span>
          </li>
          <li>
            <strong>XRechnung</strong>
            <span>{T("Germany's version, with a few extra required fields (buyer reference, seller contact). Required by German public bodies.")}</span>
          </li>
          <li>
            <strong>Peppol BIS Billing 3.0</strong>
            <span>{T('The format used on the Peppol network, the "email for invoices" used in Belgium, the Nordics, Australia, Singapore and more.')}</span>
          </li>
          <li>
            <strong>KSeF FA(3)</strong>
            <span>{T("Poland's own structure. Every VAT invoice is uploaded to the national KSeF system, which numbers it and passes it on.")}</span>
          </li>
          <li>
            <strong>FatturaPA</strong>
            <span>{T("Italy's own format. Invoices travel through the SDI exchange system to the customer's recipient code or PEC address.")}</span>
          </li>
        </ul>
      </section>

      <section>
        <h2>{T('Where it is required')}</h2>
        <p class="small muted">{T('Status as of December 2026. Rules change; check with your tax adviser or the official source for your country.')}</p>
        <table class="mandates">
          <thead>
            <tr>
              <th>{T('Country')}</th>
              <th>{T('What applies')}</th>
              <th>{T('Format')}</th>
            </tr>
          </thead>
          <tbody>
            {MANDATES.map((m) => (
              <tr>
                <td>{T(m.country)}</td>
                <td>{T(m.status)}</td>
                <td>{T(m.format)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>{T('How Billingua checks your invoice')}</h2>
        <p>
          <Rich
            text={T(
              'While you type, Billingua runs the business rules of EN 16931, Peppol BIS 3.0 and XRechnung 3.0 and tells you in plain words what is missing, with a link straight to the field. Its rules are tested against the **official validators** (the CEN, OpenPeppol and KoSIT Schematron rules, plus PDF/A-3 checks for Factur-X), so a file Billingua calls ready passes those checks.',
            )}
          />
        </p>
      </section>

      <section>
        <h2>{T('Good to know')}</h2>
        <ul>
          <li>
            <Rich text={T('**Private by design.** No account, no server, no tracking. Your invoices and details are stored in this browser only. Use *Library → Back up* to keep a copy.')} />
          </li>
          <li>
            <Rich text={T('**Works offline.** Install it from your browser menu ("Install app" or "Add to Home Screen") and it keeps working without a connection.')} />
          </li>
          <li>
            <Rich text={T('**Old PDF invoices too.** Drop an ordinary PDF invoice on *Open & check* and Billingua reads its text on your device and fills in an e-invoice for you to check.')} />
          </li>
          <li>
            <Rich text={T('**Sending over Peppol** needs a Peppol access point (many accounting tools include one). Billingua creates the correct file; your access point delivers it.')} />
          </li>
          <li>
            <Rich text={T('**Sending to KSeF or SDI:** Billingua creates the file; you upload it to KSeF (the Ministry of Finance taxpayer app or your accounting software) or send it to SDI (the Agenzia delle Entrate portal or an intermediary). Signing in to those systems stays with you.')} />
          </li>
          <li>
            <Rich text={T('**Not covered yet:** Romania, Greece and Hungary clearance systems, and India, Saudi Arabia or Malaysia formats.')} />
          </li>
          <li>{T('Billingua helps you produce correct files, but it is not tax advice. Check VAT treatment (rates, reverse charge, exemptions) with your adviser.')}</li>
        </ul>
      </section>
    </article>
  );
}
