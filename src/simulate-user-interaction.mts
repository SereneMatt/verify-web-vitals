import { Effect } from 'effect';
import type { BrowserContext } from 'playwright-core';

export const simulateUserActions = (context: BrowserContext) =>
  Effect.promise(async () => {
    const page = await context.newPage();
    await page.exposeFunction('verifyAct', async (action: string, selector: string, target: string) => {
      const actions: Record<string, () => Promise<void>> = {
        click: () => page.click(selector),
        hover: () => page.hover(selector),
        drag: () => page.dragAndDrop(selector, target),
        press: () => page.keyboard.press(selector)
      };
      const act = actions[action];
      if (!act) {
        throw new Error(`verify.act: unknown action "${action}"`);
      }
      await act();
    });
    return page;
  });
