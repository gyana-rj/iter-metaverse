# Build rules

Every step follows these.

- The server decides everything that matters; clients only ask and draw.
- Reuse existing systems and style. No new libraries without asking the owner.
- New Blender models come from Python scripts in `assets/blender/` and export to `.glb`. Original designs only, not copies from other games.
- Everything must work on phones and on High, Balanced and Low. Report the cost in draw calls, triangles and download size.
- Add tests, take screenshots, commit each step. Do not merge or deploy.
- `.env` and `.env.*` stay in `.gitignore`. Only `.env.example`, which holds names and no values, is committed.
