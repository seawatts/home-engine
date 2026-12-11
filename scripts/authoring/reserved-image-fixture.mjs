import { prepareImageRequest, parseImageResponse } from './image-wire.mjs';
import { openReservationJournal } from './reservation-journal.mjs';

// Offline integration seam only. No default transport, provider key, CLI,
// settlement, or authorization to send real requests. The exact prepared body
// is captured before the first await so the claim and submitted bytes agree.
export async function submitReservedImageFixture({ input, references, journalRoot, checkoutRoot, transport } = {}) {
  if (typeof transport !== 'function') throw Error('Explicit fixture transport required');
  const { key, body } = prepareImageRequest(input, references);
  const journal = await openReservationJournal(journalRoot, { checkoutRoot });
  const { reserveMicros } = await journal.claimJob(key);
  // Do not remove the claim on any failure. A missing or malformed receipt is
  // an ambiguous billing outcome just like a rejected transport promise.
  try {
    const response = await transport(body);
    return { key, ...parseImageResponse(response?.payload, { reservedMicros: reserveMicros, providerRequestId: response?.providerRequestId }) };
  } catch {
    throw Error('Reserved image fixture failed; billing outcome unknown');
  }
}
