# Self-Hosting the Audio Files

By default, importing individual sounds from `react-native-button-sounds/sounds/<name>` instructs Metro to bundle only those `.m4a` clips directly into your app binary (~70–90 KB per sound). That’s ideal for most apps because playback works completely offline with zero network delay.

However, you may prefer to host the `.m4a` clips on your own CDN or static server instead of bundling them into your app:

1. **Dynamic sound pickers with minimal binary size:** Let users pick from all 55 sounds (~3.74 MB total) on demand without shipping every `.m4a` clip in your native binary.
2. **Over-the-air audio tweaks:** Update or replace `.m4a` clip files on your server without publishing a new app build.
3. **Asset hosting policy:** Serve downloadable media exclusively from your own domain or infrastructure.

This guide shows how to copy the pre-sliced `.m4a` folders and configure `react-native-button-sounds` to load them from your URL.

## Copying the `.m4a` clip folders

`react-native-button-sounds` includes a CLI command to copy the pre-sliced `.m4a` clip directories out of `node_modules`:

```bash
npx react-native-button-sounds copy <directory> [sound-names...]
```

To copy all 55 sound packs (**652 `.m4a` clips**):

```bash
npx react-native-button-sounds copy ./assets/sounds
```

Or pass specific sound names to copy only the packs you want to host:

```bash
npx react-native-button-sounds copy ./assets/sounds uhk-soft ps5-clicky
```

The CLI creates one subdirectory per sound inside `<directory>`, containing its pre-sliced press and release `.m4a` files:

```text
assets/sounds/
├── uhk-soft/
│   ├── down1.m4a
│   ├── down2.m4a
│   ├── ...
│   └── up6.m4a
└── ps5-clicky/
    ├── down1.m4a
    └── ...
```

Upload the contents of `<directory>` to your CDN or static file host, preserving each `<name>/<sampleId>.m4a` subfolder.

> [!NOTE]
> `react-native-button-sounds copy` only copies regular `.m4a` files and exits with an error without overwriting if any destination clip file or colliding path already exists. To refresh copied clips, remove the existing files first or copy into a new directory.

## Pointing the library to your host (`setPath`)

Call `setPath(baseUrl)` once early in your app startup, then pass built-in sound names as strings (for example `'uhk-soft'`) instead of importing modules from `react-native-button-sounds/sounds/*`:

```tsx
import { Pressable, Text } from 'react-native';
import { setPath, useButtonSounds } from 'react-native-button-sounds';

setPath('https://cdn.example.com/sounds');

export function RemoteSoundButton({ onPress }: { onPress: () => void }) {
  // Pass the SoundName string `'uhk-soft'` (not an imported SoundPack)
  // so Metro does not bundle local `.m4a` assets into the app binary.
  const soundProps = useButtonSounds('uhk-soft');

  return (
    <Pressable onPress={onPress} {...soundProps}>
      <Text>Press me</Text>
    </Pressable>
  );
}
```

You can also inspect the currently configured base URL at any time with `getPath()`.

### How URLs are resolved (`resolveClipUrl`)

When a built-in `SoundName` string is not locally registered via `registerSound()` / `registerSounds()` and `setPath(baseUrl)` is set, `react-native-button-sounds` looks up that sound’s sample IDs in `SPRITE_DATA` and builds clip URLs using `resolveClipUrl(name, sampleId, baseUrl)`:

```ts
import { CLIP_FORMAT, resolveClipUrl } from 'react-native-button-sounds';

CLIP_FORMAT; // 'm4a'
resolveClipUrl('uhk-soft', 'down1', 'https://cdn.example.com/sounds');
// => 'https://cdn.example.com/sounds/uhk-soft/down1.m4a'
```

Trailing slashes on `baseUrl` are normalized automatically.

> [!NOTE]
> **Avoid importing `react-native-button-sounds/sounds` when self-hosting:**
> Direct `SoundPack` objects and locally registered sounds (`registerSound` / `registerSounds` / `registerAllSounds`) always take precedence over `setPath()` and cause Metro to bundle those local `.m4a` clips. Keep using string `SoundName` values (e.g., `'uhk-soft'`, or iterate over `SOUND_NAMES`) when relying on remote hosting.

### Creating a thin wrapper

To guarantee `setPath()` runs before any component calls `useButtonSounds()`, `useImperativeButtonSounds()`, `load()`, or `press()`, wrap the configuration in a single module in your app:

```ts
// src/lib/button-sounds.ts
import { setPath } from 'react-native-button-sounds';

setPath('https://cdn.example.com/sounds');

export * from 'react-native-button-sounds';
```

Then import from your wrapper across the rest of your app:

```tsx
import { useButtonSounds } from '../lib/button-sounds';
```

### Mobile networking tips

- **Use HTTPS URLs:** Both iOS (App Transport Security) and Android block plain `http://` requests in release builds by default.
- **Preload before interaction:** Keep `preload: true` (the default in `useButtonSounds` and `useImperativeButtonSounds`) or call `load('uhk-soft')` ahead of time so `expo-audio` downloads and prepares the remote clips before the user taps.
- **Per-sound custom URLs:** `setPath()` uses one shared base URL for all unregistered `SoundName` strings. If you need different URLs for specific sounds or custom `.m4a` filenames, create and pass (or register) your own `SoundPack` object with `{ uri: 'https://...' }` sources instead:

  ```ts
  import { registerSound } from 'react-native-button-sounds';

  registerSound({
    name: 'uhk-soft',
    press: [{ uri: 'https://assets.example.com/custom/press-1.m4a' }],
    release: [{ uri: 'https://assets.example.com/custom/release-1.m4a' }],
  });
  ```
