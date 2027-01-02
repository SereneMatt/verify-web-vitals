import { Effect } from 'effect';
export const simulateUserActions = (context) => Effect.promise(async () => {
    const page = await context.newPage();
    await page.exposeFunction('verifyAct', async (action, selector, target) => {
        const actions = {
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
