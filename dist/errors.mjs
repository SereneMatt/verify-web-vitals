import { Schema } from 'effect';
export class InvalidOptions extends Schema.TaggedError()('InvalidOptions', {
    message: Schema.String
}) {
}
export class ChecksNotFound extends Schema.TaggedError()('ChecksNotFound', {
    message: Schema.String
}) {
}
export class DependencyMissing extends Schema.TaggedError()('DependencyMissing', {
    message: Schema.String
}) {
}
export class ChromiumLaunchFailed extends Schema.TaggedError()('ChromiumLaunchFailed', {
    message: Schema.String
}) {
}
export const message = (error) => (error instanceof Error ? error.message : String(error));
