/** Normalize store + profile docs into PO / purchase-invoice header fields. */

function trimStr(v: unknown): string {
  return String(v ?? '').trim();
}

export interface ResolvedPurchaseInvoiceStore {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  storeEmail: string;
  storeGstin: string;
  storeState: string;
  storeStateCode: string;
  brandName: string;
  companyPan: string;
  companyCin: string;
}

export function resolvePurchaseInvoiceStore(
  profile: Record<string, unknown> | null | undefined,
  storeRoot: Record<string, unknown> | null | undefined
): ResolvedPurchaseInvoiceStore {
  const p = profile || {};
  const s = storeRoot || {};

  const fromProfileName =
    trimStr(p['brandName']) ||
    trimStr(p['companyName']) ||
    trimStr(p['storeName']);

  const fromRootName = trimStr(s['name']) || trimStr(s['storeName']) || trimStr(s['title']);

  const slug = trimStr(s['slug']);
  const fromSlug = slug
    ? slug
        .split(/[-_]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ')
    : '';

  const storeName = fromProfileName || fromRootName || fromSlug || 'Store';

  const addr1 = trimStr(p['address']);
  const city = trimStr(p['city']);
  const district = trimStr(p['district']);
  const state = trimStr(p['state']);
  const pin = trimStr(p['pincode']);
  const countryRaw = trimStr(p['country']);
  const country =
    countryRaw ||
    (addr1 || city || district || state || pin ? 'India' : '');

  const townLine = [city, district, state].filter(Boolean).join(', ');
  const townWithPin = pin ? `${townLine}${townLine ? ' - ' : ''}${pin}`.trim() : townLine;

  const addressLines = [addr1, townWithPin, country].filter(Boolean);
  const storeAddress = addressLines.join('\n');

  const storePhone =
    trimStr(p['contactNo']) ||
    trimStr(p['phone']) ||
    trimStr(s['phone']) ||
    trimStr(s['contactNo']);

  const storeEmail = trimStr(p['email']) || trimStr(s['email']);

  const storeGstin =
    trimStr(p['gstNo']) ||
    trimStr(p['gstin']) ||
    trimStr(p['GSTIN']) ||
    trimStr(s['gstNo']) ||
    trimStr(s['gstin']);

  const storeState = trimStr(p['state']) || trimStr(s['state']);
  const storeStateCode =
    trimStr(p['stateCode']) || trimStr(s['stateCode']) || trimStr(p['gstStateCode']);

  const brandForPill =
    trimStr(p['brandName']) ||
    trimStr(p['companyName']) ||
    fromRootName ||
    storeName;

  const companyPan =
    trimStr(p['pan']) ||
    trimStr(p['PAN']) ||
    trimStr(s['pan']) ||
    trimStr(s['PAN']);

  const companyCin =
    trimStr(p['cin']) ||
    trimStr(p['CIN']) ||
    trimStr(s['cin']) ||
    trimStr(s['CIN']);

  return {
    storeName,
    storeAddress,
    storePhone,
    storeEmail,
    storeGstin,
    storeState,
    storeStateCode,
    brandName: brandForPill,
    companyPan,
    companyCin,
  };
}
