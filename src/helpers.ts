import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

import { ConsoleLogger, type DefaultLogger } from "@hunteroi/advanced-logger";

const console = new ConsoleLogger();

export async function readFilesFrom<T>(
    directory: string,
    callback: (name: string, props: T) => void,
    logger: DefaultLogger = console,
    allowedRoot: string = directory,
): Promise<void> {
    try {
        const resolvedRoot = path.resolve(allowedRoot);
        const resolvedDirectory = path.resolve(directory);
        const relativeDirectory = path.relative(resolvedRoot, resolvedDirectory);
        if (
            relativeDirectory === ".." ||
            relativeDirectory.startsWith(`..${path.sep}`) ||
            path.isAbsolute(relativeDirectory)
        ) {
            throw new Error(
                `Le répertoire ${resolvedDirectory} est en dehors de la racine autorisée ${resolvedRoot}`,
            );
        }

        logger.debug(`Lecture du répertoire ${resolvedDirectory}`);

        const files = await fsp.readdir(resolvedDirectory, {
            withFileTypes: true,
        });
        for (const file of files) {
            const filePath = path.join(resolvedDirectory, file.name);

            if (file.isDirectory()) {
                await readFilesFrom(filePath, callback, logger, resolvedRoot);
                continue;
            }

            if (!file.isFile() || !file.name.endsWith(".ts")) continue;

            logger.debug(`Lecture du fichier ${filePath}`);

            const props = await import(pathToFileURL(filePath).href);
            callback(path.parse(file.name).name, props.default as T);
        }
    } catch (err) {
        logger.error(getErrorMessage(err));
    }
}

// biome-ignore lint/suspicious/noExplicitAny: evaluated code is of type "any"
export function clean(text: any): string {
    if (typeof text === "string") {
        return text.replace(/@/g, "@​");
    }
    return text;
}

// #region Error handling helper
// source: https://kentcdodds.com/blog/get-a-catch-block-error-message-with-typescript

type ErrorWithMessage = {
    message: string;
};

function isErrorWithMessage(error: unknown): error is ErrorWithMessage {
    return (
        typeof error === "object" &&
        error !== null &&
        "message" in error &&
        typeof (error as Record<string, unknown>).message === "string"
    );
}

function toErrorWithMessage(maybeError: unknown): ErrorWithMessage {
    if (isErrorWithMessage(maybeError)) return maybeError;

    try {
        return new Error(JSON.stringify(maybeError));
    } catch {
        // fallback in case there's an error stringifying the maybeError
        // like with circular references for example.
        return new Error(String(maybeError));
    }
}

export function getErrorMessage(error: unknown): string {
    return toErrorWithMessage(error).message;
}
// #endregion
