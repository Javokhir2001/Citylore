import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// Byte-for-byte approved brand masters; update deliberately when the design changes.
const approvedAssets = {
  "brand/mark.svg": "4dc910440e18475707e1fd5c6ff1abfd100bdfce0e6b79ac0748b6409d98aa72",
  "brand/app-icon.svg": "aca2dc12747fda4e513fb5d2305fe7257825f8fadb37aca683e3f16a1dd4d687",
  "icons.svg": "03f825e247beb8aa681afbfe1008b7669cfcd846b7a82b3bdd1772f2e784ae54",
  "illustrations/houses.svg": "c35c41b57743f1742df5cccd00ae320cfc121a9e19ac033951d1027c2371470a"
};

for (const [path, expected] of Object.entries(approvedAssets)) {
  test(`approved Quiet asset is shipped unchanged: ${path}`, async () => {
    const url = new URL('../../public/' + path, import.meta.url);
    assert.ok(existsSync(url), 'The approved asset must be shipped by the app');
    const bytes = await readFile(url);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
  });
}
