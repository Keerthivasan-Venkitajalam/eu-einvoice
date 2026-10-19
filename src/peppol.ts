import { promises as dns } from 'node:dns';
import { XMLParser } from 'fast-xml-parser';
import { PEPPOL_SML, smlHostname } from './identifiers';

export interface ParticipantLookup {
  participant: string;
  registered: boolean;
  smpUrl?: string;
  /** Document types the participant can receive (from the SMP service group). */
  documentTypes: string[];
  error?: string;
}

const xml = new XMLParser({ removeNSPrefix: true, ignoreAttributes: false, attributeNamePrefix: '@' });

/**
 * Looks a participant up on the Peppol network: NAPTR record in the SML zone
 * → SMP base URL → service group listing the document types it accepts.
 * This is public data and needs no Peppol membership.
 */
export async function lookupParticipant(
  scheme: string,
  id: string,
  {
    zone = PEPPOL_SML.production,
    fetcher = fetch,
    resolver = dns.resolveNaptr,
  }: { zone?: string; fetcher?: typeof fetch; resolver?: typeof dns.resolveNaptr } = {},
): Promise<ParticipantLookup> {
  const participant = `${scheme}:${id}`;
  let records: Awaited<ReturnType<typeof dns.resolveNaptr>>;
  try {
    records = await resolver(smlHostname(scheme, id, zone));
  } catch (e: any) {
    if (e?.code === 'ENOTFOUND' || e?.code === 'ENODATA') return { participant, registered: false, documentTypes: [] };
    return { participant, registered: false, documentTypes: [], error: `DNS lookup failed: ${e?.code ?? e}` };
  }
  const rec = records.find((r) => r.service === 'Meta:SMP');
  // The regexp field is "!^.*$!https://smp.example.com!".
  const smpUrl = rec?.regexp.split('!')[2]?.replace(/\/$/, '');
  if (!smpUrl) return { participant, registered: false, documentTypes: [], error: 'No SMP record' };

  try {
    const res = await fetcher(`${smpUrl}/${encodeURIComponent(`iso6523-actorid-upis::${participant}`)}`);
    if (res.status === 404) return { participant, registered: false, smpUrl, documentTypes: [] };
    if (!res.ok) return { participant, registered: true, smpUrl, documentTypes: [], error: `SMP returned HTTP ${res.status}` };
    const group = xml.parse(await res.text())?.ServiceGroup;
    const refs = [group?.ServiceMetadataReferenceCollection?.ServiceMetadataReference ?? []].flat();
    const documentTypes = refs
      .map((r: any) => decodeURIComponent(String(r?.['@href'] ?? '')).split('/services/')[1])
      .filter(Boolean)
      .map((s: string) => s.replace(/^busdox-docid-qns::/, ''));
    return { participant, registered: true, smpUrl, documentTypes };
  } catch (e) {
    return { participant, registered: true, smpUrl, documentTypes: [], error: `SMP request failed: ${(e as Error).message}` };
  }
}
