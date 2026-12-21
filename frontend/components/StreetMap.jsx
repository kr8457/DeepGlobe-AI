"use client";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export default function StreetMap({ points, add, move, target, fit }) {
  const node = useRef();
  const map = useRef();
  const callbacks = useRef({});
  callbacks.current = { add, move };
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const instance = L.map(node.current, {
      doubleClickZoom: false,
      worldCopyJump: true,
    }).setView([33.69, 73.04], 12);
    map.current = instance;
    L.tileLayer(
      process.env.NEXT_PUBLIC_TILE_URL ||
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      },
    )
      .on("tileerror", () => setOffline(true))
      .on("tileload", () => setOffline(false))
      .addTo(instance);
    instance.on("click", (e) => callbacks.current.add(e.latlng.wrap()));
    return () => instance.remove();
  }, []);
  useEffect(() => {
    if (target) map.current.setView(target, 14, { animate: false });
  }, [target]);
  useEffect(() => {
    if (fit?.length)
      map.current.fitBounds(fit, {
        padding: [32, 32],
        maxZoom: 18,
        animate: false,
      });
  }, [fit]);
  useEffect(() => {
    const group = L.layerGroup().addTo(map.current);
    if (points.length > 1)
      (points.length === 2 ? L.polyline : L.polygon)(points, {
        color: "#235542",
        fillColor: "#a7ee48",
        fillOpacity: 0.42,
        weight: 3,
        interactive: false,
      }).addTo(group);
    points.forEach((point, i) =>
      L.marker(point, {
        icon: L.divIcon({
          className: "corner",
          html: String(i + 1),
          iconSize: [24, 24],
        }),
        draggable: true,
        title: "Corner " + (i + 1),
      })
        .on("dragend", (e) =>
          callbacks.current.move(i, e.target.getLatLng().wrap()),
        )
        .addTo(group),
    );
    return () => group.remove();
  }, [points]);
  return (
    <>
      <div ref={node} className="street-map" aria-label="Street map" />
      {offline && (
        <p role="status">
          Some street tiles are unavailable. You can still enter coordinates and
          calculate area.
        </p>
      )}
    </>
  );
}
