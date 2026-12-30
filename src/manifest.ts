/** No permissions, no host access, no background script and no content script. */
export const manifest = (version: string): chrome.runtime.ManifestV3 => ({
  manifest_version: 3,
  name: "Browser State Diff",
  version,
  description: "Compare snapshots of a site's browser storage to test storage migrations.",
  devtools_page: "devtools.html",
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  minimum_chrome_version: "120",
  content_security_policy: {
    extension_pages:
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'",
  },
});
