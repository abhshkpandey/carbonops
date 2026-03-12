'use client';

import React, { useEffect, useRef, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import MapboxDraw from '@mapbox/mapbox-gl-draw';
import '@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css';
import MapboxGeocoder from '@mapbox/mapbox-gl-geocoder';
import '@mapbox/mapbox-gl-geocoder/dist/mapbox-gl-geocoder.css';

import '@mapbox/mapbox-gl-geocoder/dist/mapbox-gl-geocoder.css';
// @ts-expect-error - No types available for togeojson
import * as toGeoJSON from '@mapbox/togeojson';
import { UploadCloud } from 'lucide-react';

// Set token before any map creation
if (typeof window !== 'undefined') {
    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';
}

interface HeatmapPoint { lon: number; lat: number; value: number; }

interface MapProps {
    onPolygonComplete: (geojson: any) => void;
    heatmapPoints?: HeatmapPoint[];
}

export default function Map({ onPolygonComplete, heatmapPoints }: MapProps) {
    const mapRef = useRef<mapboxgl.Map | null>(null);
    const drawRef = useRef<MapboxDraw | null>(null);

    // Keep callback stable — updated without re-initializing the map
    const callbackRef = useRef(onPolygonComplete);
    useEffect(() => { callbackRef.current = onPolygonComplete; }, [onPolygonComplete]);

    // Callback ref: React calls this once when the DOM node is attached.
    // Immune to React Strict Mode double-invoke (no useEffect needed for init).
    const setContainer = useCallback((node: HTMLDivElement | null) => {
        if (!node || mapRef.current) return;

        const map = new mapboxgl.Map({
            container: node,
            style: 'mapbox://styles/mapbox/satellite-streets-v12',
            center: [77.209, 28.6139],
            zoom: 4,
            pitch: 40,
            antialias: true,
        });
        mapRef.current = map;

        map.on('load', () => {
            // 3-D terrain
            map.addSource('mapbox-dem', {
                type: 'raster-dem',
                url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
                tileSize: 512,
                maxzoom: 14,
            });
            map.setTerrain({ source: 'mapbox-dem', exaggeration: 1.5 });

            // Biomass heatmap source (filled after simulation)
            map.addSource('biomass-heatmap', {
                type: 'geojson',
                data: { type: 'FeatureCollection', features: [] },
            });
            map.addLayer({
                id: 'biomass-heatmap-layer',
                type: 'heatmap',
                source: 'biomass-heatmap',
                paint: {
                    'heatmap-weight': ['interpolate', ['linear'], ['get', 'value'], 50, 0, 400, 1],
                    'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 12, 1.5],
                    'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 4, 20, 12, 60],
                    'heatmap-color': [
                        'interpolate', ['linear'], ['heatmap-density'],
                        0, 'rgba(0,0,0,0)',
                        0.1, 'rgba(255,255,0,0.6)',
                        0.4, 'rgba(255,165,0,0.75)',
                        0.65, 'rgba(180,0,130,0.85)',
                        0.85, 'rgba(90,0,200,0.9)',
                        1, 'rgba(40,0,120,1)',
                    ],
                    'heatmap-opacity': 0.8,
                },
            });

            // Drawing controls
            drawRef.current = new MapboxDraw({
                displayControlsDefault: false,
                controls: { polygon: true, trash: true },
                defaultMode: 'draw_polygon',
            });
            map.on('draw.create', (e: any) => {
                if (e.features?.length) {
                    // Combine all features into a FeatureCollection
                    const allFeatures = drawRef.current?.getAll() || { type: 'FeatureCollection', features: [] };
                    callbackRef.current(allFeatures);
                }
            });
            map.addControl(drawRef.current, 'top-right');

            // Geocoder (Search address/latlong)
            const geocoder = new MapboxGeocoder({
                accessToken: mapboxgl.accessToken || '',
                mapboxgl: mapboxgl as any,
                marker: true,
                placeholder: 'Search for address or lat/long',
            });
            map.addControl(geocoder, 'top-left');

            map.on('draw.update', (e: any) => {
                if (e.features?.length) {
                    const allFeatures = drawRef.current?.getAll() || { type: 'FeatureCollection', features: [] };
                    callbackRef.current(allFeatures);
                }
            });
            map.on('draw.delete', (e: any) => {
                const allFeatures = drawRef.current?.getAll() || { type: 'FeatureCollection', features: [] };
                callbackRef.current(allFeatures);
            });
        });
    }, []); // stable — never changes

    // Update heatmap when simulation results arrive
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !heatmapPoints?.length) return;
        const update = () => {
            const src = map.getSource('biomass-heatmap') as mapboxgl.GeoJSONSource | undefined;
            if (!src) return;
            src.setData({
                type: 'FeatureCollection',
                features: heatmapPoints.map((p) => ({
                    type: 'Feature',
                    geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
                    properties: { value: p.value },
                })),
            });
        };
        map.isStyleLoaded() ? update() : map.once('load', update);
    }, [heatmapPoints]);

    const processKMLText = (kmlText: string) => {
        try {
            const dom = new window.DOMParser().parseFromString(kmlText, 'text/xml');
            const geojson = toGeoJSON.kml(dom);

            // Add to Mapbox Draw
            const featureIds = drawRef.current?.add(geojson);

            // Send cumulative to parent
            const allFeatures = drawRef.current?.getAll();
            if (allFeatures) callbackRef.current(allFeatures);

            // Fit map to new bounds
            if (geojson.features.length > 0) {
                const coords = geojson.features.flatMap((f: any) =>
                    f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] :
                        f.geometry.coordinates
                );
                if (coords.length > 0) {
                    const bounds = new mapboxgl.LngLatBounds();
                    coords.forEach((c: any) => bounds.extend(c as [number, number]));
                    mapRef.current!.fitBounds(bounds, { padding: 50 });
                }
            }
        } catch (err) {
            console.error("Failed to parse KML:", err);
            alert("Invalid KML file format.");
        }
    };

    const handleKMLUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !drawRef.current || !mapRef.current) return;

        if (file.name.toLowerCase().endsWith('.kmz')) {
            try {
                // dynamically import jszip so it doesn't bloat the main bundle
                const JSZip = (await import('jszip')).default;
                const zip = new JSZip();
                const contents = await zip.loadAsync(file);
                const kmlFile = Object.values(contents.files).find(f => f.name.toLowerCase().endsWith('.kml'));
                if (!kmlFile) throw new Error("No KML inside KMZ.");
                const kmlText = await kmlFile.async('string');
                processKMLText(kmlText);
            } catch (err) {
                console.error("Failed to parse KMZ:", err);
                alert("Invalid KMZ file format.");
            }
        } else {
            const reader = new FileReader();
            reader.onload = (event) => {
                const kmlText = event.target?.result as string;
                if (!kmlText) return;
                processKMLText(kmlText);
            };
            reader.readAsText(file);
        }
    };

    return (
        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
            <div ref={setContainer} style={{ position: 'absolute', inset: 0 }} />

            {/* KML Upload Floating Button */}
            <div style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}>
                <label style={{
                    display: 'flex', alignItems: 'center', gap: '8px',
                    backgroundColor: 'white', padding: '8px 16px',
                    borderRadius: '24px', boxShadow: '0 2px 10px rgba(0,0,0,0.1)',
                    cursor: 'pointer', fontWeight: 500, color: '#334155',
                    fontSize: '14px', border: '1px solid #e2e8f0',
                    transition: 'all 0.2s',
                }}
                    onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                    onMouseOut={(e) => (e.currentTarget.style.backgroundColor = 'white')}
                >
                    <UploadCloud size={18} className="text-emerald-600" />
                    Upload Multi-Polygon KML
                    <input
                        type="file"
                        accept=".kml,.kmz"
                        onChange={handleKMLUpload}
                        style={{ display: 'none' }}
                    />
                </label>
            </div>
        </div>
    );
}
