import {parentPort} from 'node:worker_threads';
import {createGraphSession} from './graph-worker.core.mjs';
const handle=createGraphSession((packet,transfer=[])=>parentPort.postMessage(packet,transfer));
parentPort.on('message',handle);
