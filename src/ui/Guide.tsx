/** Plain-language guide: what e-invoicing is, which format each country wants, and what Billingua does. Dates as researched in December 2026. */

const MANDATES: { country: string; status: string; format: string }[] = [
  { country: 'Germany', status: 'Everyone must be able to receive since Jan 2025. Businesses over €800k turnover must send from Jan 2027; everyone else from Jan 2028.', format: 'XRechnung or Factur-X/ZUGFeRD (EN 16931 profile or higher)' },
  { country: 'France', status: 'All businesses must receive, and large and mid-size ones must send, since 1 Sep 2026. Small and micro businesses must send from 1 Sep 2027, through an approved platform.', format: 'Factur-X, UBL or CII' },
  { country: 'Belgium', status: 'Mandatory for B2B since 1 Jan 2026. Fines apply since April 2026.', format: 'Peppol BIS Billing 3.0' },
  { country: 'Poland', status: 'KSeF is mandatory: large companies since Feb 2026 and others since Apr 2026, with the smallest from 2027.', format: 'KSeF FA(3) structure (not produced by Billingua)' },
  { country: 'Croatia', status: 'B2B and B2G mandatory since 1 Jan 2026.', format: 'EN 16931 UBL' },
  { country: 'Slovakia', status: 'Domestic B2B from 1 Jan 2027.', format: 'Peppol BIS Billing 3.0' },
  { country: 'Spain', status: 'B2B e-invoicing is expected from late 2027 for large companies and 2028 for others. VERI*FACTU billing-software rules apply from 2027.', format: 'UBL, CII, Facturae or EDIFACT' },
  { country: 'Netherlands', status: 'B2G since 2019. B2B is planned for July 2030.', format: 'Peppol BIS / NLCIUS' },
  { country: 'Norway', status: 'Sending is mandatory from 1 Jan 2027.', format: 'EHF / Peppol BIS Billing 3.0' },
  { country: 'Italy, Romania, Greece', status: 'National clearance systems are already mandatory (SDI, RO e-Factura, myDATA).', format: 'National formats (not produced by Billingua)' },
  { country: 'Whole EU (ViDA)', status: 'E-invoicing becomes the default for cross-border B2B, with digital reporting, from 1 Jul 2030.', format: 'EN 16931' },
  { country: 'Australia, New Zealand, Singapore, Japan, UAE', status: 'These run on Peppol. The UAE becomes mandatory from 2027, Singapore from 2028.', format: 'Peppol (PINT variants for some countries)' },
];

export function Guide({ go }: { go: (route: string) => void }) {
  return (
    <article class="guide">
      <section class="hero">
        <h1>E-invoices, without the headache.</h1>
        <p>
          Country after country is replacing PDF and paper invoices with <strong>structured e-invoices</strong>: files that the customer's accounting software reads automatically. Billingua creates,
          checks, opens and converts them for free, in your browser. Nothing you type or open ever leaves your device.
        </p>
        <div class="hero-actions">
          <button class="btn primary" onClick={() => go('create')}>
            Create an invoice
          </button>
          <button class="btn" onClick={() => go('open')}>
            Check an invoice I received
          </button>
        </div>
      </section>

      <section>
        <h2>What counts as an e-invoice?</h2>
        <p>
          A PDF on its own is <em>not</em> an e-invoice any more. An e-invoice is data in a standard structure, <strong>EN 16931</strong> in Europe, written in one of two XML syntaxes (UBL or CII). The
          formats you hear about are all built on that:
        </p>
        <ul class="cards">
          <li>
            <strong>Factur-X / ZUGFeRD</strong>
            <span>A normal PDF that people can read, with the XML hidden inside. Easiest for small businesses, accepted in Germany and France.</span>
          </li>
          <li>
            <strong>XRechnung</strong>
            <span>Germany's version, with a few extra required fields (buyer reference, seller contact). Required by German public bodies.</span>
          </li>
          <li>
            <strong>Peppol BIS Billing 3.0</strong>
            <span>The format used on the Peppol network, the "email for invoices" used in Belgium, the Nordics, Australia, Singapore and more.</span>
          </li>
        </ul>
      </section>

      <section>
        <h2>Where it is required</h2>
        <p class="small muted">Status as of December 2026. Rules change; check with your tax adviser or the official source for your country.</p>
        <table class="mandates">
          <thead>
            <tr>
              <th>Country</th>
              <th>What applies</th>
              <th>Format</th>
            </tr>
          </thead>
          <tbody>
            {MANDATES.map((m) => (
              <tr>
                <td>{m.country}</td>
                <td>{m.status}</td>
                <td>{m.format}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>How Billingua checks your invoice</h2>
        <p>
          While you type, Billingua runs the business rules of EN 16931, Peppol BIS 3.0 and XRechnung 3.0 and tells you in plain words what is missing, with a link straight to the field. Its rules are tested
          against the <strong>official validators</strong> (the CEN, OpenPeppol and KoSIT Schematron rules, plus PDF/A-3 checks for Factur-X), so a file Billingua calls ready passes those checks.
        </p>
      </section>

      <section>
        <h2>Good to know</h2>
        <ul>
          <li>
            <strong>Private by design.</strong> No account, no server, no tracking. Your invoices and details are stored in this browser only. Use <em>Library → Back up</em> to keep a copy.
          </li>
          <li>
            <strong>Works offline.</strong> Install it from your browser menu ("Install app" or "Add to Home Screen") and it keeps working without a connection.
          </li>
          <li>
            <strong>Sending over Peppol</strong> needs a Peppol access point (many accounting tools include one). Billingua creates the correct file; your access point delivers it.
          </li>
          <li>
            <strong>Not covered yet:</strong> national clearance systems (Italy SDI, Poland KSeF, Romania, Greece, Hungary), and India, Saudi Arabia or Malaysia formats.
          </li>
          <li>Billingua helps you produce correct files, but it is not tax advice. Check VAT treatment (rates, reverse charge, exemptions) with your adviser.</li>
        </ul>
      </section>
    </article>
  );
}
