// Copy this file to `frontend/src/config.js` and set API_BASE_URL for your machine.
// `frontend/src/config.js` is gitignored so personal LAN IPs or staging URLs stay local.
// IMPORTANT: Do NOT include a trailing slash at the end of API_BASE_URL.

// Physical phone on the same Wi-Fi (run `ipconfig` on Windows and use your IPv4 Address):
export const API_BASE_URL = "http://192.168.1.10:8000";

// Other environments (uncomment one and comment out the line above):
// Android Studio Emulator (maps to host machine localhost):
// export const API_BASE_URL = "http://10.0.2.2:8000";

// iOS Simulator (macOS):
// export const API_BASE_URL = "http://localhost:8000";

// Deployed HTTPS backend (production / standalone EAS APK):
// export const API_BASE_URL = "https://api.cacaoguard.example.com";