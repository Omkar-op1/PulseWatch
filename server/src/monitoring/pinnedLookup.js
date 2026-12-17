import { isIP } from "node:net";

export function createPinnedLookup(address) {
  const record = { address, family: isIP(address) };

  return (_hostname, options, callback) => {
    if (options?.all) {
      callback(null, [record]);
    } else {
      callback(null, record.address, record.family);
    }
  };
}
