# Generic graph worker (experimental, offline)

This is a generic **validated JSON graph** to indexed mesh worker, not a text
parser or model, and has no shape-category dispatch. Use the browser module
worker with the parent directory's exact paired scalar graph/dense-allocation
modules, or the Node worker adapter. No browser verification was attempted.

Protocol: begin {type,rev,graphJson,bounds:{min,max}} returns ready or explicit
error; graphJson <=32 KiB UTF-8, v3 limits on nodes/geometry, finite bounded box
must enclose graph. Request {type:"stage",rev,n:16}, then separately n:32.
Responses contain real typed buffers and a distinct detachment observation
after transfer. Completion means mesh produced, not visible on a renderer,
watertightness or semantic fidelity. Cancel {type:"cancel",rev} retires the
revision between requests; late old requests are stale. Worker synchronous
extraction cannot process a cancel during an in-flight stage: a host must
terminate the worker and disregard callbacks for immediate interruption.
Future unowned revision and busy revision are distinct. Original grids retain
known approximation limits (including coarse cactus gaps); no production use.

Run `node --test graph-worker.test.mjs` from this directory. Node worker
resource limits and test deadline bound this proof; browser hosts need their
own elapsed-time and memory caps and cancellation. Tests compare actual
transfers against the original v2+dense baseline on frozen data graphs, not
model output or rendered pixels.
