/** <input type="datetime-local"> in Việt Nam time, and back. */
export function toLocalInput(iso: string): string {
  return new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 16);
}
export function fromLocalInput(value: string): string {
  return new Date(`${value}:00+07:00`).toISOString();
}
