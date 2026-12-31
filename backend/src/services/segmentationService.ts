import { Contact, IContact } from '../models/Contact';
import { IFestival } from '../models/Festival';
import { Suppression } from '../models/Suppression';
import { matchesFestivalLocation } from './locationService';

export interface SegmentationOptions {
  language?: string;
}

export async function getEligibleContactsForFestival(
  festival: IFestival,
  options: SegmentationOptions = {}
): Promise<IContact[]> {
  const [contacts, suppressions] = await Promise.all([
    Contact.find({ optIn: true, suppressed: false }).lean<IContact[]>(),
    Suppression.find({}, { email: 1 }).lean(),
  ]);

  const suppressedSet = new Set(suppressions.map((s) => s.email.toLowerCase()));

  return contacts.filter((contact) => {
    const email = contact.email.toLowerCase();
    if (suppressedSet.has(email)) return false;

    if (!matchesFestivalLocation(contact, festival)) return false;

    // Respect explicit festival preferences if the contact has opted into specific ones
    if (Array.isArray(contact.festivalPreferences) && contact.festivalPreferences.length > 0) {
      const prefMatch = contact.festivalPreferences.some(
        (pref) => pref.trim().toLowerCase() === festival.festivalName.trim().toLowerCase()
      );
      if (!prefMatch) return false;
    }

    // Optional language filter
    if (options.language) {
      const targetLang = options.language.trim().toLowerCase();
      const contactLang = (contact.preferredLanguage || 'English').trim().toLowerCase();
      if (contactLang !== targetLang) return false;
    }

    return true;
  });
}
