import React, { useState, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import {
  Globe2,
  Filter,
  Users,
  Compass,
  ArrowUpRight,
  Sparkles,
  MapPin,
  Building,
  RotateCcw,
} from 'lucide-react';
import {
  COUNTRY_DISTRIBUTION,
  DEPARTMENTS,
  PROFESSIONS,
  BATCH_YEARS,
} from '../../data/mockStats';
import { CountryDistribution } from '../../types';

// Custom DivIcon for Leaflet Map
const createCustomMarker = (count: number, isSelected: boolean) => {
  return L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div style="
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: ${isSelected ? '38px' : '32px'};
        height: ${isSelected ? '38px' : '32px'};
        border-radius: 50%;
        background: ${isSelected ? '#E9B52E' : '#09285C'};
        color: ${isSelected ? '#09285C' : '#FFFFFF'};
        border: 2px solid ${isSelected ? '#09285C' : '#E9B52E'};
        box-shadow: 0 4px 14px rgba(9, 40, 92, 0.45);
        font-weight: 800;
        font-size: 11px;
        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        cursor: pointer;
      ">
        ${count > 999 ? (count / 1000).toFixed(1) + 'k' : count}
        ${
          isSelected
            ? '<span style="position:absolute; inset:-4px; border-radius:50%; border:2px solid #E9B52E; animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></span>'
            : ''
        }
      </div>
    `,
    iconSize: isSelected ? [38, 38] : [32, 32],
    iconAnchor: isSelected ? [19, 19] : [16, 16],
  });
};

export const GlobalAlumniMap: React.FC = () => {
  const [selectedCountry, setSelectedCountry] = useState<string>('All');
  const [selectedBatch, setSelectedBatch] = useState<string>('All Batches');
  const [selectedDept, setSelectedDept] = useState<string>('All Departments');
  const [selectedProfession, setSelectedProfession] = useState<string>('All Professions');
  const [activeCountryFocus, setActiveCountryFocus] = useState<CountryDistribution | null>(null);

  // Filtered country dataset
  const filteredCountries = useMemo(() => {
    let list = [...COUNTRY_DISTRIBUTION];
    if (selectedCountry !== 'All') {
      list = list.filter((c) => c.country.toLowerCase() === selectedCountry.toLowerCase());
    }
    return list;
  }, [selectedCountry]);

  // Dynamic filter multipliers to simulate realistic sub-counts
  const filterMultiplier = useMemo(() => {
    let mul = 1.0;
    if (selectedBatch !== 'All Batches') mul *= 0.35;
    if (selectedDept !== 'All Departments') mul *= 0.28;
    if (selectedProfession !== 'All Professions') mul *= 0.32;
    return mul;
  }, [selectedBatch, selectedDept, selectedProfession]);

  const totalVisibleAlumni = useMemo(() => {
    const rawSum = filteredCountries.reduce((sum, item) => sum + item.alumniCount, 0);
    return Math.round(rawSum * filterMultiplier);
  }, [filteredCountries, filterMultiplier]);

  const handleResetFilters = () => {
    setSelectedCountry('All');
    setSelectedBatch('All Batches');
    setSelectedDept('All Departments');
    setSelectedProfession('All Professions');
    setActiveCountryFocus(null);
  };

  const hasActiveFilters =
    selectedCountry !== 'All' ||
    selectedBatch !== 'All Batches' ||
    selectedDept !== 'All Departments' ||
    selectedProfession !== 'All Professions';

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-md">
      {/* Header & Description */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-blue-50 text-[#09285C] border border-blue-100">
              <Globe2 className="w-5 h-5 text-[#164B91]" />
            </span>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Global Alumni Network
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Live geographical distribution of 12,500+ MSGI alumni spanning 35+ countries
              </p>
            </div>
          </div>
        </div>

        {/* Global Active Stats Summary */}
        <div className="flex items-center gap-3 bg-slate-50 p-2.5 rounded-2xl border border-slate-200/70">
          <div className="px-3 py-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Filtered Alumni
            </span>
            <span className="text-lg font-extrabold text-[#09285C]">
              {totalVisibleAlumni.toLocaleString()}+
            </span>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div className="px-3 py-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Active Hubs
            </span>
            <span className="text-lg font-extrabold text-[#164B91]">
              {filteredCountries.length} Regions
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Filters Bar (Country, Graduation Year, Department, Profession) */}
      <div className="mt-6 p-4 rounded-2xl bg-gradient-to-r from-slate-50 to-blue-50/40 border border-slate-200/80">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <Filter className="w-4 h-4 text-[#164B91]" />
            <span>Filter Global Distribution:</span>
          </div>
          {hasActiveFilters && (
            <button
              onClick={handleResetFilters}
              className="flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Country Filter */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Country</label>
            <select
              value={selectedCountry}
              onChange={(e) => setSelectedCountry(e.target.value)}
              className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
            >
              <option value="All">All Countries ({COUNTRY_DISTRIBUTION.length})</option>
              {COUNTRY_DISTRIBUTION.map((c) => (
                <option key={c.code} value={c.country}>
                  {c.country} ({c.alumniCount.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          {/* Graduation Year Filter */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Graduation Batch</label>
            <select
              value={selectedBatch}
              onChange={(e) => setSelectedBatch(e.target.value)}
              className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
            >
              {BATCH_YEARS.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          {/* Department Filter */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Department</label>
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          {/* Profession Filter */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Profession</label>
            <select
              value={selectedProfession}
              onChange={(e) => setSelectedProfession(e.target.value)}
              className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
            >
              {PROFESSIONS.map((prof) => (
                <option key={prof} value={prof}>
                  {prof}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Map & Country Breakdown Columns */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 8 Cols: Interactive Map Container */}
        <div className="lg:col-span-8 rounded-2xl overflow-hidden border border-slate-200 shadow-inner bg-slate-100 min-h-[420px] relative flex flex-col">
          {/* Map Controls Overlay Bar */}
          <div className="absolute top-3 left-3 z-20 flex items-center gap-2 bg-white/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-200/80 shadow-sm text-xs font-semibold text-slate-700">
            <Compass className="w-4 h-4 text-[#164B91]" />
            <span>Interactive Map • Click pins to inspect</span>
          </div>

          <div className="w-full h-full min-h-[420px] flex-1">
            <MapContainer
              center={[22, 10]}
              zoom={2}
              scrollWheelZoom={false}
              style={{ width: '100%', height: '100%', minHeight: '420px' }}
            >
              <TileLayer
                attribution='&copy; <a href="https://carto.com/">CARTO</a>'
                url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
              />

              {filteredCountries.map((location) => {
                const adjustedCount = Math.round(location.alumniCount * filterMultiplier);
                const isSelected = activeCountryFocus?.country === location.country;

                return (
                  <Marker
                    key={location.code}
                    position={location.coordinates}
                    icon={createCustomMarker(adjustedCount, isSelected)}
                    eventHandlers={{
                      click: () => setActiveCountryFocus(location),
                    }}
                  >
                    <Popup className="custom-leaflet-popup">
                      <div className="p-2 min-w-[200px]">
                        <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 mb-2">
                          <span className="font-bold text-sm text-[#09285C]">
                            {location.country}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                            {location.growth} YoY
                          </span>
                        </div>
                        <div className="space-y-1 text-xs">
                          <p className="flex justify-between text-slate-600">
                            <span>Alumni Count:</span>
                            <strong className="text-slate-900 font-bold">
                              {adjustedCount.toLocaleString()}+
                            </strong>
                          </p>
                          <p className="flex justify-between text-slate-600">
                            <span>Global Share:</span>
                            <span className="font-medium">{location.percentage}%</span>
                          </p>
                          <div className="mt-2 pt-2 border-t border-slate-100">
                            <span className="text-[10px] text-slate-400 block mb-1">
                              Top Hub Cities:
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {location.topCities.map((city) => (
                                <span
                                  key={city}
                                  className="text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-medium"
                                >
                                  {city}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
            </MapContainer>
          </div>
        </div>

        {/* Right 4 Cols: Regional Breakdown List */}
        <div className="lg:col-span-4 flex flex-col justify-between bg-slate-50/70 rounded-2xl p-4 sm:p-5 border border-slate-200/80">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Building className="w-4 h-4 text-[#164B91]" />
                Top Global Hubs
              </h3>
              <span className="text-xs text-slate-400 font-medium">By Alumni Count</span>
            </div>

            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {COUNTRY_DISTRIBUTION.map((item) => {
                const isSelected = activeCountryFocus?.country === item.country;
                const dynamicCount = Math.round(item.alumniCount * filterMultiplier);

                return (
                  <div
                    key={item.code}
                    onClick={() => {
                      setActiveCountryFocus(item);
                      setSelectedCountry(item.country);
                    }}
                    className={`p-3 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-white border-[#164B91] shadow-md ring-2 ring-[#164B91]/10'
                        : 'bg-white/80 border-slate-200/80 hover:bg-white hover:border-blue-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">{item.country}</span>
                        <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">
                          {item.growth}
                        </span>
                      </div>
                      <span className="text-xs font-extrabold text-[#09285C]">
                        {dynamicCount.toLocaleString()}
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#164B91] to-[#E9B52E]"
                        style={{ width: `${item.percentage}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between mt-2 text-[11px] text-slate-500">
                      <span className="truncate">{item.topCities.slice(0, 3).join(', ')}</span>
                      <span className="font-semibold text-slate-700 shrink-0">
                        {item.percentage}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quick Notice footer */}
          <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#E9B52E]" /> Data refreshed weekly
            </span>
            <span className="font-semibold text-[#164B91]">MSGI Global Chapters</span>
          </div>
        </div>
      </div>
    </div>
  );
};
