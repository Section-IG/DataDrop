import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import type { DefaultLogger } from "@hunteroi/advanced-logger";

import { readFilesFrom } from "./helpers.js";
import type { Event } from "./models/index.js";

function createLogger() {
    const errors: string[] = [];
    const logger = {
        debug: () => {},
        info: () => {},
        warn: () => {},
        error: (message: string) => {
            errors.push(message);
        },
    } as unknown as DefaultLogger;
    return { logger, errors };
}

describe("readFilesFrom", () => {
    let root: string;

    before(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "datadrop-read-"));
        fs.mkdirSync(path.join(root, "nested", "deep"), { recursive: true });
        fs.writeFileSync(
            path.join(root, "a.ts"),
            "export default { id: 'a' };\n",
        );
        fs.writeFileSync(
            path.join(root, "nested", "b.ts"),
            "export default { id: 'b' };\n",
        );
        fs.writeFileSync(
            path.join(root, "nested", "deep", "c.ts"),
            "export default { id: 'c' };\n",
        );
        fs.writeFileSync(path.join(root, "ignored.txt"), "nope");
        fs.writeFileSync(path.join(root, "nested", "ignored.json"), "{}");
    });

    after(() => {
        fs.rmSync(root, { recursive: true, force: true });
    });

    it("loads .ts files recursively with the extension stripped", async () => {
        const { logger, errors } = createLogger();
        const loaded: Record<string, { id: string }> = {};

        await readFilesFrom<{ id: string }>(
            root,
            (name, props) => {
                loaded[name] = props;
            },
            logger,
        );

        assert.deepEqual(loaded, {
            a: { id: "a" },
            b: { id: "b" },
            c: { id: "c" },
        });
        assert.deepEqual(errors, []);
    });

    it("logs an error instead of throwing when the directory is missing", async () => {
        const { logger, errors } = createLogger();
        let called = false;

        await readFilesFrom(
            path.join(root, "missing"),
            () => {
                called = true;
            },
            logger,
        );

        assert.equal(called, false);
        assert.equal(errors.length, 1);
    });

    it("does not read a directory outside the allowed root", async () => {
        const { logger, errors } = createLogger();
        let called = false;

        await readFilesFrom(
            root,
            () => {
                called = true;
            },
            logger,
            path.join(root, "nested"),
        );

        assert.equal(called, false);
        assert.equal(errors.length, 1);
    });
});

describe("bindEvents (real events directory)", () => {
    const eventDirectory = path.join(import.meta.dirname, "events");

    // Mirrors DatadropClient#bindEvents using a plain EventEmitter as the client
    async function bindEvents(client: EventEmitter, logger: DefaultLogger) {
        const bound: string[] = [];
        await readFilesFrom<Event>(
            eventDirectory,
            (fileName, event) => {
                bound.push(fileName);
                const listener = event.execute.bind(null, client as never);
                if (event.once) {
                    client.once(event.name, listener as never);
                } else {
                    client.on(event.name, listener as never);
                }
            },
            logger,
            path.dirname(eventDirectory),
        );
        return bound;
    }

    const expectedFiles = fs
        .readdirSync(eventDirectory)
        .filter((f) => f.endsWith(".ts"))
        .map((f) => f.replace(".ts", ""))
        .sort();

    it("loads every event file without errors", async () => {
        const { logger, errors } = createLogger();
        const bound = await bindEvents(new EventEmitter(), logger);

        assert.ok(expectedFiles.length > 0);
        assert.deepEqual([...bound].sort(), expectedFiles);
        assert.deepEqual(errors, []);
    });

    it("registers a listener per event, honoring `once`", async () => {
        const { logger } = createLogger();
        const client = new EventEmitter();
        await bindEvents(client, logger);

        for (const fileName of expectedFiles) {
            const event = (
                await import(
                    pathToFileURL(path.join(eventDirectory, `${fileName}.ts`))
                        .href
                )
            ).default as Event;

            assert.equal(typeof event.name, "string");
            assert.equal(typeof event.execute, "function");
            assert.ok(
                client.listenerCount(event.name) >= 1,
                `no listener for ${event.name}`,
            );

            const listeners = client.rawListeners(event.name) as {
                listener?: unknown;
            }[];
            const hasOnceWrapper = listeners.some(
                (l) => l.listener !== undefined,
            );
            if (event.once) {
                assert.ok(hasOnceWrapper, `${event.name} should be once`);
            }
        }
    });
});
