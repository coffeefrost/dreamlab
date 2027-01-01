# Dreamlab

Describe a scene in the bottom bar and press Enter. The opening aircraft is compiled from the editable example in `src/engine/studio.ts`. Click the checks beside Generate to see what matched. Click the prompt in the review to reuse it.

## Play

- **New scene** replaces the local scene. **Add object** finds space among existing objects. **Edit selected** changes an object in place. Try “make it crimson”.
- Drag to orbit, scroll to zoom and select a mesh to inspect it. The left toolbar includes transforms, framing, undo and redo. Open the inspector for scripting and world rules.
- **Play** drives the selected vehicle or enters first person. Use WASD to move, Shift to boost, E to leave a vehicle and Escape to return. Flight and riding currently use ground vehicle physics.
- Local changes save in browser storage. Room links opt into multiplayer. Joining a room loads its shared scene. Reload without the room query to return to the local workspace.

## Run from source

Tested with Bun 1.5 and Node 24. Use a new checkout of this branch.

```sh
bun install --frozen-lockfile
HOST=127.0.0.1 bun run dev
```

Open [Dreamlab locally](http://127.0.0.1:3000). For a production build use `bun run build` then `NODE_ENV=production HOST=127.0.0.1 bun run start`. Validate with `bun run lint` and `node --import tsx --test --test-concurrency=1 src/*/*.test.ts`.

## Generation and review

Local compilation combines a finite family of procedural geometry builders, material and part edits, spatial layout, geometry-derived mounts and paired vehicle rigs. Try “a chair with four wheels and two blue flags”, “two blue cars left of a red dragon at sunset” or “a tower with eyes and arms riding a bike”. Supported relations are limited. Unsupported words are reported, and an unsupported subject can leave the current scene unchanged.

For open-ended synthesis, configure a server-only `GEMINI_API_KEY` and optionally `GEMINI_MODEL` in a private .env file, then restart. The generator switch appears when the server reports a key. Selecting Gemini sends the prompt and, on edits, a serialized assembly to the provider. The server streams geometry instructions and the client commits the completed object. This requires provider access and can incur costs. The connected model was not exercised in this session.

The review compares prompt terms to part IDs, materials, dimensions, positions and physics. A separate depth pass checks visible objects and frame clipping. Neither proves human-level visual resemblance. The displayed assembly time excludes first presentation and the review pass. The software renderer can take several seconds to display new geometry.

Environment photography and material credits are in [public/environment/CREDITS.md](public/environment/CREDITS.md).
