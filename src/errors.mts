import { Schema } from 'effect';

export class InvalidOptions extends Schema.TaggedError<InvalidOptions>()('InvalidOptions', {
  message: Schema.String
}) {}

export class ChecksNotFound extends Schema.TaggedError<ChecksNotFound>()('ChecksNotFound', {
  message: Schema.String
}) {}

export class DependencyMissing extends Schema.TaggedError<DependencyMissing>()('DependencyMissing', {
  message: Schema.String
}) {}

export class ChromiumLaunchFailed extends Schema.TaggedError<ChromiumLaunchFailed>()('ChromiumLaunchFailed', {
  message: Schema.String
}) {}

export type RunnerFailure = InvalidOptions | ChecksNotFound | DependencyMissing | ChromiumLaunchFailed;

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
