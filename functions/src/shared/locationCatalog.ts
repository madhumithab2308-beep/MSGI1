export const LOCATION_CATALOG_VERSION = '2026-03-map-v1';
export const LOCATION_SCHEMA_VERSION = 1;
export const MAP_ANONYMITY_THRESHOLD = 5;
export const CITY_SHARD_COUNT = 4;

export interface ServerGeoCityEntry {
  countryCode: string;
  countryName: string;
  regionCode: string;
  regionName: string;
  cityId: string;
  cityName: string;
  /** Server-rounded (~0.1 deg / ~11km grid) city-zone centroid */
  approxLat: number;
  approxLng: number;
  coarseGeoCell: string;
  regionApproxLat: number;
  regionApproxLng: number;
  countryApproxLat: number;
  countryApproxLng: number;
}

function toCoarseCoord(val: number): number {
  return Math.round(val * 10) / 10;
}

function buildEntry(params: {
  countryCode: string;
  countryName: string;
  regionCode: string;
  regionName: string;
  cityId: string;
  cityName: string;
  cityCenter: [number, number];
  regionCenter: [number, number];
  countryCenter: [number, number];
}): ServerGeoCityEntry {
  const approxLat = toCoarseCoord(params.cityCenter[0]);
  const approxLng = toCoarseCoord(params.cityCenter[1]);
  return {
    countryCode: params.countryCode,
    countryName: params.countryName,
    regionCode: params.regionCode,
    regionName: params.regionName,
    cityId: params.cityId,
    cityName: params.cityName,
    approxLat,
    approxLng,
    coarseGeoCell: `${approxLat.toFixed(1)}_${approxLng.toFixed(1)}`,
    regionApproxLat: toCoarseCoord(params.regionCenter[0]),
    regionApproxLng: toCoarseCoord(params.regionCenter[1]),
    countryApproxLat: toCoarseCoord(params.countryCenter[0]),
    countryApproxLng: toCoarseCoord(params.countryCenter[1]),
  };
}

