import { IContact } from '../models/Contact';
import { IFestival } from '../models/Festival';

export function normalizeLocationField(value?: string | null): string {
  const cleaned = String(value || '').trim();
  return cleaned ? cleaned : 'UNKNOWN';
}

export function hasValidCountry(contact: Pick<IContact, 'country'>): boolean {
  const country = normalizeLocationField(contact.country);
  return country !== 'UNKNOWN';
}

export function matchesFestivalLocation(
  contact: Pick<IContact, 'country' | 'state' | 'city'>,
  festival: Pick<IFestival, 'country' | 'applicableStates' | 'applicableCities' | 'category'>
): boolean {
  const festivalCountry = normalizeLocationField(festival.country).toLowerCase();
  if (festivalCountry === 'global' || festival.category === 'Global') {
    return true;
  }

  // Regional/national festivals require a valid known country
  if (!hasValidCountry(contact)) {
    return false;
  }

  if (contact.country.trim().toLowerCase() !== festivalCountry) {
    return false;
  }

  // State-level filtering when applicableStates is specified
  if (Array.isArray(festival.applicableStates) && festival.applicableStates.length > 0) {
    const contactState = normalizeLocationField(contact.state).toLowerCase();
    if (contactState === 'unknown') return false;
    const stateMatch = festival.applicableStates.some(
      (s) => s.trim().toLowerCase() === contactState
    );
    if (!stateMatch) return false;
  }

  // City-level filtering when applicableCities is specified
  if (Array.isArray(festival.applicableCities) && festival.applicableCities.length > 0) {
    const contactCity = normalizeLocationField(contact.city).toLowerCase();
    if (contactCity === 'unknown') return false;
    const cityMatch = festival.applicableCities.some(
      (c) => c.trim().toLowerCase() === contactCity
    );
    if (!cityMatch) return false;
  }

  return true;
}
