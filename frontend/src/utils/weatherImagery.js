import clearDayImg from '../assets/weather/clear-day.jpg';
import clearNightImg from '../assets/weather/clear-night.jpg';
import fogImg from '../assets/weather/fog.jpg';
import overcastImg from '../assets/weather/overcast.jpg';
import partlyCloudyImg from '../assets/weather/partly-cloudy.jpg';
import rainImg from '../assets/weather/rain.jpg';
import snowImg from '../assets/weather/snow.jpg';
import thunderstormImg from '../assets/weather/thunderstorm.jpg';

/**
 * Resolve a local, condition-appropriate decorative weather photograph for a WMO code.
 * Returns null for unknown codes so callers render a neutral atmospheric gradient fallback.
 */
export function getWeatherPhoto(weatherCode, isDay = true) {
  if (weatherCode === null || weatherCode === undefined || Number.isNaN(Number(weatherCode))) {
    return null;
  }
  const code = Number(weatherCode);

  if (code === 0 || code === 1) {
    return isDay === false ? clearNightImg : clearDayImg;
  }
  if (code === 2) {
    return isDay === false ? clearNightImg : partlyCloudyImg;
  }
  if (code === 3) {
    return overcastImg;
  }
  if (code === 45 || code === 48) {
    return fogImg;
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return rainImg;
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return snowImg;
  }
  if (code >= 95) {
    return thunderstormImg;
  }

  return null;
}
