/** Labels printed on the human-readable invoice (PDF and on-screen preview). */
export type Lang = 'en' | 'de' | 'fr' | 'nl' | 'es' | 'it' | 'pl' | 'pt';

export const LANGS: { code: Lang; name: string; locale: string }[] = [
  { code: 'en', name: 'English', locale: 'en-GB' },
  { code: 'de', name: 'Deutsch', locale: 'de-DE' },
  { code: 'fr', name: 'Français', locale: 'fr-FR' },
  { code: 'nl', name: 'Nederlands', locale: 'nl-NL' },
  { code: 'es', name: 'Español', locale: 'es-ES' },
  { code: 'it', name: 'Italiano', locale: 'it-IT' },
  { code: 'pl', name: 'Polski', locale: 'pl-PL' },
  { code: 'pt', name: 'Português', locale: 'pt-PT' },
];

type Key =
  | 'invoice' | 'creditNote' | 'corrected' | 'selfBilled' | 'partial' | 'prepayment' | 'number' | 'date' | 'due' | 'delivery' | 'period'
  | 'from' | 'to' | 'deliverTo' | 'vat' | 'taxNo' | 'regNo' | 'buyerRef' | 'orderRef' | 'contractRef' | 'projectRef' | 'precedingInvoice'
  | 'item' | 'qty' | 'unitPrice' | 'vatPct' | 'amount' | 'subtotal' | 'allowance' | 'charge' | 'netTotal' | 'vatOn' | 'total' | 'prepaid' | 'amountDue'
  | 'payment' | 'iban' | 'bic' | 'accountHolder' | 'reference' | 'terms' | 'mandate' | 'creditorId' | 'debitFrom' | 'page' | 'of' | 'embedded' | 'contact' | 'discount' | 'notes' | 'exemption' | 'scanToPay';

