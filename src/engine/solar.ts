export type Site = { latitude: number; longitude: number; timeZone: string; northYawDeg: number };
export type SolarPosition = { altitudeDeg: number; azimuthDeg: number; direction: [number, number, number] };
const rad = Math.PI / 180;
const dayMs = 86400000;
const wrap = (n: number, period = 360) => ((n % period) + period) % period;
const clamp = (n: number) => Math.max(-1, Math.min(1, n));
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(zone: string) {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    formatters.set(zone, f);
  }
  return f;
}
export function validateSite(raw: unknown): Site {
  if (!raw || typeof raw !== 'object') throw Error('Invalid solar site');
  const s = raw as Site;
  if (!Number.isFinite(s.latitude) || Math.abs(s.latitude) > 90 || !Number.isFinite(s.longitude) || Math.abs(s.longitude) > 180 || !Number.isFinite(s.northYawDeg) || Math.abs(s.northYawDeg) > 360 || typeof s.timeZone !== 'string') throw Error('Invalid solar site');
  formatter(s.timeZone);
  return s;
}
function dateParts(date: string): [number, number, number] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Invalid solar date');
  const [y,m,d] = date.split('-').map(Number);
  const check = new Date(Date.UTC(y,m-1,d));
  if (y < 1900 || y > 2100 || check.getUTCFullYear() !== y || check.getUTCMonth() !== m-1 || check.getUTCDate() !== d) throw Error('Invalid solar date');
  return [y,m,d];
}
export function isSolarDate(value: string): boolean { try { dateParts(value); return true; } catch { return false; } }
function localClock(utc: number, zone: string): number {
  const parts = Object.fromEntries(formatter(zone).formatToParts(utc).map(p => [p.type, p.value]));
  return Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute,+parts.second);
}
/** Resolve local civil time, selecting the earlier occurrence of a repeated hour and advancing across DST gaps. */
export function civilToUtc(date: string, hour: number, zone: string): number {
  const [y,m,d] = dateParts(date);
  if (!Number.isFinite(hour) || hour < 0 || hour >= 24) throw Error('Invalid solar hour');
  return resolveCivil(Date.UTC(y,m-1,d) + Math.round(hour*3600)*1000,zone);
}
function resolveCivil(civil: number, zone: string): number {
  const offsets = new Set([-dayMs,0,dayMs].map(delta => { const t=civil+delta; return localClock(t,zone)-t; }));
  const candidates = [...offsets].map(offset => civil-offset).sort((a,b)=>a-b);
  const exact = candidates.find(t => localClock(t,zone) === civil);
  if (exact !== undefined) return exact;
  const later = candidates.map(t=>({t,delta:localClock(t,zone)-civil})).filter(c=>c.delta>=0).sort((a,b)=>a.delta-b.delta||a.t-b.t)[0];
  if (!later) throw Error('Unable to resolve local time');
  return later.t;
}
/** Approximate geometric solar position using Julian-century solar longitude, declination and equation of time. No terrain or refraction. */
export function solarPosition(utcMs: number, site: Site): SolarPosition {
  if (!Number.isFinite(utcMs)) throw Error('Invalid UTC instant');
  const t = (utcMs/dayMs + 2440587.5 - 2451545)/36525;
  const l = wrap(280.46646 + t*(36000.76983 + .0003032*t))*rad;
  const m = wrap(357.52911 + t*(35999.05029 - .0001537*t))*rad;
  const e = .016708634 - t*(.000042037 + .0000001267*t);
  const c = ((1.914602-t*(.004817+.000014*t))*Math.sin(m)+(.019993-.000101*t)*Math.sin(2*m)+.000289*Math.sin(3*m))*rad;
  const omega = (125.04-1934.136*t)*rad;
  const lambda = l+c-(.00569+.00478*Math.sin(omega))*rad;
  const epsilon = (23+(26+(21.448-t*(46.815+t*(.00059-t*.001813)))/60)/60+.00256*Math.cos(omega))*rad;
  const decl = Math.asin(Math.sin(epsilon)*Math.sin(lambda));
  const y = Math.tan(epsilon/2)**2;
  const eq = 4/rad*(y*Math.sin(2*l)-2*e*Math.sin(m)+4*e*y*Math.sin(m)*Math.cos(2*l)-.5*y*y*Math.sin(4*l)-1.25*e*e*Math.sin(2*m));
  const minutes = wrap(utcMs/dayMs,1)*1440;
  const ha = (wrap(minutes+eq+4*site.longitude,1440)/4-180)*rad;
  const lat = site.latitude*rad;
  const east = -Math.cos(decl)*Math.sin(ha);
  const north = Math.cos(lat)*Math.sin(decl)-Math.sin(lat)*Math.cos(decl)*Math.cos(ha);
  const up = clamp(Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.cos(ha));
  const azimuthDeg = wrap(Math.atan2(east,north)/rad);
  const angle = site.northYawDeg*rad;
  return { altitudeDeg: Math.asin(up)/rad, azimuthDeg, direction: [east*Math.cos(angle)+north*Math.sin(angle),up,east*Math.sin(angle)-north*Math.cos(angle)] };
}
export function sunAt(date: string,hour: number,site: Site): SolarPosition { return solarPosition(civilToUtc(date,hour,site.timeZone),site); }
/** Last descending geometric horizon crossing in the actual local civil day, rounded to the UI quarter-hour. */
export function sunsetHour(date: string, site: Site): number | null {
  const [y,m,d] = dateParts(date);
  const civil = Date.UTC(y,m-1,d);
  const start = resolveCivil(civil,site.timeZone);
  const end = resolveCivil(civil+dayMs,site.timeZone)-1000;
  if(end<=start)return null;
  const step = 5*60*1000;
  const altitude = (t: number) => solarPosition(t,site).altitudeDeg;
  let previous = start, previousAltitude = altitude(start), result: number|null = null;
  while(previous<end){
    const t=Math.min(previous+step,end), alt=altitude(t);
    if(previousAltitude>=0&&alt<0){
      let lo=previous,hi=t;
      while(hi-lo>1000){const mid=Math.floor((lo+hi)/2000)*1000;if(altitude(mid)>=0)lo=mid;else hi=mid;}
      const hour=(localClock(lo,site.timeZone)-civil)/3600000;
      if(hour>=0&&hour<24)result=Math.min(23.75,Math.round(hour*4)/4);
    }
    previous=t;previousAltitude=alt;
  }
  return result;
}
