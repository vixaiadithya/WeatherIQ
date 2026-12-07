import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MapPin } from 'lucide-react';

function createPinIcon(variant = 'active') {
  const fill = variant === 'active' ? '#0284c7' : '#10b981';
  const ring = variant === 'active' ? 'rgba(14, 165, 233, 0.28)' : 'rgba(16, 185, 129, 0.22)';
  const size = variant === 'active' ? 28 : 22;

  return L.divIcon({
    className: 'weatheriq-map-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${ring};display:flex;align-items:center;justify-content:center;">
      <div style="width:${Math.round(size * 0.54)}px;height:${Math.round(size * 0.54)}px;border-radius:9999px;background:${fill};border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>
    </div>`,
  });
}

export default function WeatherMap({
  latitude,
  longitude,
  locationLabel,
  savedLocations = [],
  onSelectCoordinates,
  heightClass = 'h-72 lg:h-[340px]',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const activeLayerRef = useRef(null);
  const savedLayerRef = useRef(null);
  const onSelectRef = useRef(onSelectCoordinates);
  const initialCoordsRef = useRef({ latitude, longitude });

  useEffect(() => {
    onSelectRef.current = onSelectCoordinates;
  }, [onSelectCoordinates]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [initialCoordsRef.current.latitude, initialCoordsRef.current.longitude],
      zoom: 9,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(map);

    const savedLayer = L.layerGroup().addTo(map);
    const activeLayer = L.layerGroup().addTo(map);

    map.on('click', (event) => {
      if (onSelectRef.current) {
        const lat = Number(event.latlng.lat.toFixed(4));
        const lon = Number(event.latlng.lng.toFixed(4));
        onSelectRef.current(lat, lon);
      }
    });

    mapRef.current = map;
    savedLayerRef.current = savedLayer;
    activeLayerRef.current = activeLayer;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      savedLayerRef.current = null;
      activeLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const activeLayer = activeLayerRef.current;
    if (!map || !activeLayer || latitude === undefined || longitude === undefined) return;

    activeLayer.clearLayers();
    const marker = L.marker([latitude, longitude], { icon: createPinIcon('active') });
    marker.bindPopup(
      `<div style="font-size:12px;line-height:1.4;">
        <strong>${locationLabel || 'Selected Location'}</strong><br/>
        <span>${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)}</span>
      </div>`
    );
    marker.addTo(activeLayer);
    map.setView([latitude, longitude], Math.max(map.getZoom(), 7), { animate: true });
  }, [latitude, longitude, locationLabel]);

  useEffect(() => {
    const savedLayer = savedLayerRef.current;
    if (!savedLayer) return;

    savedLayer.clearLayers();
    savedLocations.forEach((rec) => {
      if (rec.latitude === undefined || rec.longitude === undefined) return;
      const isSameAsActive =
        Math.abs(rec.latitude - latitude) < 0.001 && Math.abs(rec.longitude - longitude) < 0.001;
      if (isSameAsActive) return;

      const marker = L.marker([rec.latitude, rec.longitude], { icon: createPinIcon('saved') });
      const title = rec.resolved_name || rec.location_name;
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4;">
          <strong>${title}</strong><br/>
          <span>Saved (${rec.query_type}) · ${rec.latitude.toFixed(2)}, ${rec.longitude.toFixed(2)}</span>
        </div>`
      );
      marker.addTo(savedLayer);
    });
  }, [savedLocations, latitude, longitude]);

  return (
    <section
      aria-label="Interactive weather location map"
      className="flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/90"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-sky-500" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Interactive Location Map
          </h2>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Click anywhere on map to inspect coordinates
        </span>
      </div>
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
            Active Pin
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Saved Locations ({savedLocations.length})
          </span>
        </div>
        <span className="font-mono">
          {Number(latitude).toFixed(4)}, {Number(longitude).toFixed(4)}
        </span>
      </div>
    </section>
  );
}