const L: Record<Lang, Record<Key, string>> = {
  en: {
    invoice: 'Invoice', creditNote: 'Credit note', corrected: 'Corrected invoice', selfBilled: 'Self-billed invoice', partial: 'Partial invoice', prepayment: 'Prepayment invoice',
    number: 'Number', date: 'Date', due: 'Due date', delivery: 'Delivery date', period: 'Period', from: 'From', to: 'Bill to', deliverTo: 'Deliver to',
    vat: 'VAT no.', taxNo: 'Tax no.', regNo: 'Reg. no.', buyerRef: 'Your reference', orderRef: 'Order', contractRef: 'Contract', projectRef: 'Project', precedingInvoice: 'Corrects invoice',
    item: 'Description', qty: 'Qty', unitPrice: 'Unit price', vatPct: 'VAT', amount: 'Amount', subtotal: 'Subtotal', allowance: 'Discount', charge: 'Charge',
    netTotal: 'Total excl. VAT', vatOn: 'VAT {rate} on {base}', total: 'Total incl. VAT', prepaid: 'Already paid', amountDue: 'Amount due',
    payment: 'Payment', iban: 'IBAN', bic: 'BIC', accountHolder: 'Account holder', reference: 'Reference', terms: 'Terms', mandate: 'Mandate ref.', creditorId: 'Creditor ID', debitFrom: 'Debited from',
    page: 'Page', of: 'of', embedded: 'This PDF contains the machine-readable e-invoice ({format}). Made with Billingua.', contact: 'Contact', discount: 'discount', notes: 'Notes', exemption: 'VAT note', scanToPay: 'Scan with your banking app to pay',
  },
  de: {
    invoice: 'Rechnung', creditNote: 'Gutschrift', corrected: 'Rechnungskorrektur', selfBilled: 'Gutschrift (Selbstfakturierung)', partial: 'Abschlagsrechnung', prepayment: 'Vorauszahlungsrechnung',
    number: 'Nummer', date: 'Datum', due: 'Fällig am', delivery: 'Lieferdatum', period: 'Leistungszeitraum', from: 'Von', to: 'Rechnung an', deliverTo: 'Lieferung an',
    vat: 'USt-IdNr.', taxNo: 'Steuernr.', regNo: 'Reg.-Nr.', buyerRef: 'Ihre Referenz', orderRef: 'Bestellung', contractRef: 'Vertrag', projectRef: 'Projekt', precedingInvoice: 'Korrigiert Rechnung',
    item: 'Beschreibung', qty: 'Menge', unitPrice: 'Einzelpreis', vatPct: 'USt.', amount: 'Betrag', subtotal: 'Zwischensumme', allowance: 'Nachlass', charge: 'Zuschlag',
    netTotal: 'Gesamt netto', vatOn: 'USt. {rate} auf {base}', total: 'Gesamt brutto', prepaid: 'Bereits gezahlt', amountDue: 'Zahlbetrag',
    payment: 'Zahlung', iban: 'IBAN', bic: 'BIC', accountHolder: 'Kontoinhaber', reference: 'Verwendungszweck', terms: 'Bedingungen', mandate: 'Mandatsreferenz', creditorId: 'Gläubiger-ID', debitFrom: 'Abbuchung von',
    page: 'Seite', of: 'von', embedded: 'Diese PDF enthält die maschinenlesbare E-Rechnung ({format}). Erstellt mit Billingua.', contact: 'Kontakt', discount: 'Rabatt', notes: 'Hinweise', exemption: 'Steuerhinweis', scanToPay: 'Mit der Banking-App scannen und zahlen',
  },
  fr: {
    invoice: 'Facture', creditNote: 'Avoir', corrected: 'Facture rectificative', selfBilled: 'Autofacture', partial: 'Facture partielle', prepayment: "Facture d'acompte",
    number: 'Numéro', date: 'Date', due: "Date d'échéance", delivery: 'Date de livraison', period: 'Période', from: 'De', to: 'Facturé à', deliverTo: 'Livré à',
    vat: 'N° TVA', taxNo: 'N° fiscal', regNo: 'Immatriculation', buyerRef: 'Votre référence', orderRef: 'Commande', contractRef: 'Contrat', projectRef: 'Projet', precedingInvoice: 'Rectifie la facture',
    item: 'Désignation', qty: 'Qté', unitPrice: 'Prix unitaire', vatPct: 'TVA', amount: 'Montant', subtotal: 'Sous-total', allowance: 'Remise', charge: 'Frais',
    netTotal: 'Total HT', vatOn: 'TVA {rate} sur {base}', total: 'Total TTC', prepaid: 'Déjà payé', amountDue: 'Net à payer',
    payment: 'Paiement', iban: 'IBAN', bic: 'BIC', accountHolder: 'Titulaire', reference: 'Référence', terms: 'Conditions', mandate: 'Réf. mandat', creditorId: 'ICS', debitFrom: 'Compte débité',
    page: 'Page', of: 'sur', embedded: 'Ce PDF contient la facture électronique lisible par machine ({format}). Créé avec Billingua.', contact: 'Contact', discount: 'remise', notes: 'Remarques', exemption: 'Mention TVA', scanToPay: 'Scannez avec votre appli bancaire pour payer',
  },
  nl: {
    invoice: 'Factuur', creditNote: 'Creditnota', corrected: 'Gecorrigeerde factuur', selfBilled: 'Self-billing factuur', partial: 'Deelfactuur', prepayment: 'Voorschotfactuur',
    number: 'Nummer', date: 'Datum', due: 'Vervaldatum', delivery: 'Leverdatum', period: 'Periode', from: 'Van', to: 'Factuur aan', deliverTo: 'Leveren aan',
    vat: 'Btw-nr.', taxNo: 'Fiscaal nr.', regNo: 'KvK/Ondernemingsnr.', buyerRef: 'Uw referentie', orderRef: 'Bestelling', contractRef: 'Contract', projectRef: 'Project', precedingInvoice: 'Corrigeert factuur',
    item: 'Omschrijving', qty: 'Aantal', unitPrice: 'Prijs', vatPct: 'Btw', amount: 'Bedrag', subtotal: 'Subtotaal', allowance: 'Korting', charge: 'Toeslag',
    netTotal: 'Totaal excl. btw', vatOn: 'Btw {rate} over {base}', total: 'Totaal incl. btw', prepaid: 'Reeds betaald', amountDue: 'Te betalen',
    payment: 'Betaling', iban: 'IBAN', bic: 'BIC', accountHolder: 'Rekeninghouder', reference: 'Mededeling', terms: 'Voorwaarden', mandate: 'Mandaatref.', creditorId: 'Incassant-ID', debitFrom: 'Afgeschreven van',
    page: 'Pagina', of: 'van', embedded: 'Deze PDF bevat de machineleesbare e-factuur ({format}). Gemaakt met Billingua.', contact: 'Contact', discount: 'korting', notes: 'Opmerkingen', exemption: 'Btw-vermelding', scanToPay: 'Scan met je bank-app om te betalen',
  },
  es: {
    invoice: 'Factura', creditNote: 'Factura rectificativa (abono)', corrected: 'Factura rectificativa', selfBilled: 'Autofactura', partial: 'Factura parcial', prepayment: 'Factura de anticipo',
    number: 'Número', date: 'Fecha', due: 'Vencimiento', delivery: 'Fecha de entrega', period: 'Periodo', from: 'De', to: 'Facturar a', deliverTo: 'Entregar a',
    vat: 'NIF-IVA', taxNo: 'NIF', regNo: 'Registro', buyerRef: 'Su referencia', orderRef: 'Pedido', contractRef: 'Contrato', projectRef: 'Proyecto', precedingInvoice: 'Rectifica la factura',
    item: 'Descripción', qty: 'Cant.', unitPrice: 'Precio unit.', vatPct: 'IVA', amount: 'Importe', subtotal: 'Subtotal', allowance: 'Descuento', charge: 'Recargo',
    netTotal: 'Base imponible', vatOn: 'IVA {rate} sobre {base}', total: 'Total', prepaid: 'Ya pagado', amountDue: 'Importe a pagar',
    payment: 'Pago', iban: 'IBAN', bic: 'BIC', accountHolder: 'Titular', reference: 'Referencia', terms: 'Condiciones', mandate: 'Ref. mandato', creditorId: 'ID acreedor', debitFrom: 'Cuenta de cargo',
    page: 'Página', of: 'de', embedded: 'Este PDF contiene la factura electrónica legible por máquina ({format}). Creado con Billingua.', contact: 'Contacto', discount: 'descuento', notes: 'Notas', exemption: 'Mención IVA', scanToPay: 'Escanee con su app bancaria para pagar',
  },
  it: {
    invoice: 'Fattura', creditNote: 'Nota di credito', corrected: 'Fattura rettificativa', selfBilled: 'Autofattura', partial: 'Fattura parziale', prepayment: 'Fattura di acconto',
    number: 'Numero', date: 'Data', due: 'Scadenza', delivery: 'Data di consegna', period: 'Periodo', from: 'Da', to: 'Fatturare a', deliverTo: 'Consegnare a',
    vat: 'P. IVA', taxNo: 'Cod. fiscale', regNo: 'Registro', buyerRef: 'Vostro riferimento', orderRef: 'Ordine', contractRef: 'Contratto', projectRef: 'Progetto', precedingInvoice: 'Rettifica la fattura',
    item: 'Descrizione', qty: 'Qtà', unitPrice: 'Prezzo unit.', vatPct: 'IVA', amount: 'Importo', subtotal: 'Subtotale', allowance: 'Sconto', charge: 'Maggiorazione',
    netTotal: 'Imponibile', vatOn: 'IVA {rate} su {base}', total: 'Totale', prepaid: 'Già pagato', amountDue: 'Totale da pagare',
    payment: 'Pagamento', iban: 'IBAN', bic: 'BIC', accountHolder: 'Intestatario', reference: 'Causale', terms: 'Condizioni', mandate: 'Rif. mandato', creditorId: 'ID creditore', debitFrom: 'Conto addebitato',
    page: 'Pagina', of: 'di', embedded: 'Questo PDF contiene la fattura elettronica leggibile da macchina ({format}). Creato con Billingua.', contact: 'Contatto', discount: 'sconto', notes: 'Note', exemption: 'Nota IVA', scanToPay: 'Scansiona con l\'app della banca per pagare',
  },
  pl: {
    invoice: 'Faktura', creditNote: 'Faktura korygująca (uznanie)', corrected: 'Faktura korygująca', selfBilled: 'Samofakturowanie', partial: 'Faktura częściowa', prepayment: 'Faktura zaliczkowa',
    number: 'Numer', date: 'Data wystawienia', due: 'Termin płatności', delivery: 'Data dostawy', period: 'Okres', from: 'Sprzedawca', to: 'Nabywca', deliverTo: 'Adres dostawy',
    vat: 'NIP/VAT', taxNo: 'Nr podatkowy', regNo: 'KRS/REGON', buyerRef: 'Wasz numer', orderRef: 'Zamówienie', contractRef: 'Umowa', projectRef: 'Projekt', precedingInvoice: 'Koryguje fakturę',
    item: 'Nazwa', qty: 'Ilość', unitPrice: 'Cena jedn.', vatPct: 'VAT', amount: 'Wartość', subtotal: 'Suma częściowa', allowance: 'Rabat', charge: 'Dopłata',
    netTotal: 'Razem netto', vatOn: 'VAT {rate} od {base}', total: 'Razem brutto', prepaid: 'Już zapłacono', amountDue: 'Do zapłaty',
    payment: 'Płatność', iban: 'IBAN', bic: 'BIC', accountHolder: 'Właściciel rachunku', reference: 'Tytuł przelewu', terms: 'Warunki', mandate: 'Nr mandatu', creditorId: 'ID wierzyciela', debitFrom: 'Obciążany rachunek',
    page: 'Strona', of: 'z', embedded: 'Ten PDF zawiera fakturę elektroniczną do odczytu maszynowego ({format}). Utworzono w Billingua.', contact: 'Kontakt', discount: 'rabat', notes: 'Uwagi', exemption: 'Adnotacja VAT', scanToPay: 'Zeskanuj aplikacją banku, aby zapłacić',
  },
  pt: {
    invoice: 'Fatura', creditNote: 'Nota de crédito', corrected: 'Fatura retificativa', selfBilled: 'Autofaturação', partial: 'Fatura parcial', prepayment: 'Fatura de adiantamento',
    number: 'Número', date: 'Data', due: 'Vencimento', delivery: 'Data de entrega', period: 'Período', from: 'De', to: 'Faturar a', deliverTo: 'Entregar a',
    vat: 'NIF/IVA', taxNo: 'N.º fiscal', regNo: 'Registo', buyerRef: 'Sua referência', orderRef: 'Encomenda', contractRef: 'Contrato', projectRef: 'Projeto', precedingInvoice: 'Retifica a fatura',
    item: 'Descrição', qty: 'Qtd.', unitPrice: 'Preço unit.', vatPct: 'IVA', amount: 'Valor', subtotal: 'Subtotal', allowance: 'Desconto', charge: 'Encargo',
    netTotal: 'Total sem IVA', vatOn: 'IVA {rate} sobre {base}', total: 'Total com IVA', prepaid: 'Já pago', amountDue: 'Valor a pagar',
    payment: 'Pagamento', iban: 'IBAN', bic: 'BIC', accountHolder: 'Titular', reference: 'Referência', terms: 'Condições', mandate: 'Ref. mandato', creditorId: 'ID credor', debitFrom: 'Conta debitada',
    page: 'Página', of: 'de', embedded: 'Este PDF contém a fatura eletrónica legível por máquina ({format}). Criado com o Billingua.', contact: 'Contacto', discount: 'desconto', notes: 'Notas', exemption: 'Menção IVA', scanToPay: 'Leia com a app do seu banco para pagar',
  },
};

