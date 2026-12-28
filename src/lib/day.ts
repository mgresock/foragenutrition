export const userZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export function day(value: Date|string = new Date(), zone = userZone()): string {
  try {
    return new Intl.DateTimeFormat("sv-SE", {timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
  } catch {
    return new Date(value).toISOString().slice(0,10);
  }
}
export function shiftDay(date:string, n:number) {
  const d = new Date(date+"T12:00:00Z");
  d.setUTCDate(d.getUTCDate()+n);
  return day(d,"UTC");
}
