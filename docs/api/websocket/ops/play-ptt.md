## Play cut off by push-to-talk

A press during `POST /play` stops the speaker immediately. The play response is **409** `{"ok":false,"error":"preempted"}`. A press during a `/play` socket clip sends `{"ok":false,"error":"preempted"}` on that socket. The cut clip does not resume. A new play while the button is held is **503** `busy` on HTTP, or `{"ok":false,"error":"busy"}` on the socket. `GET /health` still answers once an HTTP play handler has returned, and it answers during a socket clip without waiting for the clip to end.
