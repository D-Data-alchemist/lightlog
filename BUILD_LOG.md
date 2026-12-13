# Build log: LightLog

Real problems, in the order they happened.

1. **Two homes on the demo street could cancel themselves out.** Found while reading `lib/street.ts` before its first run. A home checks in at the top of a minute. If you cut the power in that same minute, the home would report "on" and "off" with the same timestamp, and the engine ignores a device that says both at once. *Fix:* a button press happens one second after the check-in.
2. **A batch with `null` in it crashed the API.** The first API test run sent `[valid, null]` and got a TypeError instead of a 400. The check read `o.state` without first checking that `o` was an object. In the real route this would have been a 503 with a misleading "database not available" message. *Fix:* every check now copes with a missing item, and the test stays.
3. **The 500-random-logs test timed out** while five builds shared four cores. It took 8.9 seconds against a 5-second limit. *Fix:* gave it 60 seconds.
