import { test as authenticated, expect, maximizeMxWindow } from "../../dst/base-store/mx.auth.fixture";
import stock from "./mxQstStock.cjs";

export const test = authenticated.extend({
  mxConfig: async ({ mxConfig }, use, testInfo) => {
    await use(stock.withMxQstStock(mxConfig, testInfo.title));
  },
});

export { expect, maximizeMxWindow };
