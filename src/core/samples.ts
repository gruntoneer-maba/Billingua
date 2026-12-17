import { M } from '../i18n';
import { addDays, emptyInvoice, emptyLine, emptyParty, today, type Invoice } from './model';
import type { FormatId } from './formats';

export interface Sample {
  id: string;
  title: string;
  blurb: string;
  format: FormatId;
  make: () => Invoice;
}

function base(): Invoice {
  const inv = emptyInvoice();
  inv.issueDate = today();
  inv.dueDate = addDays(inv.issueDate, 30);
  return inv;
}

/** A French design studio invoicing a German company: Factur-X with two VAT-standard lines and a discount. */
function studio(): Invoice {
  const inv = base();
  inv.number = 'F-2026-0142';
  inv.currency = 'EUR';
  inv.buyerReference = 'PO-88412';
  inv.orderReference = 'PO-88412';
  inv.seller = {
    ...emptyParty(),
    name: 'Atelier Lumière SARL',
    legalId: '85234567800012',
    legalIdScheme: '0009',
    vatId: 'FR32852345678',
    legalInfo: 'SARL au capital de 10 000 EUR, RCS Lyon 852 345 678',
    address: { line1: '14 rue des Tanneurs', line2: '', city: 'Lyon', postcode: '69002', region: '', country: 'FR' },
    endpoint: { scheme: '0009', id: '85234567800012' },
    contactName: 'Camille Durand',
    contactPhone: '+33 4 72 00 11 22',
    contactEmail: 'billing@atelier-lumiere.example',
  };
  inv.buyer = {
    ...emptyParty(),
    name: 'Nordwind Logistik GmbH',
    vatId: 'DE298765432',
    legalId: 'HRB 112233',
    address: { line1: 'Speicherstraße 8', line2: '', city: 'Hamburg', postcode: '20457', region: '', country: 'DE' },
    endpoint: { scheme: '9930', id: 'DE298765432' },
    contactName: 'Jonas Becker',
    contactEmail: 'ap@nordwind.example',
  };
  inv.lines = [
    { ...emptyLine(1, 20), name: 'Brand identity design', description: 'Logo, colour palette and type system', quantity: 1, unit: 'LS', price: 4800 },
    { ...emptyLine(2, 20), name: 'Art direction', description: 'Photo shoot direction, 2 days', quantity: 16, unit: 'HUR', price: 95, allowance: 120, allowanceReason: 'Loyalty discount' },
  ];
  inv.payment = { ...inv.payment, means: '58', iban: 'FR7630006000011234567890189', bic: 'AGRIFRPP', accountName: 'Atelier Lumière SARL', reference: 'F-2026-0142', terms: 'Payment within 30 days. Late payment penalty: 3x legal interest rate, plus EUR 40 recovery fee.' };
  inv.notes = 'Thank you for your trust.';
  return inv;
}

/** A German IT consultant billing a public authority: XRechnung with Leitweg-ID. */
function authority(): Invoice {
  const inv = base();
  inv.number = 'RE-2026-0917';
  inv.buyerReference = '04011000-12345-34';
  inv.periodStart = `${inv.issueDate.slice(0, 7)}-01`;
  inv.periodEnd = inv.issueDate;
  inv.seller = {
    ...emptyParty(),
    name: 'Krause IT-Beratung',
    vatId: 'DE123456789',
    taxNumber: '201/123/45678',
    address: { line1: 'Lindenallee 21', line2: '', city: 'Köln', postcode: '50668', region: '', country: 'DE' },
    endpoint: { scheme: '9930', id: 'DE123456789' },
    contactName: 'Petra Krause',
    contactPhone: '+49 221 555 0199',
    contactEmail: 'rechnung@krause-it.example',
  };
  inv.buyer = {
    ...emptyParty(),
    name: 'Stadtverwaltung Musterstadt, Amt für Digitales',
    address: { line1: 'Rathausplatz 1', line2: '', city: 'Musterstadt', postcode: '12345', region: '', country: 'DE' },
    endpoint: { scheme: '0204', id: '04011000-12345-34' },
  };
  inv.lines = [
    { ...emptyLine(1, 19), name: 'IT-Beratung Netzwerkmigration', quantity: 32, unit: 'HUR', price: 110 },
    { ...emptyLine(2, 19), name: 'Reisekostenpauschale', quantity: 3, unit: 'DAY', price: 45 },
    { ...emptyLine(3, 7), name: 'Fachbuch „Netzwerke heute“', quantity: 2, unit: 'C62', price: 39.9 },
  ];
  inv.payment = { ...inv.payment, means: '58', iban: 'DE02120300000000202051', bic: 'BYLADEM1001', accountName: 'Petra Krause', reference: 'RE-2026-0917', terms: 'Zahlbar innerhalb von 30 Tagen ohne Abzug.' };
  return inv;
}

