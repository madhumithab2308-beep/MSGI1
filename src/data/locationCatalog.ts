export const LOCATION_CATALOG_VERSION = '2026-03-map-v1';
export const MAP_ANONYMITY_THRESHOLD = 5;

export interface CatalogCityMeta {
  countryCode: string;
  countryName: string;
  regionCode: string;
  regionName: string;
  cityId: string;
  cityName: string;
}

export const LOCATION_CATALOG_CITIES: readonly CatalogCityMeta[] = [
  // India
  { countryCode: 'IN', countryName: 'India', regionCode: 'IN-TN', regionName: 'Tamil Nadu', cityId: 'in-tn-chennai', cityName: 'Chennai' },
  { countryCode: 'IN', countryName: 'India', regionCode: 'IN-TN', regionName: 'Tamil Nadu', cityId: 'in-tn-coimbatore', cityName: 'Coimbatore' },
  { countryCode: 'IN', countryName: 'India', regionCode: 'IN-TN', regionName: 'Tamil Nadu', cityId: 'in-tn-madurai', cityName: 'Madurai' },
  { countryCode: 'IN', countryName: 'India', regionCode: 'IN-KA', regionName: 'Karnataka', cityId: 'in-ka-bengaluru', cityName: 'Bengaluru' },
  { countryCode: 'IN', countryName: 'India', regionCode: 'IN-MH', regionName: 'Maharashtra', cityId: 'in-mh-mumbai', cityName: 'Mumbai' },
  { countryCode: 'IN', countryName: 'India', regionCode: 'IN-MH', regionName: 'Maharashtra', cityId: 'in-mh-pune', cityName: 'Pune' },
  { countryCode: 'IN', countryName: 'India', regionCode: 'IN-TG', regionName: 'Telangana', cityId: 'in-tg-hyderabad', cityName: 'Hyderabad' },
  { countryCode: 'IN', countryName: 'India', regionCode: 'IN-DL', regionName: 'Delhi NCR', cityId: 'in-dl-new-delhi', cityName: 'New Delhi' },
  // United States
  { countryCode: 'US', countryName: 'United States', regionCode: 'US-CA', regionName: 'California', cityId: 'us-ca-san-francisco', cityName: 'San Francisco Bay Area' },
  { countryCode: 'US', countryName: 'United States', regionCode: 'US-CA', regionName: 'California', cityId: 'us-ca-los-angeles', cityName: 'Los Angeles Metro' },
  { countryCode: 'US', countryName: 'United States', regionCode: 'US-WA', regionName: 'Washington', cityId: 'us-wa-seattle', cityName: 'Seattle Metro' },
  { countryCode: 'US', countryName: 'United States', regionCode: 'US-TX', regionName: 'Texas', cityId: 'us-tx-austin', cityName: 'Austin' },
  { countryCode: 'US', countryName: 'United States', regionCode: 'US-NY', regionName: 'New York', cityId: 'us-ny-new-york', cityName: 'New York Metro' },
  // United Kingdom
  { countryCode: 'GB', countryName: 'United Kingdom', regionCode: 'GB-LND', regionName: 'Greater London', cityId: 'gb-lnd-london', cityName: 'London' },
  { countryCode: 'GB', countryName: 'United Kingdom', regionCode: 'GB-MAN', regionName: 'Greater Manchester', cityId: 'gb-man-manchester', cityName: 'Manchester' },
  // UAE & Singapore
  { countryCode: 'AE', countryName: 'United Arab Emirates', regionCode: 'AE-DU', regionName: 'Dubai', cityId: 'ae-du-dubai', cityName: 'Dubai' },
  { countryCode: 'SG', countryName: 'Singapore', regionCode: 'SG-01', regionName: 'Singapore', cityId: 'sg-01-singapore', cityName: 'Singapore' },
  // Germany, Canada, Australia
  { countryCode: 'DE', countryName: 'Germany', regionCode: 'DE-BY', regionName: 'Bavaria', cityId: 'de-by-munich', cityName: 'Munich' },
  { countryCode: 'DE', countryName: 'Germany', regionCode: 'DE-BE', regionName: 'Berlin', cityId: 'de-be-berlin', cityName: 'Berlin' },
  { countryCode: 'CA', countryName: 'Canada', regionCode: 'CA-ON', regionName: 'Ontario', cityId: 'ca-on-toronto', cityName: 'Toronto' },
  { countryCode: 'AU', countryName: 'Australia', regionCode: 'AU-NSW', regionName: 'New South Wales', cityId: 'au-nsw-sydney', cityName: 'Sydney' },
  { countryCode: 'AU', countryName: 'Australia', regionCode: 'AU-VIC', regionName: 'Victoria', cityId: 'au-vic-melbourne', cityName: 'Melbourne' },
];

export function getCatalogCountries(): Array<{ countryCode: string; countryName: string }> {
  const seen = new Map<string, string>();
  for (const entry of LOCATION_CATALOG_CITIES) {
    if (!seen.has(entry.countryCode)) {
      seen.set(entry.countryCode, entry.countryName);
    }
  }
  return Array.from(seen.entries()).map(([countryCode, countryName]) => ({
    countryCode,
    countryName,
  }));
}

export function getCatalogRegions(
  countryCode: string
): Array<{ regionCode: string; regionName: string }> {
  const seen = new Map<string, string>();
  for (const entry of LOCATION_CATALOG_CITIES) {
    if (entry.countryCode === countryCode && !seen.has(entry.regionCode)) {
      seen.set(entry.regionCode, entry.regionName);
    }
  }
  return Array.from(seen.entries()).map(([regionCode, regionName]) => ({
    regionCode,
    regionName,
  }));
}

export function getCatalogCities(
  countryCode: string,
  regionCode: string
): Array<{ cityId: string; cityName: string }> {
  return LOCATION_CATALOG_CITIES.filter(
    (entry) => entry.countryCode === countryCode && entry.regionCode === regionCode
  ).map(({ cityId, cityName }) => ({ cityId, cityName }));
}
