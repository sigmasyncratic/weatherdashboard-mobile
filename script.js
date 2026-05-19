const statusEl = document.getElementById('updated');
const currentTempEl = document.getElementById('currentTemp');
const currentWindEl = document.getElementById('currentWind');
const currentGustEl = document.getElementById('currentGust');
const currentConditionEl = document.getElementById('currentCondition');
const uvIndexEl = document.getElementById('uvIndex');
const airQualityEl = document.getElementById('airQuality');
const highTempEl = document.getElementById('highTemp');
const lowTempEl = document.getElementById('lowTemp');
const rainChanceEl = document.getElementById('rainChance');
const rainTimingEl = document.getElementById('rainTiming');
const nwsAlertsEl = document.getElementById('nwsAlerts');
const forecastCardsEl = document.getElementById('forecastCards');

const AQI_CACHE_KEY = 'weather-dashboard-aqi';
const AQI_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const locationOptions = {
  enableHighAccuracy: false,
  timeout: 10000,
  maximumAge: 10 * 60 * 1000,
};

let currentLocation = null;
let dashboardTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const weatherCodeMap = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snowfall',
  73: 'Moderate snowfall',
  75: 'Heavy snowfall',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

const weatherBackgroundFamilies = {
  0: 'clear',
  1: 'clear',
  2: 'cloudy',
  3: 'cloudy',
  45: 'fog',
  48: 'fog',
  51: 'rain',
  53: 'rain',
  55: 'rain',
  56: 'ice',
  57: 'ice',
  61: 'rain',
  63: 'rain',
  65: 'rain',
  66: 'ice',
  67: 'ice',
  71: 'snow',
  73: 'snow',
  75: 'snow',
  77: 'snow',
  80: 'rain',
  81: 'rain',
  82: 'rain',
  85: 'snow',
  86: 'snow',
  95: 'thunderstorm',
  96: 'thunderstorm',
  99: 'thunderstorm',
};

function updateStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? '#ffb4b4' : '#d0e2ff';
}

function formatTemperature(value) {
  return `${Math.round(value)}°F`;
}

function formatPercentage(value) {
  return `${Math.round(value)}%`;
}

function getWeatherDescription(code) {
  return weatherCodeMap[code] || 'Unknown';
}

function getConditionText(code) {
  return getWeatherDescription(code);
}

function getWeatherBackgroundFamily(code) {
  return weatherBackgroundFamilies[code] || 'cloudy';
}

function getDashboardTimeZone() {
  return dashboardTimeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

function getWeatherHour(weatherTime) {
  if (typeof weatherTime === 'string') {
    const match = weatherTime.match(/T(\d{2})/);
    if (match) return Number(match[1]);
  }

  const hourPart = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    hourCycle: 'h23',
    timeZone: getDashboardTimeZone(),
  })
    .formatToParts(new Date())
    .find((part) => part.type === 'hour');

  return hourPart ? Number(hourPart.value) : new Date().getHours();
}

