declare module "puppeteer-extra" {
  import type { PuppeteerNode } from "puppeteer";

  interface PuppeteerExtra extends PuppeteerNode {
    use(plugin: unknown): PuppeteerExtra;
  }

  const puppeteerExtra: PuppeteerExtra;
  export default puppeteerExtra;
  export function addExtra(
    puppeteer: PuppeteerNode,
  ): PuppeteerExtra;
}

declare module "puppeteer-extra-plugin-stealth" {
  const StealthPlugin: () => unknown;
  export default StealthPlugin;
}