export const t = (lang: Lang, k: Key, vars: Record<string, string> = {}): string =>
  L[lang][k].replace(/\{(\w+)\}/g, (_, v: string) => vars[v] ?? '');

export const locale = (lang: Lang): string => LANGS.find((l) => l.code === lang)?.locale ?? 'en-GB';

/** A sensible default document language from the seller's country. */
export function langFor(country: string): Lang {
  const m: Record<string, Lang> = { DE: 'de', AT: 'de', CH: 'de', LI: 'de', FR: 'fr', LU: 'fr', MC: 'fr', NL: 'nl', BE: 'nl', ES: 'es', IT: 'it', SM: 'it', PL: 'pl', PT: 'pt', BR: 'pt' };
  return m[country] ?? 'en';
}

export function docTitle(lang: Lang, typeCode: string): string {
  const m: Record<string, Key> = { '381': 'creditNote', '384': 'corrected', '389': 'selfBilled', '326': 'partial', '386': 'prepayment' };
  return t(lang, m[typeCode] ?? 'invoice');
}

export function money(x: number, currency: string, lang: Lang): string {
  try {
    return new Intl.NumberFormat(locale(lang), { style: 'currency', currency, currencyDisplay: 'symbol' }).format(x);
  } catch {
    return `${x.toFixed(2)} ${currency}`;
  }
}

