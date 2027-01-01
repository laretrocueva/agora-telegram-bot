import { escapeHtml } from "./telegram";

interface CityCoord {
  name: string;
  region: string;
  lat: number;
  lon: number;
}

interface OpenMeteoForecast {
  current?: {
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    weather_code?: number;
    wind_speed_10m?: number;
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
  };
}

interface GeocodingResponse {
  results?: Array<{
    name: string;
    admin1?: string;
    country?: string;
    latitude: number;
    longitude: number;
  }>;
}

const KV_DAILY_WEATHER_KEY = "daily_spain_weather";

const SPAIN_CITIES: CityCoord[] = [
  { name: "Madrid", region: "Centro", lat: 40.4168, lon: -3.7038 },
  { name: "Barcelona", region: "Cataluña", lat: 41.3874, lon: 2.1686 },
  { name: "Valencia", region: "Levante", lat: 39.4699, lon: -0.3763 },
  { name: "Sevilla", region: "Andalucía", lat: 37.3891, lon: -5.9845 },
  { name: "Bilbao", region: "Norte", lat: 43.263, lon: -2.935 },
  { name: "A Coruña", region: "Galicia", lat: 43.3623, lon: -8.4115 },
  { name: "Zaragoza", region: "Ebro", lat: 41.6488, lon: -0.8891 },
  { name: "Las Palmas", region: "Canarias", lat: 28.1235, lon: -15.4363 },
];

function describeWeatherCode(code: number | undefined): { emoji: string; label: string } {
  if (code === undefined) return { emoji: "🌡️", label: "Variable" };
  if (code === 0) return { emoji: "☀️", label: "Despejado" };
  if (code === 1 || code === 2) return { emoji: "⛅", label: "Poco nuboso" };
  if (code === 3) return { emoji: "☁️", label: "Nublado" };
  if (code === 45 || code === 48) return { emoji: "🌫️", label: "Niebla" };
  if (code >= 51 && code <= 57) return { emoji: "🌦️", label: "Llovizna" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { emoji: "🌧️", label: "Lluvia" };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { emoji: "❄️", label: "Nieve" };
  }
  if (code >= 95) return { emoji: "⛈️", label: "Tormenta" };
  return { emoji: "🌤️", label: "Variable" };
}

function formatSpainDate(now: Date): string {
  return new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
}

function round(n: number | undefined): string {
  return typeof n === "number" ? `${Math.round(n)}` : "—";
}

export async function fetchSpainWeatherSummary(env?: Env): Promise<string> {
  const lats = SPAIN_CITIES.map((c) => c.lat).join(",");
  const lons = SPAIN_CITIES.map((c) => c.lon).join(",");
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
    "&current=temperature_2m,weather_code,wind_speed_10m" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
    "&timezone=Europe%2FMadrid&forecast_days=1";

  try {
    const response = await fetch(url, {
      cf: { cacheTtl: 1800, cacheEverything: true },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const forecasts = (await response.json()) as OpenMeteoForecast[];
    if (!Array.isArray(forecasts) || forecasts.length !== SPAIN_CITIES.length) {
      throw new Error("Unexpected Open-Meteo batch response");
    }

    let hottest = { city: "", temp: -Infinity };
    let coldest = { city: "", temp: Infinity };
    const rainyCities: string[] = [];

    const cityLines: string[] = [];

    for (let i = 0; i < SPAIN_CITIES.length; i++) {
      const city = SPAIN_CITIES[i];
      const f = forecasts[i];
      const curTemp = f.current?.temperature_2m;
      const maxTemp = f.daily?.temperature_2m_max?.[0];
      const minTemp = f.daily?.temperature_2m_min?.[0];
      const rainProb = f.daily?.precipitation_probability_max?.[0] ?? 0;
      const wind = f.current?.wind_speed_10m;
      const w = describeWeatherCode(f.daily?.weather_code?.[0] ?? f.current?.weather_code);

      if (typeof maxTemp === "number" && maxTemp > hottest.temp) {
        hottest = { city: city.name, temp: maxTemp };
      }
      if (typeof minTemp === "number" && minTemp < coldest.temp) {
        coldest = { city: city.name, temp: minTemp };
      }
      if (rainProb >= 40) {
        rainyCities.push(`${city.name} (${rainProb}%)`);
      }

      const rainTag = rainProb >= 20 ? ` · 💧 ${rainProb}%` : "";
      const windTag = typeof wind === "number" && wind >= 25 ? ` · 💨 ${Math.round(wind)} km/h` : "";

      cityLines.push(
        `${w.emoji} <b>${city.name}:</b> ${round(curTemp)}°C (mín ${round(minTemp)}° / máx ${round(maxTemp)}°) — ${w.label}${rainTag}${windTag}`,
      );
    }

    const overviewLines: string[] = [];
    if (hottest.city && coldest.city) {
      overviewLines.push(
        `🔥 <b>Más cálida:</b> ${hottest.city} (${Math.round(hottest.temp)}°C) · 🥶 <b>Más fresca:</b> ${coldest.city} (${Math.round(coldest.temp)}°C)`,
      );
    }
    if (rainyCities.length > 0) {
      overviewLines.push(`☔ <b>Probabilidad de lluvia:</b> ${rainyCities.join(", ")}`);
    } else {
      overviewLines.push("🌤️ <b>Lluvias:</b> Jornada mayormente seca en las principales capitales.");
    }

    const dateLabel = formatSpainDate(new Date());
    const text = [
      `🇪🇸 <b>El tiempo en España — ${escapeHtml(dateLabel)}</b>`,
      "",
      ...overviewLines,
      "",
      ...cityLines,
      "",
      "💡 <i>Consulta cualquier localidad con</i> <code>/tiempo TuCiudad</code> <i>(ej. /tiempo Málaga).</i>",
    ].join("\n");

    if (env) {
      await env.BOT_STATE.put(
        KV_DAILY_WEATHER_KEY,
        JSON.stringify({ updatedAt: new Date().toISOString(), text }),
      );
    }

    return text;
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "spain_weather_fetch_failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );

    if (env) {
      const cached = await env.BOT_STATE.get(KV_DAILY_WEATHER_KEY);
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as { text?: string };
          if (parsed.text) return parsed.text;
        } catch {
          // ignore
        }
      }
    }

    return "⚠️ No pude consultar el tiempo en España en este momento. Inténtalo de nuevo en unos minutos.";
  }
}

