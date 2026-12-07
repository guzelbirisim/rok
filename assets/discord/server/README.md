# Rok community server emojis and stickers: brand assets, not open source

The emojis (`emojis/`, 128x128) and stickers (`stickers/`, 320x320) for the official Rok Discord server show the Rok mascot and the Rok crew characters. They are **not** covered by the AGPL license of the code. All rights reserved. Forks must not use them; see [TRADEMARKS.md](../../../TRADEMARKS.md).

They are rendered from the app's own art: the Rok crew from `apps/web/src/assets/characters` (one full animation loop each, animated WebP emojis and APNG stickers) and the picture stickers from `apps/web/src/assets/stickers`. `apps/server/scripts/community/spec.json` lists them, and `setup.ts` uploads what the server is missing.
