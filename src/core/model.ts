/**
 * Billingua's invoice model: a practical subset of the EN 16931 semantic data model.
 * Each field notes the business term (BT/BG) it maps to, so the XML writers, readers and
 * rule checks all speak the same language.
 */

export type VatCategory = 'S' | 'Z' | 'E' | 'AE' | 'K' | 'G' | 'O' | 'L' | 'M';

export interface Address {
  line1: string; // BT-35 / BT-50
  line2: string; // BT-36 / BT-51
  city: string; // BT-37 / BT-52
  postcode: string; // BT-38 / BT-53
  region: string; // BT-39 / BT-54
  country: string; // BT-40 / BT-55 (ISO 3166-1 alpha-2)
}

export interface ElectronicAddress {
  scheme: string; // EAS code, e.g. 0088 (GLN), 9930 (DE VAT), 0204 (Leitweg-ID), EM (email)
  id: string;
}

export interface Party {
  name: string; // BT-27 / BT-44
  tradingName: string; // BT-28 / BT-45
  legalId: string; // BT-30 / BT-47 (company registration number)
  legalIdScheme: string; // BT-30-1 / BT-47-1 (ICD scheme, optional)
  vatId: string; // BT-31 / BT-48
  taxNumber: string; // BT-32 (seller only, local tax registration)
  legalInfo: string; // BT-33 (seller only, e.g. share capital, register court)
  address: Address;
  endpoint: ElectronicAddress; // BT-34 / BT-49
  contactName: string; // BT-41 / BT-56
  contactPhone: string; // BT-42 / BT-57
  contactEmail: string; // BT-43 / BT-58
}

export interface Line {
  id: string; // BT-126
  name: string; // BT-153
  description: string; // BT-154
  sellerItemId: string; // BT-155
  quantity: number; // BT-129
  unit: string; // BT-130 (UN/ECE Rec 20)
  price: number; // BT-146 net unit price
  allowance: number; // BG-27 line allowance amount (BT-136), 0 if none
  allowanceReason: string; // BT-139
  vatCategory: VatCategory; // BT-151
  vatRate: number; // BT-152
  note: string; // BT-127
}

export interface AllowanceCharge {
  charge: boolean; // false = allowance (BG-20), true = charge (BG-21)
  amount: number; // BT-92 / BT-99
  reason: string; // BT-97 / BT-104
  reasonCode: string; // BT-98 / BT-105
  vatCategory: VatCategory; // BT-95 / BT-102
  vatRate: number; // BT-96 / BT-103
}

export interface Payment {
  means: string; // BT-81 (UNCL 4461): 58 SEPA credit transfer, 30 credit transfer, 59 SEPA direct debit, 48 card, 10 cash, 1 not defined
  iban: string; // BT-84
  accountName: string; // BT-85
  bic: string; // BT-86
  reference: string; // BT-83 remittance information
  terms: string; // BT-20
  mandateRef: string; // BT-89 (direct debit)
  creditorId: string; // BT-90 (direct debit)
  debitedAccount: string; // BT-91 (direct debit)
}

export interface Exemption {
  category: VatCategory;
  reason: string; // BT-120
  code: string; // BT-121 (VATEX)
}

export interface Invoice {
  typeCode: string; // BT-3: 380 invoice, 381 credit note, 384 corrected, 389 self-billed, 326 partial, 386 prepayment
  number: string; // BT-1
  issueDate: string; // BT-2 (YYYY-MM-DD)
  dueDate: string; // BT-9
  currency: string; // BT-5
  buyerReference: string; // BT-10 (Leitweg-ID in Germany)
  orderReference: string; // BT-13
  contractReference: string; // BT-12
  projectReference: string; // BT-11
  precedingInvoice: string; // BT-25
  precedingInvoiceDate: string; // BT-26
  notes: string; // BT-22
  deliveryDate: string; // BT-72
  deliverTo: { name: string; address: Address }; // BG-13: BT-70 deliver-to name, BG-15 deliver-to address
  periodStart: string; // BT-73
  periodEnd: string; // BT-74
  seller: Party;
  buyer: Party;
  lines: Line[];
  allowancesCharges: AllowanceCharge[];
  exemptions: Exemption[];
  payment: Payment;
  prepaid: number; // BT-113
  attachments: Attachment[];
}

export interface Attachment {
  id: string; // BT-122
  description: string; // BT-123
  filename: string; // BT-125-2
  mime: string; // BT-125-1
  data: string; // base64
}

export const emptyAddress = (): Address => ({ line1: '', line2: '', city: '', postcode: '', region: '', country: '' });

export const emptyParty = (): Party => ({
  name: '',
  tradingName: '',
  legalId: '',
  legalIdScheme: '',
  vatId: '',
  taxNumber: '',
  legalInfo: '',
  address: emptyAddress(),
  endpoint: { scheme: '', id: '' },
  contactName: '',
  contactPhone: '',
  contactEmail: '',
});

export const emptyLine = (n = 1, rate = 0, cat: VatCategory = 'S'): Line => ({
  id: String(n),
  name: '',
  description: '',
  sellerItemId: '',
  quantity: 1,
  unit: 'C62',
  price: 0,
  allowance: 0,
  allowanceReason: '',
  vatCategory: cat,
  vatRate: rate,
  note: '',
});

export const today = (): string => new Date().toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const emptyInvoice = (): Invoice => {
  const issue = today();
  return {
    typeCode: '380',
    number: '',
    issueDate: issue,
    dueDate: addDays(issue, 30),
    currency: 'EUR',
    buyerReference: '',
    orderReference: '',
    contractReference: '',
    projectReference: '',
    precedingInvoice: '',
    precedingInvoiceDate: '',
    notes: '',
    deliveryDate: '',
    deliverTo: { name: '', address: emptyAddress() },
    periodStart: '',
    periodEnd: '',
    seller: emptyParty(),
    buyer: emptyParty(),
    lines: [emptyLine(1, 0)],
    allowancesCharges: [],
    exemptions: [],
    payment: {
      means: '58',
      iban: '',
      accountName: '',
      bic: '',
      reference: '',
      terms: '',
      mandateRef: '',
      creditorId: '',
      debitedAccount: '',
    },
    prepaid: 0,
    attachments: [],
  };
};

/** Deep clone for immutable updates (the model is plain JSON). */
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Fill any missing keys of a (possibly older or partial) invoice from the empty template. */
export function normalize(raw: unknown): Invoice {
  const base = emptyInvoice();
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Invoice>;
  const party = (p: Partial<Party> | undefined): Party => ({
    ...emptyParty(),
    ...(p ?? {}),
    address: { ...emptyAddress(), ...(p?.address ?? {}) },
    endpoint: { scheme: '', id: '', ...(p?.endpoint ?? {}) },
  });
  return {
    ...base,
    ...src,
    seller: party(src.seller),
    buyer: party(src.buyer),
    payment: { ...base.payment, ...(src.payment ?? {}) },
    deliverTo: { name: src.deliverTo?.name ?? '', address: { ...emptyAddress(), ...(src.deliverTo?.address ?? {}) } },
    lines: (src.lines ?? base.lines).map((l, i) => ({ ...emptyLine(i + 1), ...l })),
    allowancesCharges: (src.allowancesCharges ?? []).map((a) => ({ ...a })),
    exemptions: (src.exemptions ?? []).map((e) => ({ ...e })),
    attachments: (src.attachments ?? []).map((a) => ({ ...a })),
  };
}
