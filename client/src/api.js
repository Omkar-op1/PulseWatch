import axios from "axios";

const baseURL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export const api = axios.create({
  baseURL,
  timeout: 10000
});

export const socketUrl = import.meta.env.VITE_SOCKET_URL || "http://localhost:5000";

export function getErrorMessage(error) {
  return error?.response?.data?.error || error?.message || "Something went wrong.";
}

export function getExportUrl(serviceId, format = "csv", range = "30d") {
  return `${baseURL}/services/${serviceId}/export?format=${encodeURIComponent(format)}&range=${encodeURIComponent(range)}`;
}
