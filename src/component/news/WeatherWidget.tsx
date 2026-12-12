import {useState, useEffect} from "react";
import "./WeatherWidget.css";

interface WeatherData {
    city: string;
    cities: string[];
    current: {
        temperature: number;
        humidity: number;
        windSpeed: number;
        weatherCode: number;
    };
    daily: {
        date: string;
        maxTemp: number;
        minTemp: number;
        weatherCode: number;
    }[];
}
const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "");
function getWeatherInfo(code: number): { label: string; icon: string; color: string } {
    if (code === 0) return { label: "Trời quang", icon: "fa-sun", color: "#f59e0b" };
    if (code <= 3) return { label: "Có mây", icon: "fa-cloud-sun", color: "#f59e0b" };
    if (code <= 48) return { label: "Sương mù", icon: "fa-smog", color: "#6b7280" };
    if (code <= 67) return { label: "Có mưa", icon: "fa-cloud-rain", color: "#3b82f6" };
    if (code <= 82) return { label: "Mưa rào", icon: "fa-cloud-showers-heavy", color: "#2563eb" };
    return { label: "Dông bão", icon: "fa-cloud-bolt", color: "#7c3aed" };
}
function WeatherWidget() {
    const [selectedCity, setSelectedCity] = useState<string>("TP. Hồ Chí Minh");
    const [cities, setCities] = useState<string[]>(["TP. Hồ Chí Minh","Hà Nội","Đà Nẵng","Huế","Cần Thơ","Hải Phòng"]);
    const [weather, setWeather] = useState<WeatherData|null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    useEffect(() =>{
        const controller = new AbortController();
        setLoading(true);
        fetch(`${API_URL}/api/weather?city=${encodeURIComponent(selectedCity)}`, {
            signal: controller.signal,
        }).then((response) => {
            if (!response.ok) throw new Error("Lỗi tải thời tiết");
            return response.json();
        }).then((data: WeatherData) => {
            setWeather(data);
            if (Array.isArray(data.cities) && data.cities.length >0) {
                setCities(data.cities);
            }
            setLoading(false);
        }).catch((error) => {
            if (error.name !== "AbortError") setLoading(false);
        });
        return () => controller.abort();
    }, [selectedCity]);
    const formatDay = (dateStr: string) => {
        const date = new Date(dateStr);
        const days = ["CN", "Th 2", "Th 3", "Th 4", "Th 5", "Th 6", "Th 7"];
        return `${days[date.getDay()]}, ${date.getDay()}/${date.getMonth()+1}`;
    }
    const currentInfo = weather ? getWeatherInfo(weather.current.weatherCode) : null;
    return (
        <aside className="gdtd-weather-widget">
            <div className="weather-header">
                <span className="weather-title">
                    <i className="fa-solid fa-cloud-sun-rain me-1"></i>
                    THỜI TIẾT
                </span>
                <select className="form-select form-select-sm weather-city-select" value={selectedCity} onChange={(e) => setSelectedCity(e.target.value)}>
                    {cities.map(city => (
                        <option key={city} value={city}>
                            {city}
                        </option>
                    ))}
                </select>
            </div>
            {loading || !weather || !currentInfo ? (
                <div className="text-center text-muted py-4 small">
                    <span className="spinner-border spinner-border-sm me-2"></span>
                    Đang tải thời tiết...
                </div>
            ) : (
                <div className="weather-body">
                    <div className="weather-main">
                        <div className="weather-temp-box">
                            <i className={`fa-solid ${currentInfo.icon} weather-main-icon`} style={{color: currentInfo.color}}></i>
                            <span className="weather-temp">{weather.current.temperature}°C</span>
                        </div>
                        <div className="weather-desc">{currentInfo.label}</div>
                    </div>
                    <div className="weather-metrics">
                        <span>
                            <i className="fa-solid fa-droplet text-primary me-1"></i>
                            Độ ẩm: <strong>{weather.current.humidity}%</strong>
                        </span>
                        <span>
                            <i className="fa-solid fa-droplet text-secondary me-1"></i>
                            Độ ẩm: <strong>{weather.current.windSpeed} km/h</strong>
                        </span>
                    </div>
                    <div className="weather-forecast">
                        {weather.daily.map((day) =>{
                            const info = getWeatherInfo(day.weatherCode);
                            return (
                                <div key={day.date} className="forecast-row">
                                    <span className="forecast-day">{formatDay(day.date)}</span>
                                    <i className={`fa-solid ${info.icon}`} style={{color:info.color}} title={info.label}></i>
                                    <span className="forecast-temp">
                                        {day.minTemp}° - <strong>{day.maxTemp}°</strong>
                                    </span>
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}
        </aside>
    )
}
export default WeatherWidget;