/** A Belgian wholesaler shipping to a Dutch customer over Peppol: intra-community supply (category K). */
function wholesale(): Invoice {
  const inv = base();
  inv.number = 'INV-58213';
  inv.buyerReference = 'Purchasing / 4471';
  inv.orderReference = '4471';
  inv.deliveryDate = inv.issueDate;
  inv.deliverTo = { name: 'De Groene Boon, warehouse', address: { line1: 'Kanaalweg 4', line2: '', city: 'Utrecht', postcode: '3526 KL', region: '', country: 'NL' } };
  inv.seller = {
    ...emptyParty(),
    name: 'Van Damme Koffie NV',
    vatId: 'BE0412345614',
    legalId: '0412345614',
    legalIdScheme: '0208',
    address: { line1: 'Havenlaan 55', line2: '', city: 'Antwerpen', postcode: '2000', region: '', country: 'BE' },
    endpoint: { scheme: '0208', id: '0412345614' },
    contactName: 'Sales desk',
    contactPhone: '+32 3 555 01 23',
    contactEmail: 'invoices@vandamme.example',
  };
  inv.buyer = {
    ...emptyParty(),
    name: 'De Groene Boon B.V.',
    vatId: 'NL859123456B01',
    legalId: '12345678',
    legalIdScheme: '0106',
    address: { line1: 'Oudegracht 120', line2: '', city: 'Utrecht', postcode: '3511 AW', region: '', country: 'NL' },
    endpoint: { scheme: '0106', id: '12345678' },
  };
  inv.lines = [
    { ...emptyLine(1, 0, 'K'), name: 'Arabica beans, Ethiopia Sidamo', sellerItemId: 'ARB-ETH-1K', quantity: 120, unit: 'KGM', price: 18.4 },
    { ...emptyLine(2, 0, 'K'), name: 'Robusta beans, Vietnam', sellerItemId: 'ROB-VN-1K', quantity: 60, unit: 'KGM', price: 9.75 },
  ];
  inv.allowancesCharges = [{ charge: true, amount: 85, reason: 'Freight', reasonCode: 'FC', vatCategory: 'K', vatRate: 0 }];
  inv.exemptions = [{ category: 'K', reason: 'Intra-Community supply', code: 'VATEX-EU-IC' }];
  inv.payment = { ...inv.payment, means: '30', iban: 'BE71096123456769', bic: 'GKCCBEBB', reference: '+++090/9337/55493+++', terms: 'Net 30 days' };
  return inv;
}