export async function fetchCityWeatherSummary(cityQuery: string): Promise<string> {
  const cleaned = cityQuery.trim();
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleaned)}&count=1&language=es&countryCode=ES`;

  try {
    const geoRes = await fetch(geoUrl, {
      cf: { cacheTtl: 86400, cacheEverything: true },
      signal: AbortSignal.timeout(5000),
    });
    if (!geoRes.ok) throw new Error(`Geo HTTP ${geoRes.status}`);
    const geoData = (await geoRes.json()) as GeocodingResponse;
    const place = geoData.results?.[0];

    if (!place) {
      return `🔎 No encontré ninguna localidad en España llamada <b>«${escapeHtml(cleaned)}»</b>.\n\nPrueba con el nombre de una ciudad o usa <code>/tiempo</code> para el resumen general de España.`;
    }

    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
      "&timezone=Europe%2FMadrid&forecast_days=3";

    const fRes = await fetch(forecastUrl, {
      cf: { cacheTtl: 1800, cacheEverything: true },
      signal: AbortSignal.timeout(5000),
    });
    if (!fRes.ok) throw new Error(`Forecast HTTP ${fRes.status}`);
    const f = (await fRes.json()) as OpenMeteoForecast;

    const cur = f.current;
    const curW = describeWeatherCode(cur?.weather_code);
    const locationLabel = place.admin1 ? `${place.name} (${place.admin1})` : place.name;

    const dayLines: string[] = [];
    const days = f.daily?.time ?? [];
    for (let i = 0; i < Math.min(days.length, 3); i++) {
      const label = i === 0 ? "Hoy" : i === 1 ? "Mañana" : "Pasado";
      const dw = describeWeatherCode(f.daily?.weather_code?.[i]);
      const min = round(f.daily?.temperature_2m_min?.[i]);
      const max = round(f.daily?.temperature_2m_max?.[i]);
      const rain = f.daily?.precipitation_probability_max?.[i] ?? 0;
      dayLines.push(
        `• <b>${label}:</b> ${dw.emoji} ${dw.label} · ${min}° / ${max}°C · 💧 ${rain}%`,
      );
    }

    return [
      `${curW.emoji} <b>El tiempo en ${escapeHtml(locationLabel)}</b>`,
      "",
      `🌡️ <b>Ahora:</b> ${round(cur?.temperature_2m)}°C (sensación ${round(cur?.apparent_temperature)}°C) — ${curW.label}`,
      `💧 <b>Humedad:</b> ${round(cur?.relative_humidity_2m)}% · 💨 <b>Viento:</b> ${round(cur?.wind_speed_10m)} km/h`,
      "",
      "<b>Previsión próximos días:</b>",
      ...dayLines,
    ].join("\n");
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "city_weather_fetch_failed",
        city: cleaned,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return "⚠️ No pude consultar el tiempo para esa ciudad ahora mismo. Inténtalo de nuevo en unos minutos.";
  }
}
