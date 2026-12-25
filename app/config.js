// Where the shop/admin pages find the backend API.
// "" = same origin (when server.mjs serves these pages, e.g. locally).
// On Zoho Slate, set it to your AppSail URL, e.g. "https://your-service.zohocatalyst.com"
// (no trailing slash). The backend must list this site in ALLOWED_ORIGIN.
window.APP_CONFIG = { apiBase: "https://test-arattai-mini-app-50049440552.development.catalystappsail.in" };
