import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const m = require("./qq-target-normalize.cjs");
export const canonicalize = m.canonicalize;
export const parse = m.parse;
export const deliveryTo = m.deliveryTo;
export const resolveQqSendTo = m.resolveQqSendTo;
export const publicSessionDelivery = m.publicSessionDelivery;
