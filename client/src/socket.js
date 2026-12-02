import { io } from "socket.io-client";

const SOCKET_URL =
  import.meta.env.MODE === "development"
    ? "http://localhost:5000"
    : (import.meta.env.VITE_API_URL || "https://taskpilot-server.onrender.com")
      .replace(/\/+$/, '')
      .replace(/\/api$/i, '');

export const socket = io(SOCKET_URL, {
  transports: ["websocket"],
  withCredentials: true,
  reconnection: true,
  auth: (callback) => {
    try {
      const userInfo = JSON.parse(localStorage.getItem('userInfo') || '{}');
      callback(userInfo.token ? { token: userInfo.token } : {});
    } catch {
      callback({});
    }
  },
});
