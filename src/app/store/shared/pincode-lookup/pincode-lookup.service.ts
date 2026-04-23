import { Injectable } from '@angular/core';

export type PincodeLookupResult = {
  pincode: string;
  state: string;
  district: string;
  country: string;
  postOfficeName: string;
  allPostOffices: Array<{
    name: string;
    district: string;
    state: string;
    country: string;
    pincode: string;
  }>;
};

@Injectable({ providedIn: 'root' })
export class PincodeLookupService {
  private readonly baseUrl = 'https://api.postalpincode.in/pincode/';
  private readonly cache = new Map<string, PincodeLookupResult>();

  async lookupByPincode(rawPincode: string): Promise<PincodeLookupResult> {
    const pincode = String(rawPincode || '').replace(/\D+/g, '').trim();
    if (pincode.length !== 6) {
      throw new Error('PIN code must be exactly 6 digits.');
    }
    if (this.cache.has(pincode)) {
      return this.cache.get(pincode)!;
    }

    const response = await fetch(`${this.baseUrl}${pincode}`, { method: 'GET' });
    if (!response.ok) {
      throw new Error('Unable to fetch PIN code details.');
    }
    const payload: any = await response.json();
    const first = Array.isArray(payload) ? payload[0] : null;
    const status = String(first?.Status || '').toLowerCase();
    const offices = Array.isArray(first?.PostOffice) ? first.PostOffice : [];
    if (status !== 'success' || !offices.length) {
      throw new Error(first?.Message || 'No location found for this PIN code.');
    }

    const po = offices[0] || {};
    const result: PincodeLookupResult = {
      pincode,
      state: String(po.State || '').trim(),
      district: String(po.District || '').trim(),
      country: String(po.Country || '').trim(),
      postOfficeName: String(po.Name || '').trim(),
      allPostOffices: offices.map((x: any) => ({
        name: String(x?.Name || '').trim(),
        district: String(x?.District || '').trim(),
        state: String(x?.State || '').trim(),
        country: String(x?.Country || '').trim(),
        pincode: String(x?.Pincode || '').trim()
      }))
    };

    this.cache.set(pincode, result);
    return result;
  }
}
