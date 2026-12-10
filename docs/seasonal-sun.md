# Seasonal solar positioning

The optional manifest `site` defines latitude, longitude, IANA time zone and northYawDeg. World north is -Z at zero; positive northYawDeg rotates north toward +X. Local civil time uses the site's timezone, selecting the earlier repeated hour in autumn and advancing through spring gaps. Solar direction is computed from approximate Julian-century solar geometry. The date selector and sunset preset use that calculation; sky, direct light, shadows and reflection invalidation follow it. Properties without a site retain the prior illustrative arc.

The public demonstration uses approximate city-level Seattle coordinates and illustrative orientation, not a real property. The default date is June 21, 2026 for a deterministic baseline. Sunset is a geometric horizon crossing rounded to a quarter hour, not an observed sunset; terrain, atmospheric refraction, buildings, weather, and photographic alignment are not modeled by this calculation. Near-polar crossings at the end of the day may not be found. Site survey and real-device visual validation remain required.

Local verification: four solar unit tests and strict standalone TypeScript compilation passed on Node 22.16.0 before the integration commit. Full renderer build, browser tests, and release are pending a network-enabled local checkout. No GitHub Actions or Vercel build should be triggered.