/** A Warsaw software house invoicing a Kraków retailer: KSeF FA(3) in PLN. */
function warsaw(): Invoice {
  const inv = base();
  inv.number = 'FV/2026/12/031';
  inv.currency = 'PLN';
  inv.orderReference = 'ZAM-7781';
  inv.deliveryDate = inv.issueDate;
  inv.seller = {
    ...emptyParty(),
    name: 'Wisła Software sp. z o.o.',
    vatId: 'PL1234563218',
    legalId: '0000123456',
    address: { line1: 'ul. Marszałkowska 84/92', line2: '', city: 'Warszawa', postcode: '00-514', region: '', country: 'PL' },
    endpoint: { scheme: '9945', id: 'PL1234563218' },
    contactName: 'Anna Nowak',
    contactPhone: '+48 22 555 01 20',
    contactEmail: 'faktury@wisla-software.example',
  };
  inv.buyer = {
    ...emptyParty(),
    name: 'Sukiennice Handel S.A.',
    vatId: 'PL9876543210',
    address: { line1: 'Rynek Główny 1', line2: '', city: 'Kraków', postcode: '31-042', region: '', country: 'PL' },
    endpoint: { scheme: '9945', id: 'PL9876543210' },
  };
  inv.lines = [
    { ...emptyLine(1, 23), name: 'Wdrożenie systemu sprzedaży', description: 'Etap 2 z 3', quantity: 1, unit: 'LS', price: 18500 },
    { ...emptyLine(2, 23), name: 'Szkolenie użytkowników', quantity: 12, unit: 'HUR', price: 240 },
    { ...emptyLine(3, 8), name: 'Licencja na podręcznik (e-book)', quantity: 5, unit: 'C62', price: 79 },
  ];
  inv.payment = { ...inv.payment, means: '30', iban: 'PL61109010140000071219812874', bic: 'WBKPPLPP', accountName: 'Wisła Software sp. z o.o.', reference: 'FV/2026/12/031', terms: 'Płatność przelewem w terminie 14 dni.' };
  inv.dueDate = addDays(inv.issueDate, 14);
  return inv;
}

/** A Milan design studio invoicing a Turin shop: FatturaPA for SDI. */
function milano(): Invoice {
  const inv = base();
  inv.number = '2026/118';
  inv.orderReference = 'ORD-5521';
  inv.seller = {
    ...emptyParty(),
    name: 'Studio Navigli S.r.l.',
    vatId: 'IT12345670017',
    taxNumber: '12345670017',
    address: { line1: 'Via Vigevano 18', line2: '', city: 'Milano', postcode: '20144', region: 'MI', country: 'IT' },
    contactName: 'Giulia Rossi',
    contactPhone: '+39 02 5550 1234',
    contactEmail: 'amministrazione@studionavigli.example',
  };
  inv.buyer = {
    ...emptyParty(),
    name: 'Bottega Po S.n.c.',
    vatId: 'IT09876540011',
    address: { line1: 'Via Po 21', line2: '', city: 'Torino', postcode: '10124', region: 'TO', country: 'IT' },
    endpoint: { scheme: '0205', id: 'ABC1234' },
  };
  inv.lines = [
    { ...emptyLine(1, 22), name: 'Progetto grafico vetrina', description: 'Concept e rendering', quantity: 1, unit: 'LS', price: 2400 },
    { ...emptyLine(2, 22), name: 'Allestimento', quantity: 8, unit: 'HUR', price: 55, allowance: 40, allowanceReason: 'Sconto' },
  ];
  inv.payment = { ...inv.payment, means: '58', iban: 'IT60X0542811101000000123456', bic: 'BPMOIT22XXX', accountName: 'Studio Navigli S.r.l.', reference: 'Fattura 2026/118', terms: 'Bonifico a 30 giorni data fattura.' };
  return inv;
}

export const SAMPLES: Sample[] = [
  { id: 'studio', title: M('French studio → German client'), blurb: M('Factur-X PDF, 20% VAT, a line discount'), format: 'facturx', make: studio },
  { id: 'authority', title: M('German consultant → city council'), blurb: M('XRechnung with Leitweg-ID, two VAT rates'), format: 'xrechnung-ubl', make: authority },
  { id: 'warsaw', title: M('Polish software house → Polish client'), blurb: M('KSeF FA(3), 23% and 8% VAT, PLN'), format: 'ksef', make: warsaw },
  { id: 'milano', title: M('Italian design studio → Italian shop'), blurb: M('FatturaPA for SDI, 22% VAT, recipient code'), format: 'fatturapa', make: milano },
  { id: 'wholesale', title: M('Belgian wholesaler → Dutch shop'), blurb: M('Peppol, intra-EU supply, freight charge'), format: 'peppol', make: wholesale },
];
