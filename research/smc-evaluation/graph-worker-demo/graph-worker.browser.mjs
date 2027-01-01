import {createGraphSession} from './graph-worker.core.mjs';
const handle=createGraphSession((packet,transfer=[])=>self.postMessage(packet,transfer));
self.onmessage=e=>handle(e.data);
