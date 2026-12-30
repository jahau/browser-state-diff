import { expect, test } from "vitest";
import { manifest } from "../../src/manifest.ts";

test("the extension asks for no access at all", () => {
  const keys = Object.keys(manifest("0.1.0"));
  for (const key of ["permissions", "optional_permissions", "host_permissions", "optional_host_permissions", "background", "content_scripts", "externally_connectable", "web_accessible_resources"]) {
    expect(keys).not.toContain(key);
  }
  expect(manifest("0.1.0").content_security_policy?.extension_pages).toContain("connect-src 'none'");
});
