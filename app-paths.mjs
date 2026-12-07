import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const APP_ROOT = fileURLToPath(new URL("./", import.meta.url));
export const SITE_ROOT = process.env.MULTICAM_SITE_ROOT
  ? resolve(process.env.MULTICAM_SITE_ROOT)
  : join(APP_ROOT, "site");
export const CATALOG_PATH = join(APP_ROOT, "data", "multicam-site-catalog.json");
export const PUBLIC_SITE_URL = "https://yixumochi.github.io/multicam-assembly/";

function isRelativeAssetPath(relativePath) {
  return typeof relativePath === "string" && !/[\\:\u0000-\u001f\u007f]/.test(relativePath)
    && relativePath.split("/").every((part) => part && part !== "." && part !== "..");
}

export function publicSiteFiles(catalog) {
  if (catalog.website !== PUBLIC_SITE_URL) return new Set();
  return new Set((catalog.public_files || []).map((file) => file.path).filter(isRelativeAssetPath));
}

export function siteAssetExists(siteRoot, relativePath, published) {
  return isRelativeAssetPath(relativePath)
    && (published.has(relativePath) || existsSync(join(siteRoot, relativePath)));
}

export function publicAssetUrl(relativePath, search, published) {
  if (!published.has(relativePath)) return null;
  const location = new URL(relativePath.split("/").map(encodeURIComponent).join("/"), PUBLIC_SITE_URL);
  location.search = search;
  return location.href;
}
