// Delivery over Peppol needs a certified Access Point (OpenPeppol membership,
// AS4 conformance, PKI certificates). This interface is the seam where one
// plugs in: either your own certified AP or a partner AP's API. The engine
// ships only a sandbox implementation.

export type DeliveryStatus = 'queued' | 'sent' | 'delivered' | 'failed';

export interface OutboundDocument {
  id: string;
  xml: string;
  sender: string; // "0208:0123456749"
  receiver: string;
  documentType: 'invoice' | 'credit-note';
}

export interface DeliveryReceipt {
  transportId: string;
  status: DeliveryStatus;
  detail?: string;
}

export interface AccessPointProvider {
  readonly name: string;
  send(doc: OutboundDocument): Promise<DeliveryReceipt>;
  status(transportId: string): Promise<DeliveryReceipt>;
}

/**
 * Simulates an Access Point: accepts every document, reports "delivered"
 * after a short delay, and fails receivers whose id ends in 9999 so client
 * error handling can be exercised. Stateless: the send time and outcome are
 * encoded in the transport id, so status survives a server restart.
 */
export class SandboxAccessPoint implements AccessPointProvider {
  readonly name = 'sandbox';
  constructor(private deliveryDelayMs = 200) {}

  async send(doc: OutboundDocument): Promise<DeliveryReceipt> {
    const outcome = doc.receiver.endsWith('9999') ? 'x' : 'd';
    const transportId = `sbx-${Date.now().toString(36)}-${outcome}-${crypto.randomUUID()}`;
    return { transportId, status: 'queued' };
  }

  async status(transportId: string): Promise<DeliveryReceipt> {
    const m = /^sbx-([0-9a-z]+)-([dx])-/.exec(transportId);
    if (!m) return { transportId, status: 'failed', detail: 'Unknown transport id' };
    if (m[2] === 'x') return { transportId, status: 'failed', detail: 'Receiver not registered on Peppol (sandbox)' };
    return Date.now() - parseInt(m[1], 36) >= this.deliveryDelayMs ? { transportId, status: 'delivered' } : { transportId, status: 'sent' };
  }
}
