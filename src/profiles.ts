// Invoice profiles: which specification a document claims to follow, and so
// which extra rules apply on top of EN 16931.
//
//   peppol     Peppol BIS Billing 3.0 (Belgium, the Netherlands, Nordics, cross-border)
//   xrechnung  XRechnung 3.0, the German CIUS (public sector, and B2B from 2027)
//   en16931    plain EN 16931; the Factur-X / ZUGFeRD "EN 16931" profile (France, Germany)
//   ro         CIUS-RO, Romania's RO e-Factura (UBL, sent to ANAF's SPV)
//   hr         HR CIUS 2025 with extensions, Croatia's eRačun (UBL, sent through an information intermediary)

export type Profile = 'peppol' | 'xrechnung' | 'en16931' | 'ro' | 'hr';
export const PROFILES: Profile[] = ['peppol', 'xrechnung', 'en16931', 'ro', 'hr'];

/** BT-24 specification identifier and BT-23 business process per profile. */
export const PROFILE_IDS: Record<Profile, { customizationId: string; processId?: string; label: string }> = {
  peppol: {
    customizationId: 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0',
    processId: 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0',
    label: 'Peppol BIS Billing 3.0',
  },
  xrechnung: {
    customizationId: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
    processId: 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0',
    label: 'XRechnung 3.0',
  },
  en16931: {
    customizationId: 'urn:cen.eu:en16931:2017',
    label: 'EN 16931',
  },
  ro: {
    customizationId: 'urn:cen.eu:en16931:2017#compliant#urn:efactura.mfinante.ro:CIUS-RO:1.0.1',
    label: 'RO e-Factura (CIUS-RO 1.0.1)',
  },
  hr: {
    customizationId: 'urn:cen.eu:en16931:2017#compliant#urn:mfin.gov.hr:cius-2025:1.0#conformant#urn:mfin.gov.hr:ext-2025:1.0',
    label: 'eRačun (HR CIUS 2025)',
  },
};

export const profileOf = (p: unknown): Profile => (PROFILES.includes(p as Profile) ? (p as Profile) : 'peppol');

/** The profile a document's BT-24 identifier names, if it is one we know. */
export function profileFromCustomizationId(id: string | undefined): Profile | undefined {
  if (!id) return undefined;
  if (id.includes('xrechnung')) return 'xrechnung';
  if (id.includes('efactura.mfinante.ro:CIUS-RO')) return 'ro';
  if (id.includes('mfin.gov.hr:cius-2025')) return 'hr';
  if (id.includes('peppol.eu:2017:poacc:billing:3.0')) return 'peppol';
  if (id.startsWith('urn:cen.eu:en16931:2017')) return 'en16931';
  return undefined;
}
