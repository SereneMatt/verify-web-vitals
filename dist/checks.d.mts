import type { Results } from './types.mjs';
export type * from './types.mjs';
export interface Evaluation {
    readonly pass: boolean | null | undefined;
    readonly detail?: string;
}
export interface LayoutShift {
    readonly value: number;
    readonly startTime: number;
    readonly hadRecentInput: boolean;
    readonly sources: readonly {
        readonly selector: string;
        readonly node: Node | null;
    }[];
}
export type Action = 'click' | 'hover' | 'drag' | 'press';
export interface Verify {
    readonly width: number;
    ok(pass: boolean | null | undefined): string;
    sleep(ms: number): Promise<void>;
    pause(ms: number): Promise<void>;
    step(text: string): void;
    record(key: string, pass: boolean | null | undefined): void;
    log(text: string | undefined, pass: boolean | null | undefined, key?: string): void;
    check(label: string, evaluate: () => Evaluation): void;
    onLoad(key: string, evaluate: () => Evaluation): void;
    settle(): Promise<void>;
    logSettled(key: string, evaluate: () => Evaluation): Promise<boolean | null | undefined>;
    act(action: Action, selector: string, target?: string): Promise<void>;
    timing(name: string, ms: number): void;
    hide(selector: string): void;
    color(element: Element): string;
    background(element: Element): string;
    contrast(foreground: string, background: string): number;
    firstFullyVisible(scroller: Element): number;
    table(): string;
    summary(text: string): void;
    layoutShifts(root?: Node | null): LayoutShift[];
    shifts(root: Node): PerformanceEntry[];
    focus(element: HTMLElement): void;
    run(): Promise<Results>;
}
export type Checks = (verify: Verify) => void | ((verify: Verify) => Promise<void>);