function getDaypart(weatherTime) {
  const hour = getWeatherHour(weatherTime);
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

function updateBackgroundForWeather(weatherCode, weatherTime) {
  const bgLayer = document.querySelector('.bg-rotator .bg');
  if (!bgLayer) return;

  const category = getWeatherBackgroundFamily(weatherCode);
  const daypart = getDaypart(weatherTime);
  const imagePath = `./assets/${category}-${daypart}.jpg`;

  if (bgLayer.dataset.backgroundImage === imagePath) return;

  bgLayer.dataset.backgroundImage = imagePath;
  bgLayer.style.backgroundImage = `url("${imagePath}")`;
}

function getWindDirectionLabel(degrees) {
  if (degrees == null || Number.isNaN(degrees)) return '';
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round(((degrees % 360) / 45)) % 8;
  return directions[index];
}

function getWindDirectionArrow(degrees) {
  if (degrees == null || Number.isNaN(degrees)) return '';
  // Winddirection is the direction the wind is coming from.
  // Arrows should point the direction the wind is moving toward.
  const movementDegrees = (degrees + 180) % 360;
  const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  const index = Math.round((movementDegrees % 360) / 45) % 8;
  return arrows[index];
}

function formatWind(speed, degrees) {
  if (speed == null || Number.isNaN(speed)) return '--';
  const directionLabel = getWindDirectionLabel(degrees);
  const directionArrow = getWindDirectionArrow(degrees);
  return directionLabel ? `${Math.round(speed)} mph ${directionArrow} ${directionLabel}` : `${Math.round(speed)} mph`;
}

function findClosestHourlyIndex(hourlyTimes, currentTime) {
  if (!Array.isArray(hourlyTimes) || hourlyTimes.length === 0) return -1;
  const currentMs = new Date(currentTime).getTime();
  let bestIndex = hourlyTimes.indexOf(currentTime);
  if (bestIndex !== -1) return bestIndex;

  let minDiff = Infinity;
  hourlyTimes.forEach((time, index) => {
    const diff = Math.abs(new Date(time).getTime() - currentMs);
    if (diff < minDiff) {
      minDiff = diff;
      bestIndex = index;
    }
  });

  return bestIndex;
}

function formatAqiCategory(aqi) {
  if (aqi <= 50) return '(Good)';
  if (aqi <= 100) return '(Moderate)';
  if (aqi <= 150) return '(Unhealthy for sensitive groups)';
  if (aqi <= 200) return '(Unhealthy)';
  if (aqi <= 300) return '(Very unhealthy)';
  return '(Hazardous)';
}

function getNumericAqi(value) {
  const aqi = Number(value);
  return Number.isFinite(aqi) ? aqi : null;
}

function renderAqi(aqi, source = '') {
  const roundedAqi = Math.round(aqi);
  airQualityEl.textContent = `${roundedAqi} ${formatAqiCategory(roundedAqi)}`;
  airQualityEl.title = source ? `AQI source: ${source}` : '';
}

function getAqiRecordAge(record) {
  const timestamp = Date.parse(record?.time || '') || record?.savedAt;
  return Number.isFinite(timestamp) ? Date.now() - timestamp : Infinity;
}

function getAqiCacheKey(latitude, longitude) {
  return `${AQI_CACHE_KEY}:${Number(latitude).toFixed(2)},${Number(longitude).toFixed(2)}`;
}

function readCachedAqi(latitude, longitude) {
  try {
    const record = JSON.parse(localStorage.getItem(getAqiCacheKey(latitude, longitude)));
    if (!record || getNumericAqi(record.aqi) == null || getAqiRecordAge(record) > AQI_MAX_AGE_MS) {
      return null;
    }
    return record;
  } catch (error) {
    return null;
  }
}

function saveCachedAqi(record, latitude, longitude) {
  try {
    localStorage.setItem(
      getAqiCacheKey(latitude, longitude),
      JSON.stringify({
        aqi: record.aqi,
        time: record.time || new Date().toISOString(),
        savedAt: Date.now(),
      })
    );
  } catch (error) {}
}

function findLatestHourlyAqi(hourly) {
  if (!Array.isArray(hourly?.time) || !Array.isArray(hourly?.us_aqi)) return null;

  const now = Date.now();
  const cutoff = now - AQI_MAX_AGE_MS;
  let latestRecord = null;

  hourly.time.forEach((time, index) => {
    const aqi = getNumericAqi(hourly.us_aqi[index]);
    const timestamp = Date.parse(time);
    if (aqi == null || !Number.isFinite(timestamp) || timestamp < cutoff || timestamp > now) return;

    if (!latestRecord || timestamp > latestRecord.timestamp) {
      latestRecord = { aqi, time, timestamp };
    }
  });

  return latestRecord;
}

async function fetchAirQuality(latitude, longitude) {
  airQualityEl.textContent = 'Loading...';
  airQualityEl.title = '';

  try {
    const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
    url.searchParams.set('latitude', latitude);
    url.searchParams.set('longitude', longitude);
    url.searchParams.set('current', 'us_aqi');
    url.searchParams.set('hourly', 'us_aqi');
    url.searchParams.set('past_hours', '24');
    url.searchParams.set('forecast_hours', '1');
    url.searchParams.set('timezone', 'auto');

    const response = await fetch(url.toString());
    if (!response.ok) {
      throw new Error(`Air quality request failed: ${response.status}`);
    }

    const data = await response.json();
    const currentAqi = getNumericAqi(data.current?.us_aqi);
    const aqiRecord =
      currentAqi != null
        ? { aqi: currentAqi, time: data.current?.time || new Date().toISOString() }
        : findLatestHourlyAqi(data.hourly);

    if (aqiRecord) {
      renderAqi(aqiRecord.aqi, 'Open-Meteo Air Quality API');
      saveCachedAqi(aqiRecord, latitude, longitude);
      return;
    }

    const cachedAqi = readCachedAqi(latitude, longitude);
    if (cachedAqi) {
      renderAqi(cachedAqi.aqi, 'cached within the last 24 hours');
      return;
    }

    airQualityEl.textContent = '--';
  } catch (error) {
    console.error(error);
    const cachedAqi = readCachedAqi(latitude, longitude);
    if (cachedAqi) {
      renderAqi(cachedAqi.aqi, 'cached within the last 24 hours');
      return;
    }
    airQualityEl.textContent = '--';
  }
}

function buildForecastCard(dateLabel, high, low, rainChance) {
  const item = document.createElement('div');
  item.className = 'forecast-item';
  item.innerHTML = `
    <div>
      <strong>${dateLabel}</strong>
      <div><span>High:</span> ${formatTemperature(high)}</div>
      <div><span>Low:</span> ${formatTemperature(low)}</div>
    </div>
    <div>
      <div style="font-size:0.85rem;color:#9bb8d3;margin-bottom:6px;">Rain chance</div>
      <div style="font-size:1.25rem">${formatPercentage(rainChance)}</div>
    </div>
  `;
  return item;
}

function getDailyLabel(dateString) {
  return new Date(dateString).toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: getDashboardTimeZone(),
  });
}

