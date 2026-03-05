'use client';

import React, { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import MapboxDraw from '@mapbox/mapbox-gl-draw';
import '@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css';

// Using a public token if env var is missing during development
mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || 'pk.eyJ1IjoibWFwYm94IiwiYSI6ImNpejY4M29iazA2Z2gycXA4N2pmbDZmangifQ.-g_vE53SD2WrJ6tFX7QHmA';

interface MapProps {
    onPolygonComplete: (geojson: any) => void;
}

export default function Map({ onPolygonComplete }: MapProps) {
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<mapboxgl.Map | null>(null);
    const drawRef = useRef<MapboxDraw | null>(null);

    useEffect(() => {
        if (!mapContainerRef.current) return;

        // Initialize Mapbox map
        mapRef.current = new mapboxgl.Map({
            container: mapContainerRef.current,
            style: 'mapbox://styles/mapbox/satellite-v9', // Satellite imagery
            center: [77.2090, 28.6139], // Default: India
            zoom: 4,
            pitch: 45, // 3D tilt
        });

        const map = mapRef.current;

        map.on('load', () => {
            // Add 3D Terrain
            map.addSource('mapbox-dem', {
                type: 'raster-dem',
                url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
                tileSize: 512,
                maxzoom: 14,
            });
            map.setTerrain({ source: 'mapbox-dem', exaggeration: 1.5 });

            // Add Drawing Tools
            drawRef.current = new MapboxDraw({
                displayControlsDefault: false,
                controls: {
                    polygon: true,
                    trash: true,
                },
                defaultMode: 'draw_polygon',
            });

            map.addControl(drawRef.current);

            // Handle Polygon Creation
            map.on('draw.create', (e) => {
                if (e.features && e.features.length > 0) {
                    onPolygonComplete(e.features[0].geometry);
                }
            });

            map.on('draw.update', (e) => {
                if (e.features && e.features.length > 0) {
                    onPolygonComplete(e.features[0].geometry);
                }
            });
        });

        return () => {
            if (mapRef.current) {
                mapRef.current.remove();
            }
        };
    }, [onPolygonComplete]);

    return (
        <div
            ref={mapContainerRef}
            className="absolute top-0 left-0 w-full h-full"
            style={{ minHeight: '100vh', width: '100%' }}
        />
    );
}
