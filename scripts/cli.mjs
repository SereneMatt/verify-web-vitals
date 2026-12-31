import * as NodeRuntime from '@effect/platform-node/NodeRuntime';
import * as NodeServices from '@effect/platform-node/NodeServices';
import { Console, Effect, Exit, Runtime } from 'effect';
import { message } from './journey.mjs';
export const runCli = (program) => program.pipe(Effect.catch((error) => Console.error(error.message).pipe(Effect.as(2))), Effect.catchDefect((defect) => Console.error(`Runner failed: ${message(defect)}`).pipe(Effect.as(2))), Effect.provide(NodeServices.layer), NodeRuntime.runMain({
    disableErrorReporting: true,
    teardown: (exit, onExit) => Exit.isSuccess(exit) && typeof exit.value === 'number'
        ? onExit(exit.value)
        : Runtime.defaultTeardown(exit, onExit)
}));
