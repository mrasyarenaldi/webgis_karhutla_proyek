import { supabaseRead } from "./supabase";

export async function getHotspotsGeoJSON(hours = 24) {
  const { data, error } = await supabaseRead().rpc("get_hotspots_geojson", { p_hours: hours });
  if (error) throw new Error(error.message);
  return data;
}

export async function getStationsGeoJSON() {
  const { data, error } = await supabaseRead().rpc("get_stations_geojson");
  if (error) throw new Error(error.message);
  return data;
}

export async function getAreaSummary(area: string, hours = 24) {
  const { data, error } = await supabaseRead().rpc("area_summary", {
    p_area: area,
    p_hours: hours,
  });
  if (error) throw new Error(error.message);
  return data;
}