function formatRainTiming(hourly) {
  const now = new Date();
  const todayKey = now.toLocaleDateString('en-CA', {
    timeZone: getDashboardTimeZone(),
  });

  const rainyHours = hourly.time
    .map((time, index) => ({ time, index }))
    .filter(({ time }) => time.startsWith(todayKey))
    .filter(({ index }) => {
      const chance = hourly.precipitation_probability[index];
      const precipitation = hourly.precipitation[index];
      return chance >= 40 || precipitation >= 0.02;
    })
    .map(({ time, index }) => ({
      date: new Date(time),
      index,
    }));

  if (rainyHours.length === 0) {
    return 'No rain expected today.';
  }

  const first = rainyHours[0].date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: getDashboardTimeZone(),
  });
  const last = rainyHours[rainyHours.length - 1].date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: getDashboardTimeZone(),
  });

  if (first === last) {
    return `Rain expected around ${first}.`;
  }
  return `Rain expected between ${first} and ${last}.`;
}

async function fetchWeather(latitude, longitude) {
  try {
    updateStatus('Loading forecast…');
    currentLocation = { latitude, longitude };

    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', latitude);
    url.searchParams.set('longitude', longitude);
    url.searchParams.set('current_weather', 'true');
    url.searchParams.set(
      'hourly',
      'temperature_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,winddirection_10m,uv_index'
    );
    url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,precipitation_probability_max');
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('wind_speed_unit', 'mph');
    url.searchParams.set('temperature_unit', 'fahrenheit');
    url.searchParams.set('precipitation_unit', 'inch');

    const response = await fetch(url.toString());
    if (!response.ok) {
      throw new Error(`Forecast request failed: ${response.status}`);
    }

    const data = await response.json();
    if (!data.current_weather || !data.daily || !data.hourly) {
      throw new Error('Incomplete forecast response.');
    }

    dashboardTimeZone = data.timezone || getDashboardTimeZone();

    const { current_weather: currentWeather, daily, hourly } = data;
    const currentIndex = findClosestHourlyIndex(hourly.time, currentWeather.time);

    currentTempEl.textContent = formatTemperature(currentWeather.temperature);
    currentWindEl.textContent = formatWind(
      currentWeather.windspeed,
      currentWeather.winddirection || (currentIndex >= 0 && hourly.winddirection_10m ? hourly.winddirection_10m[currentIndex] : null)
    );
    const hasGust = Array.isArray(hourly.wind_gusts_10m) && hourly.wind_gusts_10m.length > 0;
    const hasUv = Array.isArray(hourly.uv_index) && hourly.uv_index.length > 0;

    currentGustEl.textContent =
      currentIndex >= 0 && hasGust && hourly.wind_gusts_10m[currentIndex] != null
        ? `${Math.round(hourly.wind_gusts_10m[currentIndex])} mph`
        : '--';
    currentConditionEl.textContent = getConditionText(currentWeather.weathercode);
    updateBackgroundForWeather(currentWeather.weathercode, currentWeather.time);
    uvIndexEl.textContent =
      currentIndex >= 0 && hasUv && hourly.uv_index[currentIndex] != null
        ? `${hourly.uv_index[currentIndex].toFixed(1)}`
        : '--';

    highTempEl.textContent = formatTemperature(daily.temperature_2m_max[0]);
    lowTempEl.textContent = formatTemperature(daily.temperature_2m_min[0]);
    rainChanceEl.textContent = formatPercentage(daily.precipitation_probability_max[0]);

    rainTimingEl.textContent = formatRainTiming(hourly);

    forecastCardsEl.innerHTML = '';
    daily.time.slice(1, 5).forEach((time, index) => {
      const forecastCard = buildForecastCard(
        getDailyLabel(time),
        daily.temperature_2m_max[index + 1],
        daily.temperature_2m_min[index + 1],
        daily.precipitation_probability_max[index + 1]
      );
      forecastCardsEl.appendChild(forecastCard);
    });

    const updatedAt = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: getDashboardTimeZone(),
    });
    const missing = [];
    if (!hasGust) missing.push('Gust');
    if (!hasUv) missing.push('UV');
    const missingText = missing.length ? ` — ${missing.join(', ')} unavailable` : '';
    updateStatus(`Updated at ${updatedAt}${missingText}`);

    fetchAirQuality(latitude, longitude);
    fetchNwsAlerts(latitude, longitude);
  } catch (error) {
    console.error(error);
    updateStatus(`Unable to load weather: ${error.message}`, true);
    nwsAlertsEl.textContent = 'Unable to load NWS alerts.';
  }
}