export function qty(x: number, lang: Lang): string {
  return new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 4 }).format(x);
}

export function date(iso: string, lang: Lang): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat(locale(lang), { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(d);
}

const UNIT_NAMES: Record<string, Partial<Record<Lang, string>>> = {
  C62: { en: 'pc', de: 'Stk.', fr: 'pce', nl: 'st.', es: 'ud.', it: 'pz.', pl: 'szt.', pt: 'un.' },
  H87: { en: 'pc', de: 'Stk.', fr: 'pce', nl: 'st.', es: 'ud.', it: 'pz.', pl: 'szt.', pt: 'un.' },
  HUR: { en: 'h', de: 'Std.', fr: 'h', nl: 'uur', es: 'h', it: 'h', pl: 'godz.', pt: 'h' },
  DAY: { en: 'days', de: 'Tage', fr: 'jours', nl: 'dagen', es: 'días', it: 'giorni', pl: 'dni', pt: 'dias' },
  WEE: { en: 'weeks', de: 'Wochen', fr: 'semaines', nl: 'weken', es: 'semanas', it: 'settimane', pl: 'tyg.', pt: 'semanas' },
  MON: { en: 'months', de: 'Monate', fr: 'mois', nl: 'maanden', es: 'meses', it: 'mesi', pl: 'mies.', pt: 'meses' },
  ANN: { en: 'years', de: 'Jahre', fr: 'ans', nl: 'jaar', es: 'años', it: 'anni', pl: 'lata', pt: 'anos' },
  MIN: { en: 'min', de: 'Min.', fr: 'min', nl: 'min', es: 'min', it: 'min', pl: 'min', pt: 'min' },
  LS: { en: 'lump sum', de: 'pauschal', fr: 'forfait', nl: 'forfait', es: 'global', it: 'forfait', pl: 'ryczałt', pt: 'global' },
  KGM: { en: 'kg' }, GRM: { en: 'g' }, TNE: { en: 't' }, MTR: { en: 'm' }, KMT: { en: 'km' }, MTK: { en: 'm²' }, MTQ: { en: 'm³' },
  LTR: { en: 'l' }, KWH: { en: 'kWh' },
  SET: { en: 'sets', de: 'Sätze', fr: 'lots', nl: 'sets', es: 'juegos', it: 'set', pl: 'kpl.', pt: 'conjuntos' },
  PR: { en: 'pairs', de: 'Paar', fr: 'paires', nl: 'paar', es: 'pares', it: 'paia', pl: 'par', pt: 'pares' },
  XPK: { en: 'packs', de: 'Pakete', fr: 'colis', nl: 'pakken', es: 'paquetes', it: 'pacchi', pl: 'opak.', pt: 'pacotes' },
  XBX: { en: 'boxes', de: 'Kartons', fr: 'boîtes', nl: 'dozen', es: 'cajas', it: 'scatole', pl: 'kart.', pt: 'caixas' },
  E48: { en: 'units', de: 'Einheiten', fr: 'unités', nl: 'eenheden', es: 'unidades', it: 'unità', pl: 'jedn.', pt: 'unidades' },
};

/** A short, localised unit name for printing; falls back to the UN/ECE code. */
export function unitName(code: string, lang: Lang): string {
  const u = UNIT_NAMES[code];
  return u?.[lang] ?? u?.en ?? code;
}
