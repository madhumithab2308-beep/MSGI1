import { CountryDistribution } from '../types';

export interface StatCardData {
  id: string;
  label: string;
  value: string;
  numericValue: number;
  change: string;
  trend: 'up' | 'neutral';
  description: string;
  icon: 'users' | 'globe' | 'user-check' | 'briefcase';
  badgeColor: string;
}

export const MAIN_STATS: StatCardData[] = [
  {
    id: 'total-alumni',
    label: 'Total Registered Alumni',
    value: '12,500+',
    numericValue: 12500,
    change: '+14% this year',
    trend: 'up',
    description: 'Active across 25+ graduating batches',
    icon: 'users',
    badgeColor: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  {
    id: 'countries',
    label: 'Countries Represented',
    value: '35+',
    numericValue: 35,
    change: '+4 new countries',
    trend: 'up',
    description: 'Global presence in 5 continents',
    icon: 'globe',
    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    id: 'mentors',
    label: 'Active Mentors',
    value: '850+',
    numericValue: 850,
    change: '98% rating',
    trend: 'up',
    description: 'Guiding students & early careers',
    icon: 'user-check',
    badgeColor: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  {
    id: 'jobs',
    label: 'Career Opportunities',
    value: '320+',
    numericValue: 320,
    change: '64 added this week',
    trend: 'up',
    description: 'Direct alumni referrals & hiring',
    icon: 'briefcase',
    badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
];

export const COUNTRY_DISTRIBUTION: CountryDistribution[] = [
  {
    country: 'India',
    code: 'IN',
    alumniCount: 8420,
    percentage: 67.4,
    coordinates: [20.5937, 78.9629],
    topCities: ['Chennai', 'Bengaluru', 'Hyderabad', 'Mumbai', 'Coimbatore'],
    growth: '+12%',
  },
  {
    country: 'United States',
    code: 'US',
    alumniCount: 1850,
    percentage: 14.8,
    coordinates: [37.0902, -95.7129],
    topCities: ['San Francisco', 'Seattle', 'New York', 'Austin', 'San Jose'],
    growth: '+18%',
  },
  {
    country: 'United Kingdom',
    code: 'UK',
    alumniCount: 620,
    percentage: 5.0,
    coordinates: [55.3781, -3.436],
    topCities: ['London', 'Manchester', 'Edinburgh', 'Birmingham'],
    growth: '+8%',
  },
  {
    country: 'United Arab Emirates',
    code: 'UAE',
    alumniCount: 540,
    percentage: 4.3,
    coordinates: [23.4241, 53.8478],
    topCities: ['Dubai', 'Abu Dhabi', 'Sharjah'],
    growth: '+15%',
  },
  {
    country: 'Canada',
    code: 'CA',
    alumniCount: 410,
    percentage: 3.3,
    coordinates: [56.1304, -106.3468],
    topCities: ['Toronto', 'Vancouver', 'Montreal'],
    growth: '+22%',
  },
  {
    country: 'Australia',
    code: 'AU',
    alumniCount: 320,
    percentage: 2.5,
    coordinates: [-25.2744, 133.7751],
    topCities: ['Sydney', 'Melbourne', 'Brisbane'],
    growth: '+9%',
  },
  {
    country: 'Singapore',
    code: 'SG',
    alumniCount: 290,
    percentage: 2.3,
    coordinates: [1.3521, 103.8198],
    topCities: ['Central', 'Jurong East', 'Marina Bay'],
    growth: '+14%',
  },
  {
    country: 'Germany',
    code: 'DE',
    alumniCount: 180,
    percentage: 1.4,
    coordinates: [51.1657, 10.4515],
    topCities: ['Berlin', 'Munich', 'Frankfurt', 'Stuttgart'],
    growth: '+20%',
  },
];

export const INDUSTRY_BREAKDOWN = [
  { name: 'Tech & SaaS', count: 4850, percentage: 38.8, color: '#09285C' },
  { name: 'Core Engg & Infra', count: 2650, percentage: 21.2, color: '#164B91' },
  { name: 'AI & Data Science', count: 1950, percentage: 15.6, color: '#2563EB' },
  { name: 'Consulting & Prod', count: 1420, percentage: 11.4, color: '#E9B52E' },
  { name: 'Fintech & Banking', count: 980, percentage: 7.8, color: '#F59E0B' },
  { name: 'Higher Ed & Research', count: 650, percentage: 5.2, color: '#64748B' },
];

export const BATCH_GROWTH_DATA = [
  { year: '2015', count: 480, mentors: 35 },
  { year: '2016', count: 620, mentors: 58 },
  { year: '2017', count: 810, mentors: 92 },
  { year: '2018', count: 1150, mentors: 140 },
  { year: '2019', count: 1480, mentors: 195 },
  { year: '2020', count: 1820, mentors: 240 },
  { year: '2021', count: 2100, mentors: 290 },
  { year: '2022', count: 2350, mentors: 340 },
  { year: '2023', count: 2780, mentors: 410 },
  { year: '2024', count: 3200, mentors: 490 },
];

export const DEPARTMENTS = [
  'All Departments',
  'Computer Science & Engg (CSE)',
  'Electronics & Comm Engg (ECE)',
  'Mechanical Engineering',
  'Civil Engineering',
  'Information Technology (IT)',
  'Artificial Intelligence & Data Science',
  'Management & Business Studies',
];

export const PROFESSIONS = [
  'All Professions',
  'Software & Cloud Engineering',
  'Data Science & AI',
  'Product Management',
  'Core Mechanical & Automotive',
  'Civil & Structural Engineering',
  'Founder & Executive Leadership',
  'Investment Banking & Fintech',
];

export const BATCH_YEARS = [
  'All Batches',
  '2021 - 2024 (Recent Grads)',
  '2016 - 2020 (Mid-Career)',
  '2010 - 2015 (Experienced)',
  'Prior to 2010 (Senior Leaders)',
];
