## Errors

| Status | Body | When |
| --- | --- | --- |
| `400` | `{"ok":false,"error":"..."}` | Bad body or fields on `/settings`, `/settings/wifi`, `/test/servo` or `/setup/*`, bad `/anim` or `/play` params, or a bad `/play` voice cue chunk (see tables above) |
| `401` | `{"ok":false,"error":"unauthorized"}` | Access token configured and `Authorization: Bearer` missing or wrong |
| `404` | `{"ok":false,"error":"not found"}` | Unknown path |
| `415` | `{"ok":false,"error":"..."}` | `/play` body is not a supported WAV |
| `405` | `{"ok":false,"error":"method not allowed"}` | Wrong method on any known path, web panel pages included |

Test routes are **POST**. GET/prefetch would move hardware. `/anim` allows **GET** (read) and **POST** (set). `/auth` is **GET** only and always public.