async function fetchNwsAlerts(latitude, longitude) {
  try {
    const url = `https://api.weather.gov/alerts/active?point=${latitude},${longitude}`;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/geo+json',
      },
    });

    if (!response.ok) {
      throw new Error(`NWS alert request failed: ${response.status}`);
    }

    const data = await response.json();
    if (!data.features) {
      throw new Error('NWS alert response missing features.');
    }

    if (data.features.length === 0) {
      nwsAlertsEl.textContent = 'No active NWS warnings or watches at this location.';
      return;
    }

    nwsAlertsEl.innerHTML = '';
    data.features.slice(0, 4).forEach((alert) => {
      const alertItem = document.createElement('div');
      const event = alert.properties.event || 'Alert';
      const headline = alert.properties.headline || event;
      const ending = alert.properties.ends
        ? new Date(alert.properties.ends).toLocaleString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
            timeZone: getDashboardTimeZone(),
          })
        : 'until further notice';
      alertItem.textContent = `${headline} — ${ending}`;
      nwsAlertsEl.appendChild(alertItem);
    });
  } catch (error) {
    console.error(error);
    nwsAlertsEl.textContent = 'Unable to load NWS alerts.';
  }
}

function setUiScale(scale) {
  if (!scale) return;
  document.documentElement.style.setProperty('--ui-scale', String(scale));
  try { localStorage.setItem('ui-scale', String(scale)); } catch (e) {}
}

function autoSetUiScale() {
  try {
    const stored = localStorage.getItem('ui-scale');
    if (stored) {
      document.documentElement.style.setProperty('--ui-scale', stored);
      return;
    }
  } catch (e) {}

  const w = window.innerWidth || document.documentElement.clientWidth;
  let scale = 1;
  if (w >= 3840) scale = 1.5;
  else if (w >= 2560) scale = 1.35;
  else if (w >= 1920) scale = 1.15;
  else if (w >= 1366) scale = 1.05;
  document.documentElement.style.setProperty('--ui-scale', String(scale));
}

autoSetUiScale();
let _uiScaleTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(_uiScaleTimer);
  _uiScaleTimer = setTimeout(autoSetUiScale, 200);
});

function getLocationErrorMessage(error) {
  if (!navigator.geolocation) {
    return 'Location is not available in this browser.';
  }
  if (!window.isSecureContext) {
    return 'Location access requires HTTPS or localhost.';
  }
  if (error?.code === 1) {
    return 'Location permission was denied.';
  }
  if (error?.code === 2) {
    return 'Location could not be determined.';
  }
  if (error?.code === 3) {
    return 'Location lookup timed out.';
  }
  return 'Unable to get your location.';
}

function requestCurrentLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation || !window.isSecureContext) {
      reject(new Error(getLocationErrorMessage()));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (error) => reject(new Error(getLocationErrorMessage(error))),
      locationOptions
    );
  });
}

async function loadLocalWeather() {
  try {
    updateStatus('Finding your location...');
    airQualityEl.textContent = '--';
    nwsAlertsEl.textContent = '--';
    const location = await requestCurrentLocation();
    await fetchWeather(location.latitude, location.longitude);
  } catch (error) {
    console.error(error);
    updateStatus(error.message, true);
    airQualityEl.textContent = '--';
    nwsAlertsEl.textContent = 'Location permission is needed to load local alerts.';
  }
}

loadLocalWeather();

function isBusinessHours() {
  const now = new Date();
  const day = now.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const hour = now.getHours();
  return day >= 1 && day <= 5 && hour >= 8 && hour < 17;
}

setInterval(() => {
  if (isBusinessHours() && currentLocation) {
    fetchWeather(currentLocation.latitude, currentLocation.longitude);
  }
}, 15 * 60 * 1000); // 15 minutes
