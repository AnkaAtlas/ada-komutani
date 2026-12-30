import { createLink } from './link.js';

const link = createLink((m) => postMessage(m));
onmessage = (e) => link.handle(e.data);
