import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from 'lucide-react';
import { getWeatherPresentation } from '../utils/weather';

const ICON_MAP = {
  sun: Sun,
  moon: Moon,
  'partly-cloudy': CloudSun,
  cloud: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  thunder: CloudLightning,
};

export default function WeatherIcon({
  weatherCode,
  isDay = true,
  className = 'h-6 w-6',
  label,
}) {
  const { iconKey } = getWeatherPresentation(weatherCode, isDay);
  const IconComponent = ICON_MAP[iconKey] || CloudSun;
  return <IconComponent className={className} aria-hidden={!label} aria-label={label} />;
}