export const SERVER_LOCATION_CATALOG: readonly ServerGeoCityEntry[] = [
  // India
  buildEntry({ countryCode: 'IN', countryName: 'India', regionCode: 'IN-TN', regionName: 'Tamil Nadu', cityId: 'in-tn-chennai', cityName: 'Chennai', cityCenter: [13.1, 80.3], regionCenter: [11.1, 78.7], countryCenter: [20.6, 79.0] }),
  buildEntry({ countryCode: 'IN', countryName: 'India', regionCode: 'IN-TN', regionName: 'Tamil Nadu', cityId: 'in-tn-coimbatore', cityName: 'Coimbatore', cityCenter: [11.0, 77.0], regionCenter: [11.1, 78.7], countryCenter: [20.6, 79.0] }),
  buildEntry({ countryCode: 'IN', countryName: 'India', regionCode: 'IN-TN', regionName: 'Tamil Nadu', cityId: 'in-tn-madurai', cityName: 'Madurai', cityCenter: [9.9, 78.1], regionCenter: [11.1, 78.7], countryCenter: [20.6, 79.0] }),
  buildEntry({ countryCode: 'IN', countryName: 'India', regionCode: 'IN-KA', regionName: 'Karnataka', cityId: 'in-ka-bengaluru', cityName: 'Bengaluru', cityCenter: [13.0, 77.6], regionCenter: [14.5, 75.7], countryCenter: [20.6, 79.0] }),
  buildEntry({ countryCode: 'IN', countryName: 'India', regionCode: 'IN-MH', regionName: 'Maharashtra', cityId: 'in-mh-mumbai', cityName: 'Mumbai', cityCenter: [19.1, 72.9], regionCenter: [19.8, 75.7], countryCenter: [20.6, 79.0] }),
  buildEntry({ countryCode: 'IN', countryName: 'India', regionCode: 'IN-MH', regionName: 'Maharashtra', cityId: 'in-mh-pune', cityName: 'Pune', cityCenter: [18.5, 73.9], regionCenter: [19.8, 75.7], countryCenter: [20.6, 79.0] }),
  buildEntry({ countryCode: 'IN', countryName: 'India', regionCode: 'IN-TG', regionName: 'Telangana', cityId: 'in-tg-hyderabad', cityName: 'Hyderabad', cityCenter: [17.4, 78.5], regionCenter: [18.1, 79.0], countryCenter: [20.6, 79.0] }),
  buildEntry({ countryCode: 'IN', countryName: 'India', regionCode: 'IN-DL', regionName: 'Delhi NCR', cityId: 'in-dl-new-delhi', cityName: 'New Delhi', cityCenter: [28.6, 77.2], regionCenter: [28.6, 77.2], countryCenter: [20.6, 79.0] }),
  // United States
  buildEntry({ countryCode: 'US', countryName: 'United States', regionCode: 'US-CA', regionName: 'California', cityId: 'us-ca-san-francisco', cityName: 'San Francisco Bay Area', cityCenter: [37.8, -122.4], regionCenter: [36.8, -119.4], countryCenter: [39.8, -98.6] }),
  buildEntry({ countryCode: 'US', countryName: 'United States', regionCode: 'US-CA', regionName: 'California', cityId: 'us-ca-los-angeles', cityName: 'Los Angeles Metro', cityCenter: [34.1, -118.2], regionCenter: [36.8, -119.4], countryCenter: [39.8, -98.6] }),
  buildEntry({ countryCode: 'US', countryName: 'United States', regionCode: 'US-WA', regionName: 'Washington', cityId: 'us-wa-seattle', cityName: 'Seattle Metro', cityCenter: [47.6, -122.3], regionCenter: [47.4, -120.7], countryCenter: [39.8, -98.6] }),
  buildEntry({ countryCode: 'US', countryName: 'United States', regionCode: 'US-TX', regionName: 'Texas', cityId: 'us-tx-austin', cityName: 'Austin', cityCenter: [30.3, -97.7], regionCenter: [31.5, -99.3], countryCenter: [39.8, -98.6] }),
  buildEntry({ countryCode: 'US', countryName: 'United States', regionCode: 'US-NY', regionName: 'New York', cityId: 'us-ny-new-york', cityName: 'New York Metro', cityCenter: [40.7, -74.0], regionCenter: [42.9, -75.5], countryCenter: [39.8, -98.6] }),
  // United Kingdom
  buildEntry({ countryCode: 'GB', countryName: 'United Kingdom', regionCode: 'GB-LND', regionName: 'Greater London', cityId: 'gb-lnd-london', cityName: 'London', cityCenter: [51.5, -0.1], regionCenter: [51.5, -0.1], countryCenter: [54.0, -2.5] }),
  buildEntry({ countryCode: 'GB', countryName: 'United Kingdom', regionCode: 'GB-MAN', regionName: 'Greater Manchester', cityId: 'gb-man-manchester', cityName: 'Manchester', cityCenter: [53.5, -2.2], regionCenter: [53.5, -2.2], countryCenter: [54.0, -2.5] }),
  // UAE & Singapore
  buildEntry({ countryCode: 'AE', countryName: 'United Arab Emirates', regionCode: 'AE-DU', regionName: 'Dubai', cityId: 'ae-du-dubai', cityName: 'Dubai', cityCenter: [25.2, 55.3], regionCenter: [25.2, 55.3], countryCenter: [24.0, 54.0] }),
  buildEntry({ countryCode: 'SG', countryName: 'Singapore', regionCode: 'SG-01', regionName: 'Singapore', cityId: 'sg-01-singapore', cityName: 'Singapore', cityCenter: [1.4, 103.8], regionCenter: [1.4, 103.8], countryCenter: [1.4, 103.8] }),
  // Germany, Canada, Australia
  buildEntry({ countryCode: 'DE', countryName: 'Germany', regionCode: 'DE-BY', regionName: 'Bavaria', cityId: 'de-by-munich', cityName: 'Munich', cityCenter: [48.1, 11.6], regionCenter: [48.8, 11.4], countryCenter: [51.2, 10.5] }),
  buildEntry({ countryCode: 'DE', countryName: 'Germany', regionCode: 'DE-BE', regionName: 'Berlin', cityId: 'de-be-berlin', cityName: 'Berlin', cityCenter: [52.5, 13.4], regionCenter: [52.5, 13.4], countryCenter: [51.2, 10.5] }),
  buildEntry({ countryCode: 'CA', countryName: 'Canada', regionCode: 'CA-ON', regionName: 'Ontario', cityId: 'ca-on-toronto', cityName: 'Toronto', cityCenter: [43.7, -79.4], regionCenter: [45.0, -79.5], countryCenter: [56.1, -106.3] }),
  buildEntry({ countryCode: 'AU', countryName: 'Australia', regionCode: 'AU-NSW', regionName: 'New South Wales', cityId: 'au-nsw-sydney', cityName: 'Sydney', cityCenter: [-33.9, 151.2], regionCenter: [-32.5, 147.0], countryCenter: [-25.3, 133.8] }),
  buildEntry({ countryCode: 'AU', countryName: 'Australia', regionCode: 'AU-VIC', regionName: 'Victoria', cityId: 'au-vic-melbourne', cityName: 'Melbourne', cityCenter: [-37.8, 145.0], regionCenter: [-37.0, 144.0], countryCenter: [-25.3, 133.8] }),
];

const CATALOG_BY_CITY_ID = new Map<string, ServerGeoCityEntry>(
  SERVER_LOCATION_CATALOG.map((entry) => [entry.cityId, entry])
);

export function resolveCatalogLocation(params: {
  countryCode: string;
  regionCode: string;
  cityId: string;
}): ServerGeoCityEntry | null {
  const entry = CATALOG_BY_CITY_ID.get(params.cityId.trim());
  if (!entry) return null;
  if (entry.countryCode !== params.countryCode.trim() || entry.regionCode !== params.regionCode.trim()) {
    return null;
  }
  return entry;
}

export function findCatalogCityById(cityId: string): ServerGeoCityEntry | null {
  return CATALOG_BY_CITY_ID.get(cityId.trim()) ?? null;
}
