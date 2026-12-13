/** Who this phone is. No names or numbers, only random values made here. */
const hex = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

function remembered(name: string, make: () => string): string {
  const saved = localStorage.getItem(name);
  if (saved) return saved;
  const made = make();
  localStorage.setItem(name, made);
  return made;
}

export const deviceId = () => remembered("lightlog-device", () => `phone-${hex(4)}`);
export const homeKey = () => remembered("lightlog-home", () => hex(32));
export const isHomeKey = (key: string) => /^[a-f0-9]{64}$/.test(key);
export const setHomeKey = (key: string) => localStorage.setItem("lightlog-home", key);
